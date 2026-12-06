/**
 * 我的租户 API（/Auth/*）
 *
 * 共享包 @newlifex/cube@0.2.0 的 switchTenant 发送 JSON body，而后端 SwitchTenant 是简单参数、
 * 默认从查询字符串绑定；这里统一复用通用认证请求的静默错误版 silentServiceClient，
 * 用 query 传 tenantId，并由页面统一展示加载/切换错误，避免拦截器重复提示。
 */
import type { ApiResponse } from '@newlifex/cube';
import { silentServiceClient } from '@/api';

/** 租户成员关系（对齐后端 TenantMembership） */
export interface TenantMembership {
  /** 租户编号 */
  tenantId: number;
  /** 租户编码 */
  code?: string;
  /** 租户名称 */
  name?: string;
  /** 成员关系是否启用 */
  enable?: boolean;
  /** 租户是否启用 */
  tenantEnable?: boolean;
  /** 租户内角色名称 */
  roleNames?: string;
  /** 加入时间 */
  joinTime?: string;
  /** 是否当前租户 */
  isCurrent?: boolean;
  /** 是否可切换：成员启用且租户启用；系统管理员只看租户是否启用 */
  canSwitch?: boolean;
}

/** /Auth/Tenants 响应 */
export interface TenantMembershipsResult {
  /** 是否启用多租户 */
  enableTenant: boolean;
  /** 当前租户编号。0=管理后台 */
  currentTenantId?: number;
  /** 租户模式 */
  tenantMode?: number;
  /** 是否系统管理员 */
  isSystemAdmin?: boolean;
  /** 当前用户全部成员关系（含停用关系与停用租户） */
  items?: TenantMembership[];
}

/** 统一取响应信封 */
function unwrap<T>(res: { data?: unknown }): ApiResponse<T> {
  return (res?.data ?? { code: -1, message: '' }) as ApiResponse<T>;
}

/**
 * 读取当前用户全部租户成员关系
 *
 * @returns 租户开关、当前租户、是否系统管理员与全部成员关系
 */
export async function fetchTenantMemberships(): Promise<TenantMembershipsResult> {
  const body = unwrap<TenantMembershipsResult>(await silentServiceClient.get('/Auth/Tenants'));
  if (body.code !== 0 || !body.data) throw new Error(body.message || '');

  return body.data;
}

/**
 * 切换当前租户
 *
 * @param tenantId 租户编号。0=管理后台（仅系统管理员），大于 0=租户
 */
export async function switchTenant(tenantId: number): Promise<void> {
  // 后端 SwitchTenant(Int32 tenantId) 是 [ApiController] 下的简单参数，默认从查询字符串绑定；
  // 共享包 api.user.switchTenant 发送 JSON body，拿不到参数，因此这里显式走 query。
  const body = unwrap<boolean>(
    await silentServiceClient.post('/Auth/SwitchTenant', null, { params: { tenantId } }),
  );
  if (body.code !== 0) throw new Error(body.message || '');
}
