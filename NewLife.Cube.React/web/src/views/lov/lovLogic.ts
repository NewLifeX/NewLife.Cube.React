/**
 * 值集管理页纯逻辑（无 React 依赖，便于单测）
 *
 * 后端 `LovController` 的接口契约：
 * - `GET    {type}?pageIndex&pageSize&Q&type`       → `{ data: LovDef[], page: { totalCount } }`
 * - `POST   {type}`                                 → 新增手工定义，`data.id = LovCode`
 * - `PUT    {type}/{id}`                            → 更新手工定义
 * - `DELETE {type}/{id}`                            → 删除手工定义
 * - `GET    {type}/GetConfig?id={lovCode}`          → 值集完整配置
 * - `POST   {type}/SaveConfig`                      → 保存枚举值 / 列表配置（全量替换子表）
 *
 * 值集编码必须以 `Enum.` 或 `List.` 开头，且前缀必须与类型一致（后端强校验）；
 * 本模块统一在提交前归一，避免用户手工输入前缀出错。
 */

/** 值集类型 */
export type LovType = 'ENUM' | 'LIST';

/** 值集手工定义行（列表接口返回） */
export interface LovDef {
  /** 主键即值集编码 */
  id: string;
  lovCode: string;
  name?: string;
  type: LovType;
  valueField?: string;
  labelField?: string;
  /** MANUAL=手工定义，AUTO=代码声明 */
  source?: string;
  enabled?: boolean;
  remark?: string;
  createTime?: string;
  updateTime?: string;
}

/** 枚举值明细 */
export interface LovEnumItem {
  value: string;
  label: string;
  sort: number;
  enabled: boolean;
  extra?: string;
}

/** 列表型值集的数据源配置 */
export interface LovListConfig {
  requestUrl?: string;
  method?: string;
  pageable?: boolean;
  pageNumField?: string;
  pageSizeField?: string;
  dataPath?: string;
  totalPath?: string;
  fixedParams?: string;
  proxyRequest?: boolean;
}

/** 列表型值集的搜索字段 */
export interface LovSearchField {
  field: string;
  title: string;
  componentType: string;
  paramType: string;
  required: boolean;
  defaultValue?: string;
  sort: number;
  refLovCode?: string;
}

/** 列表型值集的表格列 */
export interface LovTableColumn {
  field: string;
  title: string;
  width?: number;
  align?: string;
  sortable: boolean;
  refLovCode?: string;
  formatType?: string;
  sort: number;
}

/** 值集完整配置（GetConfig 返回） */
export interface LovConfig {
  id: string;
  lovCode: string;
  name?: string;
  type: LovType;
  source?: string;
  valueField?: string;
  labelField?: string;
  enabled?: boolean;
  enumItems?: LovEnumItem[];
  listConfig?: LovListConfig | null;
  searchFields?: LovSearchField[];
  tableColumns?: LovTableColumn[];
}

/** 新增/编辑弹窗的表单值 */
export interface LovDefFormValues {
  type: LovType;
  lovCode: string;
  name?: string;
  valueField?: string;
  labelField?: string;
  enabled?: boolean;
  remark?: string;
}

/**
 * 去掉值集编码前缀（Enum./List.，大小写不敏感）
 *
 * @param code 值集编码
 * @returns 不含前缀的编码
 */
export function stripLovPrefix(code: string): string {
  return (code ?? '').replace(/^(enum|list)\./i, '').trim();
}

/**
 * 归一值集编码：按类型补齐 `Enum.` / `List.` 前缀
 *
 * @param type 值集类型
 * @param code 用户输入的编码（可带任意大小写前缀）
 * @returns 归一后的值集编码
 * @example
 * normalizeLovCode('ENUM', 'OrderStatus') // 'Enum.OrderStatus'
 * normalizeLovCode('LIST', 'list.Dept') // 'List.Dept'
 */
export function normalizeLovCode(type: LovType, code: string): string {
  const body = stripLovPrefix(code);
  if (!body) return '';
  return `${type === 'ENUM' ? 'Enum' : 'List'}.${body}`;
}

/**
 * 构建新增/编辑值集定义的请求体
 *
 * @param values 弹窗表单值
 * @returns 后端 `ParseDef` 可识别的请求体
 */
