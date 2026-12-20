/**
 * 字段 → 控件 统一映射（对齐 Vue 皮肤 core/utils/fieldControl.ts，React 版）
 *
 * 规则（优先级）：
 *   1. ItemType 优先于 TypeName（后端显式声明想要的控件，如 image / json / color / mail …）
 *   2. Guid → readonly，且永不进搜索（主键 Id 仍走数值编辑）
 *   3. 枚举 / singleSelect / multipleSelect → 一律走 LOV（lovCode 由后端下发），单选 lov / 多选 lovMulti
 *   4. 数值（Int32/Int64/Decimal/Double/Single）→ inputNumber
 *   5. 大文本（String 且 Length >= 300）→ textarea
 *   6. 未知类型兜底 input，永不白屏
 *
 * 本模块是列表页 / 表单页 / 表单弹窗共用的唯一映射函数，
 * 禁止在组件中再写本地 TYPE_TO_*_TYPE 映射。
 */
import type { FieldPresetPatch, PagePreset, WidgetType } from '@newlifex/cube';
import type { FieldMeta, ControlType, SearchControlType, ListControlType } from '@/types/field';
import { t } from '@/i18n';
import { getValueByKey, setValueByKey } from '@/utils/url';
import { normalizeCronWeek } from '@/utils/cron';

/** 数值类型集合 */
const NUMERIC_TYPES: ReadonlySet<string> = new Set([
  'Int32',
  'Int64',
  'Decimal',
  'Double',
  'Single',
  'Int16',
  'Byte',
  'UInt32',
  'UInt64',
  'SByte',
]);

/** 数值类型名（小写）集合：判断映射键是否数值类型 */
const NUMERIC_TYPE_NAMES: ReadonlySet<string> = new Set(
  ['int16', 'int32', 'int64', 'uint16', 'uint32', 'uint64', 'byte', 'sbyte', 'single', 'double', 'decimal', 'float'],
);

/** 是否用户/大基数关联字段（ItemType=user，提交用户编号） */
export function isUserField(field: FieldMeta): boolean {
  return (field.itemType ?? '').trim().toLowerCase() === 'user';
}

/** 后端是否下发了取值字典（枚举 / 关联表） */
export function hasDataSource(field: FieldMeta): boolean {
  return !!field.dataSource && Object.keys(field.dataSource).length > 0;
}

/**
 * 是否带关联表信息（后端 `mapProvider`）的映射字段
 *
 * 关联表过大（用户、海量租户）时后端不下发 `dataSource`，只给 `mapProvider`，
 * 搜索区据此改走远程模糊选择而不是「最小值/最大值」数字区间。
 *
 * @param field 字段元数据
 * @returns 是否可用远程关联选择
 */
export function hasMapProvider(field: FieldMeta): boolean {
  return !!field.mapField && !!field.mapProvider?.entity;
}

/** 数值类型名（小写），用于判定映射键是否数值类型 */
const NUMERIC_TYPE_LOWER: ReadonlySet<string> = new Set(
  [...NUMERIC_TYPES].map((name) => name.toLowerCase()).concat(['float', 'uint16']),
);

/** 外键/编号类字段名：以 Id/Ids/UserId/TenantId 等结尾（Id 本身也算） */
const ID_FIELD = /(^id$|ids?$|^.*(id|ids)$)/i;

/**
 * 是否外键/编号类数值列（`DepartmentId`、`CreateUserId`…）
 *
 * 这类列在后端没配置数据源时仍可能是筛选入口，搜索区保留区间兜底；
 * 反过来说，`Logins` 这种纯计数列不该出现「最小值/最大值」。
 *
 * @param field 字段元数据
 * @returns 是否编号类字段
 */
export function isNumericIdField(field: FieldMeta): boolean {
  return ID_FIELD.test((field.name ?? '').trim());
}

/**
 * 是否数值型映射键（无数据源时用于决定搜索/编辑控件）
 *
 * @param field 字段元数据
 * @returns 关联键是否为数值类型
 */
export function isNumericMapType(field: FieldMeta): boolean {
  return NUMERIC_TYPE_LOWER.has((field.mapTypeName ?? '').trim().toLowerCase());
}

/** 取值字典是否全为数字键（枚举/数据源以数字存储） */
function hasNumericDataSource(field: FieldMeta): boolean {
  const keys = Object.keys(field.dataSource ?? {});
  return keys.length > 0 && keys.every((key) => /^-?\d+$/.test(key));
}

/**
 * 下拉字段是否应以数字提交
 *
 * 数值类型字段，以及枚举类型（非基元 typeName）配数字取值字典时，LovSelect 回写的是字符串
 * （AntD Select 选项值统一为字符串）。后端 System.Text.Json 不接受 Int32/枚举列收到字符串，
 * 提交前需还原为数字。
 *
 * @param field 字段元数据
 * @returns 是否数字下拉
 */
function isNumericOptionField(field: FieldMeta): boolean {
  const typeName = (field.typeName ?? '').trim();
  if (NUMERIC_TYPES.has(typeName)) return true;
  if (!hasNumericDataSource(field)) return false;
  return typeName === 'Enum' || (!!typeName && !PRIMITIVE_TYPES.has(typeName));
}

/**
 * 表单实际读写的模型键。映射字段（`RoleName` 通过 Map 指向 `RoleId`）要提交的是关联键。
 *
 * @param field 字段元数据
 * @returns 模型键（无映射时即字段名）
 * @example mapValueKey({ name: 'RoleName', mapField: 'RoleId' }) // 'RoleId'
 */
export function mapValueKey(field: FieldMeta): string {
  return field.mapField || field.name;
}

/**
 * 映射键是否为数值类型（无数据源时据此退回数字输入而非只读文本）。
 *
 * @param field 字段元数据
 * @returns 是否数值键
 */
export function isNumericMapKey(field: FieldMeta): boolean {
  return NUMERIC_TYPE_NAMES.has((field.mapTypeName ?? '').trim().toLowerCase());
}

