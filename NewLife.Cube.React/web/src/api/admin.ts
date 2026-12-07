/**
 * 系统管理特殊页数据接口（对齐后端 `Areas/Admin/Controllers` 的 API 版端点）
 *
 * 这些页面没有 `${type}/meta` 元数据，接口由后端自定义返回结构，统一走实体客户端：
 * 后端控制器位于 `/api/Admin/*` 前缀之下，`api.client` 会自动补 `/api` 前缀。
 */
import { api } from '@/api';

/** 服务器变量：请求头 / 请求属性 */
export interface NameValue {
  /** 名称 */
  name?: string;
  /** 值 */
  value?: unknown;
}

/** `/Admin/Index/ServerVarList` 响应 */
export interface ServerVarResult {
  /** 请求头列表 */
  server?: NameValue[];
  /** 请求对象类型全名 */
  requestName?: string;
  /** 请求属性列表 */
  request?: NameValue[];
}

/** `/Admin/Index/ProcessList` 响应项 */
export interface ProcessModuleItem {
  name?: string;
  companyName?: string;
  productName?: string;
  description?: string;
  version?: string;
  size?: number;
  fileName?: string;
}

/** `/Admin/Index/AssemblyList` 响应项 */
export interface AssemblyItem {
  name?: string;
  title?: string;
  fileVersion?: string;
  version?: string;
  compileTime?: string;
  location?: string;
}

/** 数据库连接（`GET /Admin/Db`） */
export interface DbItem {
  name?: string;
  type?: string;
  connStr?: string;
  version?: string;
  driver?: string;
  driverVersion?: string;
  entities?: number;
  tables?: number;
  backups?: number;
}

/** 表/列结构（`/Admin/Db/tables`、`/Admin/Db/entities`） */
export interface DbSchemaColumn {
  name?: string;
  columnName?: string;
  displayName?: string;
  type?: string;
  length?: number;
  precision?: number;
  scale?: number;
  primaryKey?: boolean;
  identity?: boolean;
  nullable?: boolean;
  unique?: boolean;
  description?: string;
}

/** 表结构（含行数与列） */
export interface DbSchemaTable {
  name?: string;
  tableName?: string;
  displayName?: string;
  count?: number;
  columns?: DbSchemaColumn[];
}

/** 模型差异项（`/Admin/Db/diff`） */
export interface DbDiffTable {
  name?: string;
  tableName?: string;
  displayName?: string;
  hasEntityModel?: boolean;
  extraColumns?: string[];
  xmlFragment?: string;
}

/** 后端响应信封只取 data（业务码非 0 由后端抛异常，HTTP 层非 2xx 由调用方处理） */
function dataOf<T>(res: { data?: unknown }): T {
  const body = res?.data as { data?: T } | T | undefined;
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>))
    return (body as { data?: T }).data as T;
  return body as T;
}

/** 服务器变量与请求信息 */
export async function fetchServerVars(): Promise<ServerVarResult> {
  const res = await api.client.get('/Admin/Index/ServerVarList');
  return dataOf<ServerVarResult>(res) ?? {};
}

/**
 * 进程模块列表
 *
 * @param model `All` 全部模块；缺省仅用户模块（过滤 Microsoft 出品模块）
 */
export async function fetchProcessModules(model?: 'All'): Promise<ProcessModuleItem[]> {
  const res = await api.client.get('/Admin/Index/ProcessList', { params: model ? { model } : undefined });
  const list = dataOf<ProcessModuleItem[]>(res);
  return Array.isArray(list) ? list : [];
}

/**
 * 程序集列表
 *
 * @param model `All` 全部程序集；缺省仅用户程序集
 */
export async function fetchAssemblies(model?: 'All'): Promise<AssemblyItem[]> {
  const res = await api.client.get('/Admin/Index/AssemblyList', { params: model ? { model } : undefined });
  const list = dataOf<AssemblyItem[]>(res);
  return Array.isArray(list) ? list : [];
}

/** 数据库连接列表 */
export async function fetchDatabases(type = '/Admin/Db'): Promise<DbItem[]> {
  const res = await api.client.get(type);
  const list = dataOf<DbItem[]>(res);
  return Array.isArray(list) ? list : [];
}

/**
 * 数据库实际表结构（数据库多出的列以数据库为准）
 *
 * @param name 连接名
 * @param type 数据库页路径前缀
 */
export async function fetchDbTables(name: string, type = '/Admin/Db'): Promise<DbSchemaTable[]> {
  const list = dataOf<DbSchemaTable[]>(await api.client.get(`${type}/tables`, { params: { name } }));
  return Array.isArray(list) ? list : [];
}

/**
 * 实体模型结构（以实体类字段为准）
 *
 * @param name 连接名
 * @param type 数据库页路径前缀
 */
export async function fetchDbEntities(name: string, type = '/Admin/Db'): Promise<DbSchemaTable[]> {
  const list = dataOf<DbSchemaTable[]>(await api.client.get(`${type}/entities`, { params: { name } }));
  return Array.isArray(list) ? list : [];
}

/**
 * 模型差异：数据库有、实体模型没有的表与字段
 *
 * @param name 连接名
 * @param type 数据库页路径前缀
 */
export async function fetchDbModelDiff(name: string, type = '/Admin/Db'): Promise<DbDiffTable[]> {
  const list = dataOf<DbDiffTable[]>(await api.client.get(`${type}/diff`, { params: { name } }));
  return Array.isArray(list) ? list : [];
}

/**
 * 压缩数据库（回收空闲空间）
 *
 * @param name 连接名
 * @param type 数据库页路径前缀
 */
export async function compactDatabase(name: string, type = '/Admin/Db'): Promise<void> {
  await api.client.post(`${type}/compact`, null, { params: { name } });
}

/**
 * 以二进制方式读取接口响应（下载文件或导出数据）
 *
 * 使用与全局客户端相同的令牌与附加请求头，避免用原生 `fetch` 绕过 `Authorization`。
 *
 * @param url 同源地址（自动补 `/api` 前缀，如 `/Admin/User/export`）
 * @param params 查询参数
 * @returns Blob；后端返回 JSON 错误信封时抛错
 */
export async function downloadBlob(url: string, params?: Record<string, unknown>): Promise<Blob> {
  const res = await api.client.get(url, { params, responseType: 'blob' });
  const blob = res.data as Blob;
  // 业务错误时后端返回 200 + JSON，axios 以 blob 包装，需要按内容类型识别
  const contentType = blob?.type || '';
  if (contentType.includes('json')) {
    const text = await blob.text();
    let message = text;
    try {
      const body = JSON.parse(text) as { message?: string; data?: string };
      message = body.message || (typeof body.data === 'string' ? body.data : '');
    } catch {
      /* 非 JSON：直接使用原文 */
    }
    throw new Error(message || '');
  }
  return blob;
}

/**
 * 触发浏览器下载
 *
 * @param blob 文件内容
 * @param fileName 保存文件名
 */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
