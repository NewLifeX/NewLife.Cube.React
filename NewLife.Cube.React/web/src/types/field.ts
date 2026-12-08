/**
 * 字段映射共享类型定义（对齐 Vue 皮肤 core/types/field.ts）
 *
 * 后端 meta 下发的字段元数据（NewLife.Cube `DataField`）经归一为 `FieldMeta`，
 * 由 `utils/fieldControl.ts` 统一解析为控件类型，驱动列表渲染 / 动态搜索 / 表单编辑三处视图。
 */
import type { DataField } from '@newlifex/cube';
import { caseInsensitive } from '@/utils/caseInsensitive';

/** 表单 / 编辑控件类型（全项目唯一枚举，对齐 Vue ControlType） */
export type ControlType =
  | 'input' // 普通文本输入
  | 'textarea' // 大文本多行
  | 'inputNumber' // 数值输入
  | 'switch' // 布尔开关
  | 'datePicker' // 日期时间选择
  | 'date' // 日期选择（纯日期，无时间）
  | 'timePicker' // 时间选择（HH:mm:ss）
  | 'lov' // 值集单选（枚举 / 单选）
  | 'lovMulti' // 值集多选
  | 'upload' // 文件上传
  | 'image' // 图片上传 + 预览
  | 'json' // Json 编辑器
  | 'richHtml' // 富文本（html）
  | 'richMarkdown' // 富文本（markdown）
  | 'color' // 颜色选择器
  | 'icon' // 图标选择器
  | 'email' // 邮箱（带校验）
  | 'tel' // 手机（带校验）
  | 'url' // 网址（带校验）
  | 'areaCascader' // 省市区级联选择（省/市/区/乡镇，层级由 itemType 后缀 1~4 指定）
  | 'timeSpan' // 时长（时:分:秒 分栏输入，ItemType=TimeSpan，值仍是整数秒/毫秒…）
  | 'cron' // Cron 表达式（ItemType=cron，六段输入 + 模板 + 人话预览）
  | 'mapSelect' // 映射字段下拉（RoleName→RoleId 等，按关联表数据源选择并提交关联键）
  | 'mapInput' // 映射键值输入（关联表过大、无数据源且无 mapProvider 时退回）
  | 'mapRemote' // 映射远程选择（有 mapProvider、无数据源时按关键字检索关联表，提交关联键）
  | 'userSelect' // 用户/大基数关联远程模糊选择（ItemType=user，提交用户编号）
  | 'password' // 密码（遮蔽显示，ItemType=password/secret）
  | 'readonly'; // 只读文本（Guid 等）

/** 动态搜索控件类型（搜索区子集，对齐 Vue SearchControlType） */
export type SearchControlType =
  | 'text' // 模糊文本
  | 'numberRange' // 数值范围
  | 'dateRange' // 日期范围
  | 'datetimeRange' // 日期时间范围
  | 'timeRange' // 时间范围
  | 'lov' // 值集单选
  | 'lovMulti' // 值集多选
  | 'user' // 大基数关联（用户）：远程模糊选择，提交用户编号
  | 'map' // 关联表远程模糊选择（mapProvider：实体/键/显示字段），提交关联键
  | 'switch' // 布尔（是 / 否）
  | 'fileExists' // 附件存在性（有 / 无）
  | 'areaCascader' // 省市区级联选择（省/市/区/乡镇，层级由 itemType 后缀 1~4 指定）
  | 'hidden'; // 不渲染的搜索项（无数据源、无映射的纯数值列）

/** 列表单元格渲染类型（对齐 Vue ListControlType） */
export type ListControlType =
  | 'text' // 普通文本
  | 'number' // 数值（右对齐）
  | 'boolean' // 布尔（开关 / 标签）
  | 'date' // 日期
  | 'time' // 时间（HH:mm:ss）
  | 'color' // 颜色色块
  | 'icon' // 图标预览
  | 'image' // 图片缩略图
  | 'json' // Json 折叠展示
  | 'html' // 富文本摘要
  | 'lov' // 值集翻译（标签）
  | 'file' // 文件链接
  | 'percent' // 百分比（值 / 缩放 × 100，后缀 %）
  | 'money' // 金额（千分位 + 2 位小数）
  | 'decimal' // 定点小数（decimal(p,s) 的 s 位）
  | 'timespan' // 时长（TimeSpan / TimeSpan:<格式>，按描述单位换算）
  | 'timestamp' // Unix 秒时间戳（数值列 Time / Time:<格式>）
  | 'gmk' // 容量（GMK，1024 进制 K/M/G…）
  | 'readonly'; // 只读文本（Guid）