/**
 * 字段在表单中是否可编辑。
 *
 * 映射显示字段（RoleName→RoleId）本身常标记 readOnly，但表单实际提交关联键；
 * 与后端 PageMetaBuilder.IsEditableFormField 的映射回退口径一致：关联键有 LOV、
 * 数据源或数值类型时可编辑，否则按只读处理。
 *
 * @param field 字段元数据
 * @returns 是否应渲染为可编辑控件
 */
export function isEditableFormField(field: FieldMeta): boolean {
  if (field.primaryKey) return false;
  if (!field.readOnly) return true;
  if (!field.mapField) return false;
  return !!field.lovCode || hasDataSource(field) || isNumericMapKey(field);
}

/** XCode 服务端自动填充的审计列（精确名，大小写不敏感） */
const SERVER_AUDIT_FILL_FIELDS: ReadonlySet<string> = new Set([
  'createuserid',
  'createtime',
  'createip',
  'updateuserid',
  'updatetime',
  'updateip',
]);

/** 是否为服务端审计自动填充列 */
export function isServerAuditFillField(field: FieldMeta): boolean {
  return SERVER_AUDIT_FILL_FIELDS.has(field.name.trim().toLowerCase());
}

/**
 * 字段是否必填（表单星号与提交校验的唯一口径，对齐最新 Vue 皮肤）。
 *
 * 优先级：preset 动态必填 > 显式 required > 旧 nullable=false 推导。
 * 主键/只读、Boolean、映射字段与后端审计自动列不强制用户填写。
 *
 * @param field 字段元数据
 * @param requiredOverride preset.requiredWhen 的结果；未传时回退字段自身声明
 * @returns 是否需要用户必填
 */
export function isRequiredField(field: FieldMeta, requiredOverride?: boolean): boolean {
  if (field.primaryKey || (field.readOnly && !field.mapField) || resolveControl(field) === 'readonly') return false;
  if (requiredOverride !== undefined) return requiredOverride;
  if (field.required !== undefined) return field.required === true;
  return (
    field.nullable === false &&
    field.typeName !== 'Boolean' &&
    !field.mapField &&
    !isServerAuditFillField(field)
  );
}

/** 已知基元类型集合。不在其中的 typeName 视为枚举（选项由后端 dataSource 下发，对齐 MVC _Form_Int） */
const PRIMITIVE_TYPES: ReadonlySet<string> = new Set([
  ...NUMERIC_TYPES,
  'String',
  'Boolean',
  'DateTime',
  'TimeSpan',
  'Guid',
  'Enum',
]);

/**
 * 是否纯日期字段（itemType=date，或字段名以 Date/day 结尾且无 itemType，对齐 MVC _Form_DateTime）
 *
 * @param field 字段元数据
 * @returns 是否纯日期（不带时间）
 */
export function isDateOnlyField(field: FieldMeta): boolean {
  const itemType = normalizeItemType(field);
  if (itemType === 'date') return true;
  if (itemType) return false;
  return /(date|day)$/i.test(field.name);
}

/** ItemType（小写） → 表单控件类型 的精确映射表（唯一真理表） */
const ITEM_TYPE_TO_CONTROL: Record<string, ControlType> = {
  file: 'upload',
  image: 'image',
  json: 'json',
  html: 'richHtml',
  // 富文本别名（Vue 皮肤 richtext，与 html 同控件）
  richtext: 'richHtml',
  markdown: 'richMarkdown',
  color: 'color',
  icon: 'icon',
  mail: 'email',
  // 邮箱别名（CubeNC _Form_String 判定 email/mail，Vue 两值都映射）
  email: 'email',
  mobile: 'tel',
  // 电话族别名（CubeNC _Form_String 把 Phone/Fax/Mobile 都渲染为 tel 输入）
  phone: 'tel',
  fax: 'tel',
  tel: 'tel',
  url: 'url',
  textarea: 'textarea',
  // 显式文本（XCode 测试实体用 text 表示普通输入）
  text: 'input',
  password: 'password',
  // 敏感字段（*Password / AppSecret 等）：一律遮蔽输入，避免明文回显在表单里
  secret: 'password',
  // 用户/大基数关联（ItemType=user）：远程模糊选择，提交用户编号
  user: 'userSelect',
  singleselect: 'lov',
  multipleselect: 'lovMulti',
  lovtable: 'lov',
  lovtablemulti: 'lovMulti',
  time: 'timePicker',
  date: 'date',
  // 时长（ItemType=TimeSpan / TimeSpan:<格式>）：值仍是整数，单位由描述推断，编辑走「时:分:秒」分栏
  timespan: 'timeSpan',
  // Cron 表达式（ItemType=cron）：六段输入 + 常用模板 + 人话预览，星期缩写提交前归一
  cron: 'cron',
  // MVC FormField.Type 同义写法：select/radio 单选下拉、checkbox 多选、files 多附件
  select: 'lov',
  radio: 'lov',
  checkbox: 'lovMulti',
  files: 'upload',
  // 容量（GMK）：存的是字节数，编辑仍是数值输入
  gmk: 'inputNumber',
  // 省市区级联选择：area1=省、area2=省/市、area3=省/市/区、area4=省/市/区/乡镇街道（对齐 MVC _Area1~_Area4）
  // 无后缀 area 等价 area3（CubeNC `_Form_Item` / `_Common_List_Search` 的 area3,area 口径）
  area: 'areaCascader',
  area1: 'areaCascader',
  area2: 'areaCascader',
  area3: 'areaCascader',
  area4: 'areaCascader',
  // 数值类：percent/money/decimal/number 都用数值输入，仅列表展示时格式化
  number: 'inputNumber',
  percent: 'inputNumber',
  percentage: 'inputNumber',
  money: 'inputNumber',
  decimal: 'inputNumber',
  // 压缩包附件（下载链接同 file）
  'file-zip': 'upload',
  // 附件/图片别名（Vue 皮肤 avatar / attachment）
  avatar: 'image',
  attachment: 'upload',
};

