/**
 * 角色权限接口（沿用既有 /Admin/Role/PermissionTree 与 /Admin/Role/SavePermission，不新增契约）。
 */
import { api } from '@/api';
import type { PermissionNode } from '@/views/list/utils/permission';

export interface RolePermissionTreeResult {
  tree: PermissionNode[];
  /** 后端 restricted：真实响应是布尔，兼容字符串/数字由 isRestrictedFlag 统一识别 */
  restricted: unknown;
}

/**
 * 读取指定角色的权限树。
 * api.client 是原始 axios（不解包业务信封），响应形状为 `{ code, data: { role, restricted, tree } }`。
 *
 * @param roleId 角色编号
 * @returns 权限树与受限标记
 */
export async function fetchRolePermissionTree(roleId: number): Promise<RolePermissionTreeResult> {
  const res = await api.client.get('/Admin/Role/PermissionTree', { params: { roleId } });
  const body = res.data as { data?: { tree?: PermissionNode[]; restricted?: unknown } } | undefined;
  const tree = body?.data?.tree;
  return {
    tree: Array.isArray(tree) ? tree : [],
    restricted: body?.data?.restricted,
  };
}

/**
 * 保存角色权限串（`角色ID#权限位,角色ID#权限位`，All 已由 serializePermissions 转 Int32 -1）。
 *
 * @param roleId 角色编号
 * @param permission 权限串
 */
export async function saveRolePermission(roleId: number, permission: string): Promise<void> {
  await api.client.post('/Admin/Role/SavePermission', { roleId, permission });
}