/** 关联表信息（后端 `/meta` 的 `mapProvider`，用于远程模糊选择关联键） */
export interface MapProviderMeta {
  /** 关联实体名（如 User / Tenant / Department） */
  entity?: string;
  /** 关联键字段名（如 UserId / TenantId）；缺省时前端按 Id 读取 */
  key?: string;
  /** 关联表主显示字段名（显示在下拉候选里）；缺省时前端按 Name/DisplayName 兜底 */
  display?: string;
  /** 关联表名，用于兜底接口地址 */
  table?: string;
}

/** 选项 */
export interface FieldOption {
  value: string | number;
  label: string;
}

/** 统一字段元数据（对齐 Vue FieldMeta；后端 DataField 前端归一结构） */
export interface FieldMeta {
  /** 字段名（与后端属性名一致，如 Id / Name / Kind） */
  name: string;
  /** 显示名（中文标签） */
  displayName?: string;
  /** 分类（配置页表单分组，对应后端 [Category]） */
  category?: string;
  /** CLR 类型名：String / Int32 / Int64 / Decimal / Double / Single / Boolean / DateTime / TimeSpan / Enum / Guid / 枚举真实类型名 */
  typeName: string;
  /** 后端 ItemType：image / file / json / html / markdown / color / icon / mail / mobile / url / singleSelect / multipleSelect / date / time 等 */
  itemType?: string;  /** 字段长度（String 大文本判定依据，Length >= 300 视为大文本） */
  length?: number;
  /** 数值精度（总位数） */
  precision?: number;
  /** 小数位数（用于 inputNumber 的 step/precision） */
  scale?: number;
  /** 是否允许空 */
  nullable?: boolean;
  /** 是否必填 */
  required?: boolean;
  /** 是否主键 */
  primaryKey?: boolean;
  /** 是否只读 */
  readOnly?: boolean;
  /** 描述（用作表单占位提示） */
  description?: string;
  /** 值集编码（枚举 / singleSelect / multipleSelect 由后端静态构造下发，前端绝不硬编码） */
  lovCode?: string;
  /** 是否多选（multipleSelect 为 true） */
  multiple?: boolean;
  /** 数据字典（键值对列表） */
  dataSource?: Record<string, string>;
  /** 映射字段名（如 RoleName 通过 Map 指向 RoleId）。表单读写应落到该关联键 */
  mapField?: string;
  /** 映射键的 CLR 类型名（如 RoleId → Int32）；无数据源时据此决定退回数字输入还是只读 */
  mapTypeName?: string;
  /**
   * 关联表信息（后端 `/meta` 的 `mapProvider`）。
   *
   * 关联表很大（用户、海量租户）时后端不下发 `dataSource`，搜索区据此改走远程模糊搜索，
   * 提交的是关联键而不是显示名。
   */
  mapProvider?: MapProviderMeta;
  /** 选项（LOV 模式一般留空，由接口拉取） */
  options?: FieldOption[];
  /** 链接 URL（支持变量替换 {Id} 等） */
  url?: string;
  /** 链接目标 */
  target?: string;
  /** 链接文字。列表单元格有 url 时优先显示该文字（如「追踪」），为空回退显示字段值 */
  text?: string;
  /** 取值字段。列表单元格优先取该字段值，为空时回退到本字段（如名称列优先显示昵称） */
  valueField?: string;
  /** 是否可见。列表字段 false 表示默认隐藏，表格设置可勾选打开（浏览器偏好可覆盖） */
  visible?: boolean;
  /** 表头文字（优先于 displayName） */
  header?: string;
  /** 表头提示文字 */
  headerTitle?: string;
  /** 单元格提示文字（支持占位符） */
  title?: string;
  /** 数据动作。action 表示点击链接走 AJAX 请求后刷新列表 */
  dataAction?: string;
  /** 文本对齐（后端 TextAligns 枚举值或 left/center/right） */
  textAlign?: string | number;
  /** 最大宽度（超长文本截断的字符数） */
  maxWidth?: number;
  /** 列最小宽度（像素，后端 ListField.MinWidth）。与 columnMaxWidth 搭配时列宽在区间内随内容撑开 */
  minWidth?: number;
  /** 列上限宽度（像素，后端 ListField.ColumnMaxWidth）。超出后省略并悬浮查看全文 */
  columnMaxWidth?: number;
  /** 单元格样式类 */
  class?: string;
  /** 非实体列（虚拟字段，不参与实体提交） */
  virtual?: boolean;
  /** 前端渲染器名（后端 view / ItemView / GroupView） */
  view?: string;
  /** 渲染器扩展属性（后端 DataField.Properties，核心不解释） */
  props?: Record<string, unknown>;
  /** 搜索项类型：keyword 由关键字框统一处理，range 为区间 */
  kind?: 'keyword' | 'range';
  /** 区间结束参数名（kind=range） */
  end?: string;
  /** 区间对应的实体字段名（kind=range） */
  field?: string;
  /** 级联父字段名（父变过滤子，如 OrderType → Section） */
  parentField?: string;
}