/** ItemType 拆词 → 上传 accept（词表对齐 MVC `_Form_File`） */
const ITEM_TYPE_ACCEPT: Record<string, string> = {
  image: 'image/*',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  zip: 'application/zip,application/x-zip,application/x-zip-compressed',
  doc: 'application/msword',
  docx: 'application/msword',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.ms-excel',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.ms-powerpoint',
  pdf: 'application/pdf',
  xml: 'text/xml, application/xml',
  json: 'application/json',
};

/**
 * 是否附件类 ItemType（`file`/`image` 及其 `-` 后缀，对齐 CubeNC `DataField.IsAttachment`）
 *
 * @param itemType 后端 ItemType 原始声明（如 file-zip、image-png）
 * @returns 是否附件
 */
export function isAttachmentItemType(itemType?: string): boolean {
  const text = (itemType ?? '').trim().toLowerCase();
  return text === 'file' || text === 'image' || text.startsWith('file-') || text.startsWith('image-');
}

/**
 * 推导附件字段的上传 accept（ITYPE-2）
 *
 * `image` → `image/*`；`image-png`、`file-zip-doc` 等按 `-` 拆词查表拼接；无法识别时返回 undefined（不限制类型）。
 *
 * @param field 字段元数据
 * @returns accept 串；非附件或无匹配词时返回 undefined
 */
export function resolveUploadAccept(field: FieldMeta): string | undefined {
  const itemType = normalizeItemType(field);
  if (!itemType) return undefined;

  const accepts: string[] = [];
  for (const token of itemType.split('-')) {
    const accept = ITEM_TYPE_ACCEPT[token];
    if (accept && !accepts.includes(accept)) accepts.push(accept);
  }
  return accepts.length > 0 ? accepts.join(',') : undefined;
}

