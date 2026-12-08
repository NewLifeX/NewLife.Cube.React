/**
 * 租户成员管理 API（K-03 / SPA-63）
 *
 * 租户关系（TenantUser）是标准实体，复用 `EntityController<TenantUser>` 的 REST 端点：
 * - GET    /api/Admin/TenantUser?tenantId=      → 成员列表（后端强制要求租户）
 * - POST   /api/Admin/TenantUser?tenantId=      → 新增成员（租户/用户/角色由表单提交）
 * - PUT    /api/Admin/TenantUser/{id}?tenantId= → 更新成员
 * - DELETE /api/Admin/TenantUser/{id}?tenantId= → 移除成员
 * - POST   /api/Admin/TenantUser/enableSelect、disableSelect → 批量启用/停用
 * - GET    /api/Admin/TenantUser/meta           → 字段元数据（角色下拉等）
 *
 * 约定：
 * - 所有请求都显式携带 `tenantId`，既满足后端「只能从租户页进入」的校验，
 *   也避免切换租户或并发操作时落到别的租户。
 * - 后端在删除/停用租户管理员时会返回业务错误，前端直接展示后端消息。
 * - 用户选择走 `/Cube/UserSearch` 模糊检索，提交用户编号。
 */
import { api } from '@/api';

/** 单个成员行（后端列表返回 camelCase） */
export interface TenantMember {
  id: number;
  tenantId?: number;
  userId?: number;
  userName?: string;
  departmentId?: number;
  roleId?: number;
  roleIds?: string;
  roleNames?: string;
  enable?: boolean;
  createTime?: string;
}

/** 分页信息（对齐 ApiListResponse.page） */
export interface TenantMemberPager {
  pageIndex?: number;
  pageSize?: number;
  totalCount?: number;
  /** XCode 分页的 Int64 总数（大表时 totalCount 可能截断，优先读它） */
  longTotalCount?: string | number;
}

/** 成员列表查询参数 */
export interface TenantMemberQuery {
  /** 租户编号（必填） */
  tenantId: number;
  /** 页码（从 1 开始） */
  pageIndex?: number;
  /** 每页条数 */
  pageSize?: number;
  /** 关键字：账号 / 昵称 / 角色 */
  q?: string;
  /** 启用状态 */
  enable?: boolean;
}

/** 成员列表结果 */
export interface TenantMemberPage {
  list: TenantMember[];
  pager: TenantMemberPager;
}

/** 后端响应信封只取 data */
function dataOf<T>(res: { data?: unknown }): T {
  const body = res?.data as { data?: T } | T | undefined;
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>))
    return (body as { data?: T }).data as T;
  return body as T;
}

/**
 * 从列表响应中取出分页信息
 *
 * 实测响应：`{ code: 0, data: [...], page: { pageIndex, pageSize, totalCount, longTotalCount } }`。
 * 分页在 **`page`** 字段（不是 `pager`）；两者都读，避免老版本后端只有其一。
 *
 * @param res axios 原始响应
 * @param listLen 本次取回的行数
 * @param query 查询条件
 * @returns 分页信息（totalCount 缺失时退回行数，并标记为「估算」）
 */
export function pagerOf(res: { data?: unknown }, listLen: number, query: TenantMemberQuery): TenantMemberPager {
  const body = res?.data as { page?: TenantMemberPager; pager?: TenantMemberPager } | undefined;
  const raw = body?.page ?? body?.pager;
  if (!raw) {
    return {
      pageIndex: query.pageIndex ?? 1,
      pageSize: query.pageSize ?? listLen,
      totalCount: listLen,
      longTotalCount: listLen,
    };
  }
  const longTotal = raw.longTotalCount !== undefined ? Number(raw.longTotalCount) : undefined;
  const total = Number.isFinite(longTotal as number) && longTotal !== undefined ? longTotal : Number(raw.totalCount ?? listLen);
  return { ...raw, totalCount: Number.isFinite(total) ? total : listLen, longTotalCount: raw.longTotalCount };
}

/**
 * 查询租户成员
 *
 * @param query 查询条件（tenantId 必填）
 * @returns 成员列表与分页信息
 */
export async function fetchTenantMembers(query: TenantMemberQuery): Promise<TenantMemberPage> {
  const params: Record<string, unknown> = {
    tenantId: query.tenantId,
    pageIndex: query.pageIndex ?? 1,
    pageSize: query.pageSize ?? 20,
  };
  if (query.q) params.q = query.q;
  if (query.enable !== undefined) params.enable = query.enable;

  const res = await api.client.get('/Admin/TenantUser', { params });
  const list = dataOf<TenantMember[]>(res);
  return { list: Array.isArray(list) ? list : [], pager: pagerOf(res, Array.isArray(list) ? list.length : 0, query) };
}

/**
 * 新增成员
 *
 * @param tenantId 租户编号
 * @param model 成员模型（UserId / RoleIds / RoleId / Enable 等）
 */
export async function createTenantMember(tenantId: number, model: Record<string, unknown>): Promise<void> {
  await api.client.post('/Admin/TenantUser', { ...model, tenantId }, { params: { tenantId } });
}

/**
 * 更新成员
 *
 * @param tenantId 租户编号
 * @param id 成员主键
 * @param model 变更字段
 */
export async function updateTenantMember(tenantId: number, id: number, model: Record<string, unknown>): Promise<void> {
  await api.client.put(`/Admin/TenantUser/${id}`, { ...model, id, tenantId }, { params: { tenantId } });
}

/**
 * 移除成员
 *
 * @param tenantId 租户编号
 * @param id 成员主键
 */
export async function deleteTenantMember(tenantId: number, id: number): Promise<void> {
  await api.client.delete(`/Admin/TenantUser/${id}`, { params: { tenantId } });
}

/**
 * 批量启用 / 停用成员
 *
 * @param tenantId 租户编号
 * @param ids 成员主键
 * @param enable true=启用，false=停用
 */
export async function setTenantMembersEnabled(tenantId: number, ids: number[], enable: boolean): Promise<void> {
  await api.client.post(`/Admin/TenantUser/${enable ? 'enableSelect' : 'disableSelect'}`, null, {
    params: { tenantId, keys: ids.join(','), reason: '' },
  });
}
