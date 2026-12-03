/**
 * AI 助手页面上下文（纯函数 + 列表查询桥）
 *
 * 后端全局端点 /Ai/AiChat 依据 area/controller 解析目标控制器能力：
 * - 列表页 `/Admin/User` → area=Admin, controller=User
 * - 表单页 `/Admin/User/Edit?id=1` → 仍为 User（动作段 Edit 必须剔除，否则解析不到实体工具）
 * - 详情页 `/Admin/User/Detail/1` → 仍为 User，页面类型为 detail
 *
 * 列表页的当前筛选条件不在 URL 中（React 列表页用本地状态），
 * 由 EntityListPage 通过 setAiListQuery 写入本模块，AiAssistant 发送请求时读取并编码为 _query。
 */
import { isFormPath } from '@/utils/route';
import { toPascalCase } from '@/utils/url';

/** AI 请求页面类型（对齐后端 CubeAiChatRequest.Page） */
export type AiPageKind = 'list' | 'form' | 'detail';

/** AI 目标页面解析结果 */
export interface AiTarget {
  /** 区域名，如 Admin；非区域页面为空 */
  area: string;
  /** 控制器名，如 User */
  controller: string;
  /** 去掉表单/详情动作段后的页面基础路径 */
  basePath: string;
}

/**
 * 去掉编辑/新增/详情动作段，得到实体页面基础路径
 *
 * @param pathname 当前路径，如 `/Admin/User/Detail/123`
 * @returns 基础路径 `/Admin/User`；根路径返回 `/`
 */
export function entityBasePath(pathname: string): string {
  let path = (pathname || '/').replace(/\/+$/, '');
  // 静态详情路由 /Admin/User/Detail/123
  path = path.replace(/\/+detail\/\d+$/i, '');
  // 表单/详情后缀 /Edit /Add /New /Detail
  path = path.replace(/\/+(edit|add|new|detail)$/i, '');
  return path || '/';
}

/**
 * 解析 AI 请求的目标页面
 *
 * 只取基础路径的前两段并转 PascalCase，动作段不参与解析，
 * 与后端 IActionDescriptorCollectionProvider 的 area/controller 名称匹配。
 *
 * @param pathname 当前路径
 * @returns area/controller 与基础路径
 * @example
 * resolveAiTarget('/Admin/User/Edit') // { area: 'Admin', controller: 'User', basePath: '/Admin/User' }
 * resolveAiTarget('/User')            // { area: '', controller: 'User', basePath: '/User' }
 */
export function resolveAiTarget(pathname: string): AiTarget {
  const basePath = entityBasePath(pathname);
  const segs = basePath
    .split('?')[0]
    .split('/')
    .filter(Boolean)
    .map(toPascalCase)
    .slice(0, 2);

  const controller = segs.length > 1 ? segs[1] : segs[0] ?? '';
  const area = segs.length > 1 ? segs[0] : '';
  return { area, controller, basePath };
}

/**
 * 判定当前页面类型
 *
 * @param pathname 当前路径
 * @param search 当前查询串（可带 `?`）
 * @returns detail（详情页）/ form（新增或编辑表单）/ list（列表页）
 */
export function resolvePageKind(pathname: string, search: string): AiPageKind {
  if (/\/+detail(?:\/\d+)?$/i.test(pathname)) return 'detail';
  return isFormPath(pathname, search) ? 'form' : 'list';
}

/**
 * 读取当前记录编号：优先 `?id=`，其次 `/Detail/{id}`
 *
 * @param pathname 当前路径
 * @param search 当前查询串（可带 `?`）
 * @returns 记录编号；无记录返回 0
 */
export function resolveRecordId(pathname: string, search: string): number {
  const query = search.startsWith('?') ? search.slice(1) : search;
  const id = Number(new URLSearchParams(query).get('id') ?? 0) || 0;
  if (id > 0) return id;

  const match = pathname.match(/\/+detail\/(\d+)/i);
  return match ? Number(match[1]) || 0 : 0;
}

/** 列表查询条件桥：列表页写入当前筛选参数，AI 请求时读取（按实体路径隔离） */
let listQuery: { key: string; query: Record<string, unknown> } | null = null;

/** 实体路径键：区域/控制器归一化后比较，兼容大小写与 kebab 路由 */
function targetKey(pathname: string): string {
  const target = resolveAiTarget(pathname);
  return `${target.area}/${target.controller}`.replace(/^\/+/, '').toLowerCase();
}

/**
 * 登记列表页当前筛选条件
 *
 * @param pathname 列表页路径（表单/详情后缀会被归一化）
 * @param query 当前搜索参数
 */
export function setAiListQuery(pathname: string, query: Record<string, unknown>): void {
  listQuery = { key: targetKey(pathname), query: { ...query } };
}

/**
 * 清除列表查询条件（仅当路径匹配时）
 *
 * @param pathname 列表页路径
 */
export function clearAiListQuery(pathname: string): void {
  if (listQuery?.key === targetKey(pathname)) listQuery = null;
}

/**
 * 读取列表页当前筛选条件
 *
 * @param pathname 列表页路径
 * @returns 当前筛选参数；无登记或路径不匹配时返回空对象
 */
export function getAiListQuery(pathname: string): Record<string, unknown> {
  return listQuery?.key === targetKey(pathname) ? listQuery.query : {};
}

/**
 * 序列化查询参数为后端 Pager 可解析的查询串
 *
 * 数组使用 `name[0]=v` 形式，与 @newlifex/cube 的 qs 序列化保持一致；
 * 空值跳过，避免把空条件传给 AI 数据工具。
 *
 * @param params 搜索参数
 * @returns 查询串（未做 URL 编码）
 */
export function stringifyAiQuery(params: Record<string, unknown>): string {
  const sp = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === null || value === undefined || value === '') continue;
    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item === null || item === undefined || item === '') return;
        sp.append(`${key}[${index}]`, String(item));
      });
    } else if (typeof value === 'object') {
      sp.append(key, JSON.stringify(value));
    } else {
      sp.append(key, String(value));
    }
  }

  return sp.toString().replace(/\+/g, '%20');
}

/**
 * 把列表查询参数编码为后端要求的 Base64（_query）
 *
 * @param params 搜索参数
 * @returns UTF-8 Base64 字符串；无参数时返回空串
 */
export function encodeAiQuery(params: Record<string, unknown>): string {
  const text = stringifyAiQuery(params);
  if (!text) return '';

  const bytes = new TextEncoder().encode(text);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}