/** 解析 ItemType 的基名（`decimal(18,2)` → `decimal`，`Time:yyyy` / `time-yyyy` / `image-png` → 前缀词） */
function itemTypeBase(field: FieldMeta): string {
  const itemType = normalizeItemType(field);
  if (/^decimal\(/.test(itemType)) return 'decimal';
  const index = itemType.search(/[:-]/);
  return index > 0 ? itemType.slice(0, index) : itemType;
}

/** 解析小写 ItemType */
function normalizeItemType(field: FieldMeta): string {
  return (field.itemType ?? '').trim().toLowerCase();
}

/**
 * 解析表单 / 编辑控件类型。
 *
 * @param field 字段元数据
 * @returns 控件类型（ControlType）
 */
export function resolveControl(field: FieldMeta): ControlType {
  // 0. Cron 表达式优先：字段名常为 Cron，不能被下面的 dataSource/枚举分支抢走（SPA-34r）
  if ((field.itemType ?? '').trim().toLowerCase() === 'cron') return 'cron';

  // 1. ItemType 优先（decimal(p,s) 按基名识别）
  const itemType = itemTypeBase(field);
  if (itemType && ITEM_TYPE_TO_CONTROL[itemType]) {
    return ITEM_TYPE_TO_CONTROL[itemType];
  }

  // 2. 映射字段（RoleName→RoleId 等）：虚拟属性在元数据里可能是只读，必须在只读判定之前处理，
  //    否则关联表下拉永远不会出现。有 lovCode 走值集，有 dataSource 走本地下拉，
  //    只有 mapProvider（关联表大、无选项）走远程模糊选择并提交关联键，其余退回键值输入/只读。
  if (field.mapField) {
    if (field.lovCode) return field.multiple ? 'lovMulti' : 'lov';
    if (hasDataSource(field)) return 'mapSelect';
    if (hasMapProvider(field)) return 'mapRemote';
    return isNumericMapKey(field) ? 'mapInput' : 'readonly';
  }

  const typeName = field.typeName;

  // 3. Guid → 只读（主键 Id 不在此列，仍走数值/主键编辑）
  if (typeName === 'Guid') {
    return 'readonly';
  }

  // 4. 枚举 / 单选 / 多选：lovCode 或 dataSource 由后端下发，统一走 LOV
  const hasOptions =
    !!field.lovCode || (field.dataSource != null && Object.keys(field.dataSource).length > 0);
  if (hasOptions) {
    // 多选：显式 multiple / multipleselect，或 dataSource 字段名以 s 结尾（对齐 MVC _Form_Item 约定）
    const multi =
      field.multiple ||
      itemType === 'multipleselect' ||
      itemType === 'lovtablemulti' ||
      (!!field.dataSource && /s$/i.test(field.name));
    return multi ? 'lovMulti' : 'lov';
  }

  // 5. 已知 CLR 类型
  if (typeName === 'Boolean') return 'switch';
  if (typeName === 'DateTime') return isDateOnlyField(field) ? 'date' : 'datePicker';
  if (typeName === 'TimeSpan') return 'timePicker';
  if (NUMERIC_TYPES.has(typeName)) return 'inputNumber';

  // 枚举类型名（非标准基元，如 SexKinds，选项由后端 dataSource 下发）按 lov 渲染
  if (typeName === 'Enum' || (typeName && !PRIMITIVE_TYPES.has(typeName))) return 'lov';

  // 6. 字符串：大文本 → textarea
  if (typeName === 'String') {
    const len = field.length ?? 0;
    if (len >= 300) return 'textarea';
    return 'input';
  }

  // 7. 兜底：普通文本输入，永不白屏
  return 'input';
}

/**
 * 将 @newlifex/cube 的 WidgetType 转为皮肤 ControlType（表单控件）。
 * 与 resolveControl 双轨一致：store 侧已按 widget 映射，此处透传。
 *
 * @param widget @newlifex/cube 推断的组件类型
 * @returns 皮肤控件类型
 */
export function widgetToControl(widget: WidgetType): ControlType {
  // 以字符串为键：共享包后续版本新增 area/timeSpan/mapSelect/mapInput 等 widget 时，
  // 本表无需等类型声明更新即可生效（旧版本不会产出这些值）。
  const map: Record<string, ControlType> = {
    text: 'input',
    textarea: 'textarea',
    number: 'inputNumber',
    select: 'lov',
    checkbox: 'switch',
    switch: 'switch',
    date: 'date',
    datetime: 'datePicker',
    time: 'timePicker',
    password: 'input',
    readonly: 'readonly',
    link: 'readonly',
    image: 'image',
    file: 'upload',
    email: 'email',
    phone: 'tel',
    url: 'url',
    color: 'color',
    code: 'json',
    html: 'richHtml',
    markdown: 'richMarkdown',
    json: 'json',
    icon: 'icon',
    lov: 'lov',
    lovMulti: 'lovMulti',
    area: 'areaCascader',
    timeSpan: 'timeSpan',
    cron: 'cron',
    mapSelect: 'mapSelect',
    mapInput: 'mapInput',
  };
  return map[widget as string] ?? 'input';
}

/**
 * 解析省市区级联选择器的最大层级。
 *
 * 后端 ItemType 约定：area1=省、area2=省/市、area3=省/市/区、area4=省/市/区/乡镇街道（对齐 MVC _Area1~_Area4）；
 * 未识别或未指定时默认 3 级（省/市/区）。
 *
 * @param field 字段元数据
 * @returns 最大层级 1~4
 */
export function resolveAreaMaxLevel(field: FieldMeta): number {
  const m = /^area([1-4])$/i.exec((field.itemType ?? '').trim());
  // 无后缀 area 等价三级（省/市/区），与 CubeNC `area3,area` 口径一致
  return m ? Number(m[1]) : 3;
}

/**
 * 解析动态搜索控件类型。
 *
 * @param field 字段元数据（Guid / 主键已在上游过滤，不会进入搜索）
 * @returns 搜索控件类型（SearchControlType）
 */
export function resolveSearchControl(field: FieldMeta): SearchControlType {
  const itemType = itemTypeBase(field);

  // ItemType 优先（附件含 `-` 后缀，按原始声明判定）
  if (isAttachmentItemType(field.itemType)) return 'fileExists';
  if (itemType === 'singleselect') return 'lov';
  if (itemType === 'multipleselect') return 'lovMulti';
  if (itemType === 'lovtable') return 'lov';
  if (itemType === 'lovtablemulti') return 'lovMulti';

  // 省市区级联选择（itemType=area/area1~4，层级由后缀指定）
  if (itemType === 'area' || /^area[1-4]$/.test(itemType)) return 'areaCascader';

  // Cron 表达式与其他文本类搜索项无异：按关键字模糊匹配
  if (itemType === 'cron') return 'text';

  // 大基数关联（用户等）：远程模糊选择，提交关联编号
  if (itemType === 'user') return 'user';

  // 日期区间（SearchField 的 dateRange 声明，见 Cube SearchFieldTests）
  if (itemType === 'daterange') return 'dateRange';

  const typeName = field.typeName;

  // 关联表映射（mapField + mapProvider）：小表由后端下发 dataSource 走下拉（下面 hasOptions 分支），
  // 大表（用户、海量租户）没有选项，改走远程模糊选择，提交关联键，绝不退化成数值区间；
  // 两者都没有时按普通字段继续推断（编号类数值列仍给区间兜底）。
  if (field.mapField) {
    if (field.lovCode || hasDataSource(field)) {
      return field.multiple ? 'lovMulti' : 'lov';
    }
    if (hasMapProvider(field)) return 'map';
  }

  // Guid / 主键：上游已过滤，这里兜底不进搜索
  if (typeName === 'Guid') return 'text';

  // 枚举 / 单选 / 多选：lovCode 或 dataSource（数据字典）→ 下拉。
  // 多选：显式 multiple / multipleselect，或 dataSource 字段名以 s 结尾（对齐 resolveControl 与 MVC _Form_Item 约定）
  const hasOptions =
    !!field.lovCode || (field.dataSource != null && Object.keys(field.dataSource).length > 0);
  if (hasOptions) {
    const multi =
      field.multiple ||
      itemType === 'multipleselect' ||
      itemType === 'lovtablemulti' ||
      (!!field.dataSource && /s$/i.test(field.name));
    return multi ? 'lovMulti' : 'lov';
  }

  // 已知 CLR 类型
  if (typeName === 'Boolean') return 'switch';
  if (typeName === 'DateTime') return isDateOnlyField(field) ? 'dateRange' : 'datetimeRange';
  if (typeName === 'TimeSpan') return 'timeRange';
  // 无数据源、无映射的「普通」数值列（计数、数量、登录次数…）：区间查询对运维没有意义，按约定不渲染该搜索项。
  // 外键/编号类列（DepartmentId/CreateUserId 等）：后端未配置数据源时仍给区间兜底，避免搜索项直接消失。
  if (NUMERIC_TYPES.has(typeName)) return isNumericIdField(field) ? 'numberRange' : 'hidden';

  // 枚举类型名（非标准基元，如 SexKinds，选项由后端 dataSource 下发）→ 下拉
  if (typeName === 'Enum' || (typeName && !PRIMITIVE_TYPES.has(typeName))) return 'lov';

  // 默认模糊文本
  return 'text';
}

/**
 * 解析列表单元格渲染类型。
 *
 * @param field 字段元数据
 * @returns 列表渲染类型（ListControlType）
 */
export function resolveListControl(field: FieldMeta): ListControlType {
  const itemType = itemTypeBase(field);

  // ItemType 优先（含 `-` 后缀：image-png / file-zip 已在基名归一）
  switch (itemType) {
    case 'image':
    // 头像与图片别名（Vue 皮肤 avatar / attachment）；有意贯穿到 avatar 分支
    // falls through
    case 'avatar':
      return 'image';
    case 'file':
    case 'file-zip':
    case 'attachment':
      return 'file';
    case 'percent':
    case 'percentage':
      return 'percent';
    case 'money':
      return 'money';
    case 'decimal':
      return 'decimal';
    case 'color':
      return 'color';
    case 'icon':
      return 'icon';
    case 'json':
      return 'json';
    case 'html':
    case 'markdown':
    case 'richtext':
      return 'html';
    case 'mail':
    case 'email':
    case 'mobile':
    case 'phone':
    case 'fax':
    case 'tel':
    case 'url':
    case 'text':
    case 'password':
    case 'secret':
      return 'text';
    case 'singleselect':
    case 'multipleselect':
      return 'lov';
    // 时长：TimeSpan / TimeSpan:<格式>（ITYPE-3）
    case 'timespan':
      return 'timespan';
    // 容量：GMK（ITYPE-6）
    case 'gmk':
      return 'gmk';
  }

  const typeName = field.typeName;

  if (typeName === 'Guid') return 'readonly';
  if (typeName === 'Boolean') return 'boolean';
  if (typeName === 'DateTime') return 'date';
  // TimeSpan 列存的是时长（秒/毫秒），不是时钟时间；显式 itemType=time 时才按时钟展示
  if (typeName === 'TimeSpan') return itemType === 'time' ? 'time' : 'timespan';
  // 数值列上的 Time 是 Unix 秒（后端 ViewHelper.FormatValue 口径，ITYPE-4）
  if (itemType === 'time' && NUMERIC_TYPES.has(typeName)) return 'timestamp';
  if (NUMERIC_TYPES.has(typeName)) return 'number';

  // 枚举 / LOV（真实枚举类型名如 SexKinds 也按 LOV 渲染）
  if (field.lovCode || typeName === 'Enum' || (typeName && !PRIMITIVE_TYPES.has(typeName))) return 'lov';

  // 默认文本
  return 'text';
}

/** 默认分组名（无分类字段归入） */
export const defaultCategory = () => t('常规设置');

/** 字段分组 */
export interface FieldGroup {
  /** 分类名 */
  category: string;
  /** 该分类下的字段 */
  fields: FieldMeta[];
}

/**
 * 是否存在分类字段（决定表单是否按分类分组展示）
 *
 * 表单视图（FormDialog / FormPage / DetailDialog）据此决定是否分组：
 * 任一字段带非空 category 即分组，全部无分类则平铺单页展示。
 *
 * @param fields 字段元数据
 * @returns 是否存在非空分类
 */
export function hasCategory(fields: FieldMeta[]): boolean {
  return fields.some((f) => !!f.category?.trim());
}

/**
 * 按分类分组字段（无分类字段归入「常规设置」组并置首；其余分类按首次出现顺序）
 *
 * 与后端 FieldCollection.GroupByCategory 语义一致，前端统一入口：
 * ConfigPage 配置页固定分组，实体表单视图仅当分组模式需要时调用。
 *
 * @param fields 字段元数据
 * @returns 按分类分组结果
 */
export function groupByCategory(fields: FieldMeta[]): FieldGroup[] {
  const defaults: FieldMeta[] = [];
  const map = new Map<string, FieldMeta[]>();
  for (const f of fields) {
    const cat = f.category?.trim();
    if (!cat || cat === defaultCategory()) {
      defaults.push(f);
      continue;
    }
    if (!map.has(cat)) map.set(cat, []);
    map.get(cat)!.push(f);
  }
  const groups = [...map.entries()].map(([category, list]) => ({ category, fields: list }));
  if (defaults.length) groups.unshift({ category: defaultCategory(), fields: defaults });
  return groups;
}

/** 表单分组方式 */
export type FormGroupMode = 'flat' | 'sections' | 'tabs';

/** 表单布局 */
export interface FormLayout {
  /** 分流方式 */
  mode: FormGroupMode;
  /** 列数（1/2/3） */
  columns: 1 | 2 | 3;
}

/** 自动分组阈值：字段数与分类数超过时改用 Tabs（字段多时区块过长） */
export const FORM_SECTION_MAX_FIELDS = 24;
export const FORM_SECTION_MAX_CATEGORIES = 3;

/**
 * 解析表单布局（呈现架构 §4.4 + FORM-9）。
 *
 * 默认 `groupBy: auto`：分组数（含无分类字段的默认组）≤1 平铺；分组 2~3 且字段 ≤24 用分区区块；
 * 分组更多或字段更多自动切 Tabs。preset `form.groupBy` 可覆盖为 flat/sections/tabs。
 *
 * @param fields 表单字段
 * @param form preset 的 form 段（可空）
 * @returns 分流方式与列数
 */
export function resolveFormLayout(fields: FieldMeta[], form?: PagePreset['form'] | null): FormLayout {
  const categories = new Set<string>();
  let hasDefault = false;
  for (const f of fields) {
    const cat = f.category?.trim();
    if (cat && cat !== defaultCategory()) categories.add(cat);
    else hasDefault = true;
  }
  // 存在命名分类时，无分类字段单独成「常规设置」组，也计入分组数
  const groupCount = categories.size + (categories.size > 0 && hasDefault ? 1 : 0);

  const setting = form?.groupBy ?? 'auto';
  let mode: FormGroupMode;
  if (setting !== 'auto') mode = setting === 'category' ? 'sections' : setting;
  else if (groupCount <= 1) mode = 'flat';
  else if (groupCount <= FORM_SECTION_MAX_CATEGORIES && fields.length <= FORM_SECTION_MAX_FIELDS) mode = 'sections';
  else mode = 'tabs';

  return { mode, columns: form?.columns ?? 2 };
}

/** 字段补丁（共享包类型 + 皮肤扩展字段） */
export type FieldPresetPatchExt = FieldPresetPatch & {
  /** 默认值。新增表单初值，留空/空串提交时按此值回填 */
  defaultValue?: unknown;
};

/**
 * 按字段名查 preset 补丁（大小写不敏感）
 *
 * @param patch preset.form.patch / preset.list.patch
 * @param name 字段名
 * @returns 字段补丁；未命中返回 undefined
 */
export function findPresetPatch(
  patch: Record<string, FieldPresetPatch> | undefined,
  name: string,
): FieldPresetPatchExt | undefined {
  if (!patch) return undefined;
  const key = Object.keys(patch).find((k) => k.toLowerCase() === name.toLowerCase());
  return key ? (patch[key] as FieldPresetPatchExt) : undefined;
}

/**
 * 应用字段默认值：新增表单作为初值，提交时留空（undefined/null/空串）按默认值回填
 *
 * 用于把后端“非空数值列”（如 Int32 的 Logins）在表单上呈现为可留空、留空即取默认值。
 *
 * @param model 表单模型
 * @param fields 表单字段元数据
 * @param patch preset.form.patch
 * @returns 同一个模型对象（便于链式调用）
 */
export function applyPresetDefaults(
  model: Record<string, unknown>,
  fields: FieldMeta[],
  patch?: Record<string, FieldPresetPatch> | null,
): Record<string, unknown> {
  for (const field of fields) {
    const dv = findPresetPatch(patch ?? undefined, field.name)?.defaultValue;
    if (dv === undefined || dv === null || dv === '') continue;
    const cur = getValueByKey(model, field.name);
    if (cur === undefined || cur === null || cur === '') setValueByKey(model, field.name, dv);
  }
  return model;
}

/**
 * 由 URL 查询参数生成新增表单的预填值
 *
 * 典型场景：从租户列表「成员管理」带 `?tenantId=5` 进入租户关系新增页，
 * 表单应直接把租户填好，而不是让用户再选一次。规则：
 * - 只预填表单里真实存在的字段（大小写不敏感，兼容 PascalCase/camelCase）；
 * - 已声明 preset 默认值的字段不覆盖（默认值代表业务意图更强的初值）；
 * - 布尔字段把 `'true'/'false'/'1'/'0'` 转成布尔，多选字段按逗号拆数组，其余原样字符串。
 *
 * @param params URL 查询参数（已解析为对象）
 * @param fields 表单字段元数据
 * @param patch preset.form.patch（声明默认值的字段不预填）
 * @returns 表单字段名 → 值；无可用参数时返回空对象
 */
export function mapUrlParamsToFormDefaults(
  params: Record<string, unknown> | undefined | null,
  fields: FieldMeta[],
  patch?: Record<string, FieldPresetPatch> | null,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!params) return out;

  for (const field of fields) {
    if (field.primaryKey) continue;
    const key = Object.keys(params).find((k) => k.toLowerCase() === field.name.toLowerCase());
    if (!key) continue;
    const raw = params[key];
    if (raw === undefined || raw === null || raw === '' || Array.isArray(raw)) continue;
    if (findPresetPatch(patch ?? undefined, field.name)?.defaultValue !== undefined) continue;

    const text = String(raw);
    if (field.typeName === 'Boolean') {
      out[field.name] = text === 'true' || text === '1';
      continue;
    }
    if (field.multiple || (field.itemType ?? '').toLowerCase() === 'multipleselect') {
      out[field.name] = text.split(',').map((item) => item.trim()).filter(Boolean);
      continue;
    }
    out[field.name] = text;
  }
  return out;
}

