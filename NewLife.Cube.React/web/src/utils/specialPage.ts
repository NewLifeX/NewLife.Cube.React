/**
 * 特殊页路径判定（单一事实源）
 *
 * 这些页面**不是**实体 CRUD 页，后端没有 `${type}/meta` 端点：
 * - 服务器信息 `/Admin/Index/Main`
 * - 数据库页 `/Admin/Db`
 * - 工作台部件 `/Cube/Widget`
 * - 值集管理 `/Admin/Lov`（`/meta` 被 LovController.Meta(lovCode) 服务接口占用）
 *
 * 路由层（DefaultEntityPage）与列表分发层（DefaultListPage）都必须用同一份清单，
 * 否则会在其中一层发起多余的 meta 探测，产生 404 控制台噪音并拖慢首屏。
 */

/** 特殊页路径后缀（小写匹配） */
const SPECIAL_SUFFIXES = [
  '/index/main',
  '/db',
  '/cube/widget',
  '/widget',
  '/admin/lov',
  '/admin/file',
  '/admin/notificationsend',
];

/**
 * 是否已知特殊页（不走实体 meta 探测，直接按路径分发）
 *
 * @param pathname 当前路由路径
 * @returns 命中特殊页返回 true
 */
export function isSpecialApiPath(pathname: string): boolean {
  const lower = (pathname || '').toLowerCase();
  return SPECIAL_SUFFIXES.some((suffix) => lower.endsWith(suffix));
}

/**
 * 是否为租户成员管理页（K-03）
 *
 * 租户关系（TenantUser）列表只允许从租户列表行「成员」进入，后端要求带 `tenantId` 查询参数，
 * 缺少参数时直接抛业务错误。该页由三级路由渲染，因此路由层判定必须先去掉 `/Edit|/Add|/Detail` 后缀。
 *
 * @param pathname 当前路由路径（可带表单后缀）
 * @returns 命中租户成员页返回 true
 */
export function isTenantMemberPath(pathname: string): boolean {
  const base = (pathname || '').replace(/\/+(edit|add|new|detail)$/i, '');
  return /\/admin\/tenantuser\/?$/i.test(base);
}