export function buildDefPayload(values: LovDefFormValues): Record<string, unknown> {
  const type: LovType = values.type === 'LIST' ? 'LIST' : 'ENUM';
  const payload: Record<string, unknown> = {
    lovCode: normalizeLovCode(type, values.lovCode),
    name: values.name ?? '',
    type,
    source: 'MANUAL',
    enabled: values.enabled ?? true,
    remark: values.remark ?? null,
  };
  if (type === 'LIST') {
    payload.valueField = values.valueField || 'id';
    payload.labelField = values.labelField || 'name';
  }
  return payload;
}

/**
 * 构建枚举值保存请求体（过滤空值并补齐默认排序）
 *
 * @param code 值集编码
 * @param items 枚举值
 * @returns SaveConfig 请求体
 */
export function buildEnumSavePayload(code: string, items: LovEnumItem[]): Record<string, unknown> {
  const list = (items ?? [])
    .filter((e) => (e.value ?? '').trim() !== '')
    .map((e, i) => ({
      value: e.value.trim(),
      label: (e.label ?? '').trim() || e.value.trim(),
      sort: Number.isFinite(e.sort) ? e.sort : i + 1,
      enabled: e.enabled !== false,
    }));
  return { id: code, enumItems: list };
}

/**
 * 构建列表型值集保存请求体（子表全量替换）
 *
 * @param code 值集编码
 * @param config 数据源配置
 * @param searchFields 搜索字段
 * @param tableColumns 表格列
 * @returns SaveConfig 请求体
 */
export function buildListSavePayload(
  code: string,
  config: LovListConfig,
  searchFields: LovSearchField[] = [],
  tableColumns: LovTableColumn[] = [],
): Record<string, unknown> {
  return {
    id: code,
    listConfig: {
      requestUrl: config.requestUrl ?? '',
      method: config.method || 'GET',
      pageable: config.pageable === true,
      pageNumField: config.pageNumField ?? null,
      pageSizeField: config.pageSizeField ?? null,
      dataPath: config.dataPath ?? null,
      totalPath: config.totalPath ?? null,
      fixedParams: config.fixedParams ?? null,
      proxyRequest: config.proxyRequest === true,
    },
    searchFields: (searchFields ?? [])
      .filter((e) => (e.field ?? '').trim() !== '')
      .map((e, i) => ({
        ...e,
        field: e.field.trim(),
        title: (e.title ?? '').trim() || e.field.trim(),
        sort: e.sort ?? i + 1,
      })),
    tableColumns: (tableColumns ?? [])
      .filter((e) => (e.field ?? '').trim() !== '')
      .map((e, i) => ({
        ...e,
        field: e.field.trim(),
        title: (e.title ?? '').trim() || e.field.trim(),
        sort: e.sort ?? i + 1,
      })),
  };
}

/**
 * 归一值集配置响应，补齐可编辑状态需要的默认值
 *
 * @param raw GetConfig 返回的 data
 * @returns 归一后的配置
 */
export function normalizeConfig(raw: Partial<LovConfig> | null | undefined): LovConfig {
  const data = raw ?? {};
  const type: LovType = data.type === 'LIST' ? 'LIST' : 'ENUM';
  return {
    id: data.id ?? data.lovCode ?? '',
    lovCode: data.lovCode ?? data.id ?? '',
    name: data.name,
    type,
    source: data.source,
    valueField: data.valueField,
    labelField: data.labelField,
    enabled: data.enabled !== false,
    enumItems: (data.enumItems ?? []).map((e, i) => ({
      value: e.value ?? '',
      label: e.label ?? '',
      sort: e.sort ?? i + 1,
      enabled: e.enabled !== false,
      extra: e.extra ?? undefined,
    })),
    listConfig: data.listConfig ? { method: 'GET', ...data.listConfig } : { method: 'GET' },
    searchFields: data.searchFields ?? [],
    tableColumns: data.tableColumns ?? [],
  };
}

/** 空枚举值行（新增一行时的默认值） */
export function newEnumItem(sort: number): LovEnumItem {
  return { value: '', label: '', sort, enabled: true };
}

/** 空搜索字段行 */
export function newSearchField(sort: number): LovSearchField {
  return {
    field: '',
    title: '',
    componentType: 'input',
    paramType: 'BODY',
    required: false,
    sort,
  };
}

/** 空表格列行 */
export function newTableColumn(sort: number): LovTableColumn {
  return { field: '', title: '', sortable: false, sort };
}