/**
 * 解析字段描述（对齐 MVC _Form_Item 的裁剪逻辑）
 *
 * 实体字段的 Description 常以 DisplayName 开头并附标点（如「名称。名称说明」），
 * 表单同排展示时裁剪该前缀与首部标点，避免与标签重复。
 *
 * @param field 字段元数据
 * @returns 裁剪后的描述（无可展示内容返回空串）
 */
export function resolveDescription(field: FieldMeta): string {
  let des = field.description?.trim() ?? '';
  const dn = field.displayName?.trim();
  if (dn && des.startsWith(dn)) des = des.slice(dn.length);
  des = des.replace(/^[.。，,;；:：\r\n\s]+/, '');
  return des;
}

/** 表单全宽控件（占满整行） */
const FULL_WIDTH_CONTROLS: ReadonlySet<ControlType> = new Set([
  'textarea',
  'json',
  'richHtml',
  'richMarkdown',
  'upload',
  'image',
  'lovMulti',
  // Cron 编辑器：六段分栏 + 模板 + 预览，半宽会被挤成两行
  'cron',
]);

/** 判断某控件是否应占满整行 */
export function isFullWidthControl(control: ControlType): boolean {
  return FULL_WIDTH_CONTROLS.has(control);
}

/**
 * 推导数值控件的小数精度。
 *
 * 规则（与后端约定一致）：
 *   - 后端返回了有效精度（scale > 0）→ 直接用返回的精度；
 *   - 后端返回 0 精度或根本没下发 scale → 按 CLR 类型给默认精度：
 *       · 单精度 Single → 4 位；双精度 Double → 8 位；十进制 Decimal → 2 位；整数 → 0 位
 *   - 未识别类型兜底 undefined（不限制）。
 *
 * @param field 字段元数据
 * @returns 小数位数（0=整数），undefined 表示不限制
 */
