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
   * 当前登录用户在该菜单拥有的权限位。
   *
   * ⚠️ 仅用于兼容「将来后端真的下发 owned」的场景；生产环境后端**不下发**该字段，
   * 受限模式的可授予集合一律以 `flags` 为准（见 `editableFlags`）。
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
 * 把后端可能下发的布尔值归一并容错
 *
 * 真实响应里 `restricted` 是 JSON 布尔；但老版本/代理层可能给字符串或数字，
 * 这里统一认 `true / 'true' / 1 / '1'`。
 *
 * @param value 原始值
 * @returns 是否为受限模式
 */
export function isRestrictedFlag(value: unknown): boolean {
  return value === true || value === 'true' || value === 1 || value === '1';
}

/**
 * 受限模式下可改动的权限位（租户管理员只能动自己拥有的权限位）
 *
 * ⚠️ 后端 `/Admin/Role/PermissionTree` 从不下发 `owned`（实测节点只有
 * `id/name/displayName/flags/granted/children`）。受限模式能改动哪些位，
 * 完全由后端预过滤后的 `flags` 决定（RoleController 在 restricted 时只返回当前用户拥有的位）。
 * 因此这里**只信 flags**，绝不能用不存在的 owned 求交，否则集合会变成空集。
 *
 * @param node 菜单节点
 * @param restrict 是否受限模式（两种模式可改动集合一致，保留参数供调用方语义清晰）
 * @returns 可切换的权限位值列表
 */
export function editableFlags(node: PermissionNode, _restrict = false): number[] {
  return (node.flags ?? []).map((flag) => flag.value);
}

/**
 * 计算受限模式下「快捷授予」对单个菜单的结果（以现有已授权为基线合并）
 *
 * - all：把该菜单 flags 内的位全部或进当前 mask（**不会**清掉 mask 里其它位）；
 * - readonly：flags 含查看位时只保留查看位（授权=查看）；不含查看位时不改动；
 * - none：从当前 mask 中剔除 flags 内的位，flags 之外的位保持原值。
 *
 * @param node 菜单节点（受限模式后端已预过滤 flags）
 * @param current 该菜单当前已授权位
 * @param mode 快捷模式
 * @returns 新的授权位
 */
export function applyRestrictedGrant(node: PermissionNode, current: number, mode: QuickMode): number {
  const editable = editableFlags(node, true);
  if (mode === 'none') {
    return editable.reduce((mask, value) => mask & ~value, current ?? 0);
  }
  if (mode === 'all') {
    return editable.reduce((mask, value) => mask | value, current ?? 0);
  }
  // 只读：只有该菜单真的提供「查看」位时才降级为查看，否则不动（避免把有权限的菜单清空）
  if (!editable.includes(PERMISSION_READ)) return current ?? 0;
  const others = editable.filter((value) => value !== PERMISSION_READ).reduce((mask, value) => mask & ~value, current ?? 0);
  return others | PERMISSION_READ;
}

/**
 * 计算快捷授权在目标菜单（含所有子孙）上的授予结果
 *
 * - 非受限：all=0xFFFFFFFF、readonly=1、none=不写入（保存时视为无权限，从字典删除）；
 * - 受限（SPA-49r）：以现有 `current` 为基线，只用该菜单 flags 内的位合并/剔除，
 *   flags 之外的位保持原值——系统管理员授予的越权位不会被连带清掉。
 *
 * @param nodes 权限树（顶层数组）
 * @param id 目标菜单编号
 * @param mode 模式：readonly=仅查看(1)、all=全部权限位(0xFFFFFFFF)、none=无权限
 * @param restrict 是否受限模式（租户管理员）
 * @param current 菜单编号 → 当前已授权位（受限模式合并基线；缺省按 0）
 * @returns 菜单 id → 权限位 映射；非受限的 none 返回空对象（清除即删除）
 */
export function buildQuickGranted(
  nodes: PermissionNode[],
  id: number,
  mode: QuickMode,
  restrict = false,
  current: Record<number, number> = {},
): Record<number, number> {
  const ids = collectSubtreeIds(nodes, id);
  const out: Record<number, number> = {};
  const byId = new Map(flattenPermissionTree(nodes).map((node) => [node.id, node]));
  for (const menuId of ids) {
    const node = byId.get(menuId);
    if (restrict) {
      const next = applyRestrictedGrant(node ?? { id: menuId, name: '', displayName: '', flags: [] }, current[menuId] ?? 0, mode);
      // none 模式下若剔除后仍有位，需要显式写回；否则交给调用方删除该菜单条目
      if (next || mode !== 'none') out[menuId] = next;
      continue;
    }
    if (mode === 'readonly') out[menuId] = PERMISSION_READ;
    else if (mode === 'all') out[menuId] = PERMISSION_ALL;
    // none：不写入，保存时视为无权限（从字典删除）
  }
  return out;
}

/**
 * 把一次快捷操作应用到指定菜单及其所有子孙菜单（弹窗与角色工作区共用）。
 *
 * - 非受限：all=0xFFFFFFFF、readonly=1、none=从字典删除；
 * - 受限：只改动后端预过滤 `flags` 内的权限位，`flags` 之外的已授权位原样保留。
 *   与 `applyRestrictedGrant` 同口径，结果清零时才删除条目。
 *
 * @param nodes 权限树（顶层数组）
 * @param grantedMap 当前菜单编号 → 已授权位
 * @param id 目标菜单编号
 * @param mode 快捷模式
 * @param restrict 是否受限模式（租户管理员）
 * @returns 新的授权位字典（不修改入参）
 */
export function applyQuickGrantToBranch(
  nodes: PermissionNode[],
  grantedMap: Record<number, number>,
  id: number,
  mode: QuickMode,
  restrict = false,
): Record<number, number> {
  const next: Record<number, number> = { ...grantedMap };
  const ids = collectSubtreeIds(nodes, id);
  if (!ids.length) return next;
  const byId = new Map(flattenPermissionTree(nodes).map((node) => [node.id, node]));
  for (const menuId of ids) {
    if (restrict) {
      const node = byId.get(menuId) ?? { id: menuId, name: '', displayName: '', flags: [] };
      const merged = applyRestrictedGrant(node, grantedMap[menuId] ?? 0, mode);
      if (merged) next[menuId] = merged;
      else delete next[menuId];
      continue;
    }
    if (mode === 'readonly') next[menuId] = PERMISSION_READ;
    else if (mode === 'all') next[menuId] = PERMISSION_ALL;
    else delete next[menuId];
  }
  return next;
}

/**
 * 把一次快捷操作应用到整棵权限树（弹窗与角色工作区共用）。
 *
 * @param nodes 权限树（顶层数组）
 * @param grantedMap 当前菜单编号 → 已授权位
 * @param mode 快捷模式
 * @param restrict 是否受限模式（租户管理员）
 * @returns 新的授权位字典（不修改入参）
 */
export function applyQuickGrantToAll(
  nodes: PermissionNode[],
  grantedMap: Record<number, number>,
  mode: QuickMode,
  restrict = false,
): Record<number, number> {
  const next: Record<number, number> = { ...grantedMap };
  for (const node of flattenPermissionTree(nodes)) {
    if (restrict) {
      const merged = applyRestrictedGrant(node, grantedMap[node.id] ?? 0, mode);
      if (merged) next[node.id] = merged;
      else delete next[node.id];
      continue;
    }
    if (mode === 'all') next[node.id] = PERMISSION_ALL;
    else if (mode === 'readonly') next[node.id] = PERMISSION_READ;
    else delete next[node.id];
  }
  return next;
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