/**
 * 读取正整数字段值（列宽等），非法/缺失返回 undefined
 *
 * @param value 原始值（可能是数字、数字字符串或空）
 * @returns 大于 0 的整数；否则 undefined
 */
function toPositiveInt(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : undefined;
}

/**
 * 归一后端下发的关联表信息（`mapProvider`）
 *
 * 字段名可能为 PascalCase/camelCase 混用，统一按大小写不敏感读取；
 * 无有效实体名时视为未下发（避免渲染一个永远搜不到东西的搜索项）。
 *
 * @param value 后端原始 mapProvider
 * @returns 归一后的关联表信息；缺失或无效时 undefined
 */
export function toMapProvider(value: unknown): MapProviderMeta | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const p = caseInsensitive(value as Record<string, unknown>);
  const text = (v: unknown) => (v === null || v === undefined ? undefined : String(v).trim() || undefined);
  const entity = text(p.entity);
  if (!entity) return undefined;
  return { entity, key: text(p.key), display: text(p.display), table: text(p.table) };
}

/**
 * 后端 DataField → 前端 FieldMeta（透传字段）
 *
 * 字段元数据可能来自服务端（大小写可能变化），也可能被 preset/列偏好克隆为普通对象，
 * 统一走大小写不敏感读取：精确匹配优先，未命中再按大小写兜底。
 *
 * @param field 后端字段元数据
 * @returns 前端统一字段元数据
 */
export function toFieldMeta(field: DataField): FieldMeta {
  const f = caseInsensitive(field);
  return {
    name: f.name,
    displayName: f.displayName,
    category: f.category,
    typeName: f.typeName ?? 'String',
    itemType: f.itemType,
    length: f.length,
    precision: f.precision,
    scale: f.scale,
    nullable: f.nullable,
    required: f.required,
    primaryKey: f.primaryKey,
    readOnly: f.readOnly,
    description: f.description,
    lovCode: f.lovCode,
    multiple: f.multiple,
    dataSource: f.dataSource,
    // 映射字段（RoleName→RoleId）：当前发布版 @newlifex/cube 的 DataField 类型未必带 mapTypeName，按结构读取
    mapField: f.mapField,
    mapTypeName: (f as DataField & { mapTypeName?: string }).mapTypeName,
    // 关联表信息同样不在共享包类型里；后端可能给 PascalCase 或 camelCase，统一走 caseInsensitive 读取
    mapProvider: toMapProvider((f as DataField & { mapProvider?: unknown }).mapProvider),
    url: f.url,
    target: f.target,
    text: f.text,
    valueField: f.valueField,
    visible: f.visible,
    header: f.header,
    headerTitle: f.headerTitle,
    title: f.title,
    dataAction: f.dataAction,
    textAlign: f.textAlign,
    maxWidth: f.maxWidth,
    minWidth: toPositiveInt((f as DataField & { minWidth?: unknown }).minWidth),
    columnMaxWidth: toPositiveInt((f as DataField & { columnMaxWidth?: unknown }).columnMaxWidth),
    class: f.class,
    virtual: f.virtual,
    view: f.view,
    props: f.props,
    kind: f.kind,
    end: f.end,
    field: f.field,
    parentField: f.parentField,
  };
}