export function resolveNumberPrecision(field: FieldMeta): number | undefined {
  const scale = field.scale ?? 0;
  if (scale > 0) return scale;

  switch (field.typeName) {
    case 'Single':
      return 4;
    case 'Double':
      return 8;
    case 'Decimal':
      return 2;
    default:
      return undefined;
  }
}

/**
 * 提交序列化选项
 */
export interface SubmitModelOptions {
  /**
   * 用户关联清空策略。
   * - entity：实体部分更新（PUT {type}/{id}），按真实字段 nullable 生成显式 0/null；
   * - object：ObjectController 整对象绑定，空键由模型/构造器默认值处理；不保证清空，
   *   ConfigPage 会对“从有值清空”显式阻断（ConfigController 会把 nullable 全置 true）。
   */
  userClear?: 'entity' | 'object';
}

/**
 * 提交前序列化：将多选字段（后端以 String 列存储）的 string[] 合并为逗号分隔字符串，
 * 避免 System.Text.Json 将数组绑定到 String 属性时报错。
 *
 * 判定多选：field.multiple 为 true，或 itemType 为 'multipleSelect'（lovMulti 控件来源）。
 * 仅当值为数组时才合并，其它类型原样透传。
 *
 * @param model 表单数据对象
 * @param fields 字段元数据（用于判定哪些字段是多选）
 * @param options 提交上下文选项
 * @returns 序列化后的提交对象（多选字段已转为逗号分隔字符串）
 */
