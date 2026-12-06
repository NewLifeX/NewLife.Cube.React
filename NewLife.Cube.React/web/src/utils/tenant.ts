/**
 * 我的租户展示辅助函数
 *
 * 统一页面与个人中心摘要的租户名称、状态、日期与当前租户文案，避免两处漂移。
 */
import type { TenantMembership, TenantMembershipsResult } from '@/api/tenants';
import { t } from '@/i18n';

/** 租户显示名：名称优先，其次编码，最后按编号兜底 */
export function tenantDisplayName(item: TenantMembership): string {
  return item.name || item.code || t('租户{{id}}', { id: item.tenantId });
}

/** 租户状态文案：租户停用优先于成员停用 */
export function tenantStatusText(item: TenantMembership): string {
  if (!item.tenantEnable) return t('租户已停用');
  if (!item.enable) return t('成员已停用');
  return t('已启用');
}

/** 租户状态标签颜色 */
export function tenantStatusColor(item: TenantMembership): 'success' | 'default' {
  return item.enable && item.tenantEnable ? 'success' : 'default';
}

/** 当前租户显示名；0 且系统管理员表示系统管理后台 */
export function currentTenantName(data: TenantMembershipsResult): string {
  const currentId = data.currentTenantId ?? 0;
  if (currentId === 0) return data.isSystemAdmin ? t('系统管理后台') : '';

  const current = (data.items ?? []).find((item) => item.isCurrent || item.tenantId === currentId);
  return current ? tenantDisplayName(current) : t('租户{{id}}', { id: currentId });
}

/** 加入时间：后端未填写时返回 0001-01-01，统一显示占位符 */
export function tenantDateText(value?: string): string {
  if (!value || value.startsWith('0001-01-01')) return '-';
  return value.replace('T', ' ').replace('Z', '').slice(0, 19);
}

/** 是否允许切换到该租户：后端 canSwitch 且不是当前租户 */
export function canSwitchTenant(item: TenantMembership): boolean {
  return !!item.canSwitch && !item.isCurrent;
}
