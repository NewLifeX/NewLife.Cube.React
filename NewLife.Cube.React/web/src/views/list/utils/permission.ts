/**
 * 角色权限弹窗纯逻辑（可独立单测）
 *
 * 与后端 Role.Permission 字符串格式（"id#flag,id#flag"）保持一致；
 * 级联快捷：点击一级菜单的 只读/全部/无权限 应用到当前菜单及所有子孙菜单。
 * 受限模式（租户管理员）下只授予自己拥有的权限位。
 */

/** 权限树节点（与后端 /Admin/Role/PermissionTree 返回结构对应） */
export interface PermissionNode {
  id: number;
  name: string;
  displayName: string;
  /** 该菜单可用权限位（PermissionFlags：1 查看/2 添加/4 修改/8 删除，>8 为自定义权限项） */
  flags?: Array<{ value: number; name: string }>;
  /** 当前角色已授权位 */
  granted?: number;
  /**
   * 当前登录用户在该菜单拥有的权限位（受限模式用）。
   *
   * 后端 `/Admin/Role/PermissionTree` 的受限模式已按此过滤 `flags`，
   * 若响应额外下发 `owned` 则直接采用，用于前端二次收口。
   */
  owned?: number;
  children?: PermissionNode[];
}

/** 全部权限位（PermissionFlags.All = 0xFFFFFFFF）。后端枚举为 UInt32，落库/解析用 Int32 负数表示 */
export const PERMISSION_ALL = 0xffffffff;

/** 快捷授权模式 */
export type QuickMode = 'readonly' | 'all' | 'none';

/**
 * 收集指定菜单及其所有子孙菜单的 id 列表（含自身）
 * @param nodes 权限树（顶层数组）
 * @param id 目标菜单编号
 * @returns id 列表；菜单不存在时返回空数组
 */
export function collectSubtreeIds(nodes: PermissionNode[], id: number): number[] {
  const find = (list: PermissionNode[]): PermissionNode | null => {
    for (const n of list) {
      if (n.id === id) return n;
      if (n.children?.length) {
        const hit = find(n.children);
        if (hit) return hit;
      }
    }
    return null;
  };
  const node = find(nodes);
  if (!node) return [];

  const ids: number[] = [];
  const walk = (n: PermissionNode) => {
    ids.push(n.id);
    n.children?.forEach(walk);
  };
  walk(node);
  return ids;
}

/** 查看权限位（只读模式只授予它） */
export const PERMISSION_READ = 1;

/**
 * 收集权限树中所有菜单节点（含子孙），深度优先
 *
 * @param nodes 权限树（顶层数组）
 * @returns 平铺节点列表
 */
export function flattenPermissionTree(nodes: PermissionNode[]): PermissionNode[] {
  const out: PermissionNode[] = [];
  const walk = (list: PermissionNode[]) => {
    for (const node of list) {
      out.push(node);
      if (node.children?.length) walk(node.children);
    }
  };
  walk(nodes);
  return out;
}

/**
 * 受限模式下可改动的权限位（租户管理员只能动自己拥有的权限位）
 *
 * 后端 PermissionTree 已按 restricted 过滤 flags，只返回当前用户拥有的权限位；
 * 这里再按「视图持有位」求交集，避免后端未过滤时前端误开放越权位。
 *
 * @param node 菜单节点
 * @param restrict 是否受限模式
 * @returns 可切换的权限位值列表
 */
export function editableFlags(node: PermissionNode, restrict: boolean): number[] {
  const all = (node.flags ?? []).map((flag) => flag.value);
  if (!restrict) return all;
  const owned = node.owned ?? 0;
  return all.filter((value) => (owned & value) === value);
}

/**
 * 计算快捷授权在目标菜单（含所有子孙）上的授予结果
 *
 * 受限模式（SPA-49r）下只授予自己拥有的权限位：
 * - all = 该菜单视图持有位；readonly = 持有查看位时的「查看」，否则不动；
 * - none 仍表示不写入（保存时视为无权限），held 中不属于自己的位本就不在字典里。
 *
 * @param nodes 权限树（顶层数组）
 * @param id 目标菜单编号
 * @param mode 模式：readonly=仅查看(1)、all=全部权限位(0xFFFFFFFF)、none=无权限（不写入）
 * @param restrict 是否受限模式（租户管理员）
 * @returns 菜单 id → 权限位 映射；无权限模式返回空对象（清除即删除）
 */
export function buildQuickGranted(
  nodes: PermissionNode[],
  id: number,
  mode: QuickMode,
  restrict = false,
): Record<number, number> {
  const ids = collectSubtreeIds(nodes, id);
  const out: Record<number, number> = {};
  const byId = new Map(flattenPermissionTree(nodes).map((node) => [node.id, node]));
  for (const menuId of ids) {
    const node = byId.get(menuId);
    const owned = restrict ? (node?.owned ?? 0) : PERMISSION_ALL;
    if (mode === 'readonly') {
      if (owned & PERMISSION_READ) out[menuId] = PERMISSION_READ;
    } else if (mode === 'all') {
      if (owned) out[menuId] = owned;
    }
    // none：不写入，保存时视为无权限（从字典删除）
  }
  return out;
}

/**
 * 序列化权限字典为 "id#flag,id#flag"（按 id 升序，过滤 0）
 *
 * ⚠️ PermissionFlags 为 UInt32，后端 Role.SavePermission 用 (Int32) 序列化、RolePermissionHelper.Apply 用
 * Int32.TryParse 解析：All(0xFFFFFFFF) 必须转 Int32 -1（`flag | 0`），否则发送 "4294967295" 溢出解析失败被跳过。
 */
export function serializePermissions(grantedMap: Record<number, number>): string {
  return Object.entries(grantedMap)
    .filter(([, f]) => f)
    .map(([id, f]) => `${id}#${f | 0}`)
    .sort((a, b) => parseInt(a, 10) - parseInt(b, 10))
    .join(',');
}