export function serializeSubmitModel(
  model: Record<string, unknown>,
  fields: FieldMeta[],
  options: SubmitModelOptions = {},
): Record<string, unknown> {
  const multiNames = new Set(
    fields
      .filter((f) => f.multiple || (f.itemType ?? '').toLowerCase() === 'multipleselect')
      .map((f) => f.name.toLowerCase()),
  );
  // 虚拟字段（virtual=true）仅用于界面交互，不参与实体提交
  const virtualNames = new Set(fields.filter((f) => f.virtual).map((f) => f.name.toLowerCase()));
  // 映射字段的展示名（RoleName）不是实体列，表单已按关联键（RoleId）读写，这里再兜底剔除
  const mapDisplayNames = new Set(
    fields.filter((f) => f.mapField).map((f) => f.name.toLowerCase()),
  );
  const fieldByName = new Map(fields.map((f) => [f.name.toLowerCase(), f]));
  // 普通用户字段清空：空值归一为 null（可空列）或 0/空串（非空列），保证 PUT 部分更新能真正清掉旧值
  // 同时登记字段名与 mapField 关联键（表单实际读写关联键，如 UserName→UserId）
  const userFields = new Map<string, FieldMeta>();
  for (const field of fields) {
    if (!isUserField(field)) continue;
    userFields.set(field.name.toLowerCase(), field);
    userFields.set(mapValueKey(field).toLowerCase(), field);
  }
  const userClear = options.userClear ?? 'entity';
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(model)) {
    const lk = k.toLowerCase();
    if (virtualNames.has(lk) || mapDisplayNames.has(lk)) continue;
    const userField = userFields.get(lk);
    if (userField && (v == null || v === '')) {
      if (userClear === 'object') {
        // 整对象绑定：省略空用户键，由模型默认值（非可空数值=0、可空=null）完成清空
        continue;
      }
      if (userField.mapField) {
        // 映射字段的 nullable 属于显示属性，关联键可空性未下发，不能据此生成清空值。
        // 保持键缺省（JSON 省略），由 pickChangedModel 在编辑态清空时明确阻止保存。
        out[k] = undefined;
      } else {
        out[k] = userField.nullable === true ? null : NUMERIC_TYPES.has(userField.typeName) ? 0 : '';
      }
      continue;
    }
    if (multiNames.has(lk) && Array.isArray(v)) {
      out[k] = (v as unknown[]).map(String).join(',');
      continue;
    }
    const field = fieldByName.get(lk);
    if (field && !multiNames.has(lk) && isNumericOptionField(field) && typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v)) {
      out[k] = Number(v);
      continue;
    }
    // Cron 表达式：提交前把星期英文缩写（MON 等）归一为数字，与后端解析器口径一致
    if (field && (field.itemType ?? '').trim().toLowerCase() === 'cron' && typeof v === 'string') {
      out[k] = normalizeCronWeek(v);
      continue;
    }
    out[k] = v;
  }
  return out;
}

/** 值是否为空（空串/空数组/null 视为同一空值，避免回填 null 与表单空串被误判为修改） */
function isEmptyFieldValue(v: unknown): boolean {
  return v == null || v === '' || (Array.isArray(v) && v.length === 0);
}

/** 比较两个字段值是否等价（数组逐项、对象按 JSON、其余按字符串，兼容数字/布尔与表单字符串） */
function isSameFieldValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (isEmptyFieldValue(a) && isEmptyFieldValue(b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((x, i) => String(x) === String(b[i]));
  }
  if (a != null && b != null && typeof a === 'object' && typeof b === 'object') {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return String(a) === String(b);
}

/**
 * 编辑提交只保留变更字段（后端 PUT 为部分更新）
 *
 * 只提交变更字段可减少无效覆盖，并避免请求体包含同义大小写别名（如 RoleId/RoleID）时，
 * 旧版后端反射取值产生歧义（用户编辑保存返回 500）。
 *
 * 必填字段始终保留：ASP.NET [ApiController] 会把非空引用类型属性隐式推断为必填，
 * meta 未必带 required 标记（如 User.Name），漏传会 400。
 *
 * @param model 当前提交模型（已 serializeSubmitModel / applyPresetDefaults）
 * @param initial 编辑回填的初始模型（与 model 同口径）
 * @param fields 表单字段元数据
 * @returns 仅含变更字段与必填字段的提交对象
 */
export function pickChangedModel(
  model: Record<string, unknown>,
  initial: Record<string, unknown>,
  fields: FieldMeta[],
): Record<string, unknown> {
  // 必填字段：显式 required，或非空引用类型（String 且未标记 nullable）——
  // 对应 ASP.NET [ApiController] 的隐式必填推断，避免部分更新漏传导致 400
  const keepNames = new Set(
    fields
      .filter(
        (f) =>
          f.required ||
          (!f.primaryKey && !f.readOnly && f.typeName === 'String' && f.nullable !== true),
      )
      .map((f) => f.name.toLowerCase()),
  );
  const initialMap = new Map(Object.entries(initial).map(([k, v]) => [k.toLowerCase(), v]));
  // 映射用户字段的关联键可空性不在 /meta 中（nullable 属于显示字段），无法安全生成清空值；
  // 编辑态从有值清空时明确阻止，避免省略键导致后端保留旧值而界面误以为已清空。
  for (const field of fields) {
    if (!isUserField(field) || !field.mapField) continue;
    const key = mapValueKey(field);
    const before = initialMap.get(key.toLowerCase());
    const current = getValueByKey(model, key);
    if (!isEmptyFieldValue(before) && isEmptyFieldValue(current)) {
      throw new Error(t('暂不支持清空映射用户关联'));
    }
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(model)) {
    const lk = k.toLowerCase();
    if (keepNames.has(lk)) {
      out[k] = v;
    } else if (!initialMap.has(lk)) {
      if (!isEmptyFieldValue(v)) out[k] = v;
    } else if (!isSameFieldValue(v, initialMap.get(lk))) {
      out[k] = v;
    }
  }
  return out;
}

/**
 * 多选值归一为 string[]（对齐 Vue 皮肤 toMultiArray）
 *
 * 兼容三种来源：
 * - 数组（表单编辑中 LovSelect 直接回写的 string[]）
 * - 逗号分隔字符串（后端 String 列存储格式，如 "1,2"）
 * - JSON 字符串（如 '["1","2"]'）
 *
 * @param val 原始值
 * @returns 字符串数组
 */
function toMultiArray(val: unknown): string[] {
  if (val == null) return [];
  if (Array.isArray(val)) return val.filter((x) => x != null).map(String);
  const s = String(val).trim();
  if (!s) return [];
  try {
    const parsed = JSON.parse(s);
    if (Array.isArray(parsed)) return parsed.filter((x: unknown) => x != null).map(String);
  } catch {
    /* 非 JSON，按逗号拆分 */
  }
  return s
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x.length > 0);
}

