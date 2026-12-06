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
  | 'mapSelect' // 映射字段下拉（RoleName→RoleId 等，按关联表数据源选择并提交关联键）
  | 'mapInput' // 映射键值输入（关联表过大、无数据源时退回）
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
  | 'switch' // 布尔（是 / 否）
  | 'fileExists' // 附件存在性（有 / 无）
  | 'areaCascader'; // 省市区级联选择（省/市/区/乡镇，层级由 itemType 后缀 1~4 指定）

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
