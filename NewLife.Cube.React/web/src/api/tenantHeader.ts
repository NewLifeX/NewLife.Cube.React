/**
 * 租户标识请求头
 *
 * 后端 `GetTenantId()` 的解析顺序是 Cookie → X-Tenant → X-Tenant-Id → Query，
 * 其中 Cookie 由后端在登录/切换时自行写入，前端只需要在**尚未拿到 Cookie** 的
 * 关键节点（登录页首次登录）补一个 `X-Tenant` 请求头：
 *
 * - 登录页带 `?tenant=xxx` 打开时，登录请求本身就要落到该租户，
 *   否则普通用户会先被判定为「没有有效租户」而登录失败；
 * - 登录成功后后端会写入租户 Cookie，之后所有请求以 Cookie 为准，
 *   这里主动清空，避免前端残留的旧租户头盖掉用户在界面上的切换（Cookie 优先只是后端的顺序，
 *   但一旦 Cookie 被清，残留请求头就会变成事实上的"选择"）。
 */

/** 当前生效的租户标识（仅登录阶段使用，登录后清空） */
let headerTenant: string | undefined;

/**
 * 设置登录阶段使用的租户标识
 *
 * @param tenant 租户编号/编码/名称；为空表示不携带该请求头
 */
export function setTenantHeader(tenant?: string): void {
  headerTenant = tenant && tenant.trim() ? tenant.trim() : undefined;
}

/** 清空登录阶段的租户标识（登录成功后调用，交给后端 Cookie 接管） */
export function clearTenantHeader(): void {
  headerTenant = undefined;
}

/**
 * 取当前应附加的租户请求头
 *
 * @returns 需要附加时返回 `{ 'X-Tenant': 标识 }`，否则返回空对象
 */
export function getTenantHeaders(): Record<string, string> {
  return headerTenant ? { 'X-Tenant': headerTenant } : {};
}