/**
 * 编辑回填：将后端 camelCase 数据（列表行/详情）映射为表单字段值（PascalCase 字段名）
 *
 * 后端实体 JSON 序列化为 camelCase（如 { id, name, displayName, enable }），
 * 而 meta 下发的 DataField.name 为 PascalCase 实体属性名（如 Id/Name/DisplayName）。
 * 若直接用 form.setFieldsValue(data) 精确匹配，camelCase 键与 PascalCase 字段名对不上，
 * 编辑表单将全部为空（旧版问题：三方登录用户数据多时编辑完全看不到数据）。
 *
 * 归一规则：
 * - 按字段名大小写不敏感取值（复用 getValueByKey，兼容 Id↔id）；
 * - 布尔串 'true'/'false' → boolean（Enable 等）；
 * - 多选字段（multiple / itemType=multipleselect）逗号/JSON 字符串 → string[]（LovSelect 多选展示）。
 *
 * @param data 后端数据对象（列表行或详情）
 * @param fields 表单字段元数据（建议传全量字段，含主键，保证主键也进入表单 store）
 * @returns 以字段名为键的表单值
 */
export function mapDataToFormValues(data: Record<string, unknown>, fields: FieldMeta[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    // 映射字段（RoleName→RoleId）在表单里读写的是关联键，回填也要按键取值
    const key = mapValueKey(f);
    const v = getValueByKey(data, key);
    if (v === undefined) continue;
    let val: unknown = v === 'true' ? true : v === 'false' ? false : v;
    if (f.multiple || (f.itemType ?? '').toLowerCase() === 'multipleselect') {
      val = toMultiArray(val);
    }
    out[key] = val;
  }
  return out;
}

/**
 * 把 URL 查询参数映射为搜索控件值（外部跳转携带查询条件，如工作台指标卡跳转日志页）
 *
 * 后端 URL 参数名（`dtStart`/`dtEnd`/`success=false` 等，MVC 老约定）与 React 搜索字段名
 * （`CreateTime` 数组、`Success` 布尔）不一致，需按搜索字段元数据做映射：
 * - 时间范围字段（dateRange/datetimeRange）：URL `dtStart`/`dtEnd` 或 `{字段}Start`/`{字段}End` → [start, end]
 * - 布尔字段（switch）：URL `success` 或字段名小写 → true/false
 * - 其余字段：URL 参数名与字段名大小写不敏感匹配 → 原值
 *
 * @param params URL 查询参数对象（parseUrlQuery 结果）
 * @param fields 搜索字段元数据
 * @returns 以搜索字段名为键的控件值对象，供 SearchBar 回显
 * @example
 * mapUrlParamsToSearchValues({ dtStart: '2026-08-01', dtEnd: '2026-08-31', success: 'false' }, logSearchFields)
 * // => { CreateTime: ['2026-08-01', '2026-08-31'], Success: false }
 */
export function mapUrlParamsToSearchValues(
  params: Record<string, unknown>,
  fields: FieldMeta[],
): Record<string, unknown> {
  const rs: Record<string, unknown> = {};
  const lower = (s: string) => s.toLowerCase();
  // 小写键映射，支持大小写不敏感匹配
  const lowerMap = new Map(Object.entries(params).map(([k, v]) => [lower(k), v]));

  for (const f of fields) {
    const control = resolveSearchControl(f);
    const name = f.name;
    const lk = lower(name);

    // 区间查询项（kind=range）：/meta 已把主时间字段收敛为 name/end 两参，直接组成 [start, end]
    if (f.kind === 'range') {
      const start = params[name] ?? lowerMap.get(lk);
      const endKey = f.end ?? `${name}End`;
      const end = params[endKey] ?? lowerMap.get(lower(endKey));
      if (start != null || end != null) rs[name] = [start ?? undefined, end ?? undefined];
      continue;
    }

    if (control === 'dateRange' || control === 'datetimeRange') {
      // 时间范围：优先 dtStart/dtEnd（后端老参数），其次 {字段}Start/{字段}End
      const start = lowerMap.get('dtstart') ?? lowerMap.get(`${lk}start`);
      const end = lowerMap.get('dtend') ?? lowerMap.get(`${lk}end`);
      if (start != null || end != null) {
        rs[name] = [start != null ? String(start) : null, end != null ? String(end) : null];
      }
      continue;
    }

    if (control === 'numberRange' || control === 'timeRange') {
      // 数值/时间范围与最新 Vue 一致使用 `${name}_min` / `${name}_max`
      const min = lowerMap.get(`${lk}_min`);
      const max = lowerMap.get(`${lk}_max`);
      if (min != null || max != null) rs[name] = [min ?? null, max ?? null];
      continue;
    }

    if (control === 'switch') {
      // 布尔：URL 用 success 或字段名小写
      const v = lowerMap.get('success') ?? lowerMap.get(lk);
      if (v != null) rs[name] = v === true || v === 'true' || v === '1';
      continue;
    }

    // 其余字段：URL 参数名与字段名大小写不敏感匹配
    if (lowerMap.has(lk)) {
      const v = lowerMap.get(lk);
      // lovMulti 多选（角色/部门等）：逗号串 → 数组
      if (control === 'lovMulti' && typeof v === 'string') rs[name] = v.split(',');
      else rs[name] = v;
    }
  }
  return rs;
}
