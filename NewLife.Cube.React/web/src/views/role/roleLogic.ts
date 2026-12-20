/**
 * 角色权限工作区纯逻辑（不依赖 React / DOM / 网络）。
 *
 * 权限树、权限位名称、角色已授权位都来自后端 `/Admin/Role/PermissionTree` 与角色列表行；
 * 这里只派生矩阵、草稿位图、计数、脏状态、角色摘要与数据范围展示数据。
 *
 * 权限串序列化与快捷授权的合并口径统一复用 `@/views/list/utils/permission`，
 * 不在这里另起一套受限合并规则。
 */
import { getValueByKey } from '@/utils/url';
import type { FieldMeta } from '@/types/field';
import {
  collectSubtreeIds,
  flattenPermissionTree,
  serializePermissions,
  type PermissionNode,
} from '@/views/list/utils/permission';

/** 数据范围后端枚举：0 全部 ~ 4 自定义（与 Role.DataScopes 一致） */
export const DATA_SCOPE_VALUES = [0, 1, 2, 3, 4] as const;

/** 矩阵列（所有菜单权限位的并集，按数值升序） */
export interface RolePermissionColumn {
  value: number;
  name: string;
}

/** 矩阵行（树先序铺平，保留层级、父级和实际拥有的权限位） */
export interface RolePermissionRow {
  id: number;
  name: string;
  displayName: string;
  depth: number;
  parentId: number | null;
  isBranch: boolean;
  /** 当前菜单实际提供的权限位：数值 → 后端本地化名称 */
  flagNames: Record<number, string>;
  /** 本节点及其全部后代的菜单编号（父级整组授权用） */
  subtreeIds: number[];
}

export interface RolePermissionMatrix {
  columns: RolePermissionColumn[];
  rows: RolePermissionRow[];
  /** 可勾选的权限位总数（所有行实际提供的权限位数量之和） */
  totalFlags: number;
}

/** 已授权位图：菜单编号 → 权限位掩码（与 PermissionDialog 的 grantedMap 同口径） */
export type RoleGrantedMap = Record<number, number>;

/**
 * 权限树 → 权限矩阵。
 *
 * 列 = 所有节点 `flags` 的并集并按数值升序；行 = 先序铺平（含父级和空 flags 节点）。
 * 对缺字段、非数组、重复/非法 id 做容错，不伪造任何权限位。
 *
 * @param tree 后端 PermissionTree 返回的树
 * @returns 权限矩阵
 */
export function buildPermissionMatrix(tree: PermissionNode[]): RolePermissionMatrix {
  const columns = new Map<number, RolePermissionColumn>();
  const rows: RolePermissionRow[] = [];
  const seen = new Set<number>();

  const visit = (nodes: PermissionNode[] | undefined, depth: number, parentId: number | null): void => {
    if (!Array.isArray(nodes)) return;
    for (const node of nodes) {
      if (!node) continue;
      const id = Number(node.id);
      if (!Number.isFinite(id) || seen.has(id)) continue;
      seen.add(id);
      const flags = Array.isArray(node.flags) ? node.flags : [];
      const flagNames: Record<number, string> = {};
      for (const flag of flags) {
        if (!flag) continue;
        const value = Number(flag.value);
        if (!Number.isFinite(value)) continue;
        const name = flag.name || String(value);
        flagNames[value] = name;
        if (!columns.has(value)) columns.set(value, { value, name });
      }
      const children = Array.isArray(node.children) ? node.children : [];
      rows.push({
        id,
        name: String(node.name ?? node.displayName ?? id),
        displayName: String(node.displayName || node.name || id),
        depth,
        parentId,
        isBranch: children.length > 0,
        flagNames,
        subtreeIds: [],
      });
      visit(children, depth + 1, id);
    }
  };

  visit(tree, 0, null);

  // 先序结果已保证父级在子级之前：用 parentId 建子索引，再自底向上收集后代编号
  const childrenById = new Map<number, number[]>();
  for (const row of rows) {
    if (row.parentId === null) continue;
    const list = childrenById.get(row.parentId) ?? [];
    list.push(row.id);
    childrenById.set(row.parentId, list);
  }
  const collect = (id: number, out: number[], visited: Set<number>): void => {
    if (visited.has(id)) return;
    visited.add(id);
    out.push(id);
    for (const child of childrenById.get(id) ?? []) collect(child, out, visited);
  };
  for (const row of rows) {
    const out: number[] = [];
    collect(row.id, out, new Set<number>());
    row.subtreeIds = out;
  }

  return {
    columns: [...columns.values()].sort((a, b) => a.value - b.value),
    rows,
    totalFlags: rows.reduce((sum, row) => sum + Object.keys(row.flagNames).length, 0),
  };
}

/**
 * 折叠父级后仍可见的矩阵行：父级被折叠时其全部后代隐藏。
 *
 * @param rows 先序矩阵行
 * @param collapsedIds 被折叠的分支编号集合
 * @returns 可见行
 */
export function visiblePermissionRows(
  rows: RolePermissionRow[],
  collapsedIds: ReadonlySet<number>,
): RolePermissionRow[] {
  const hidden = new Set<number>();
  const out: RolePermissionRow[] = [];
  for (const row of rows) {
    if (row.parentId !== null && (collapsedIds.has(row.parentId) || hidden.has(row.parentId))) {
      hidden.add(row.id);
      continue;
    }
    out.push(row);
  }
  return out;
}

/**
 * 所有有子菜单的分支行编号（全部收起用）。
 *
 * @param rows 先序矩阵行
 * @returns 分支编号列表
 */
export function branchRowIds(rows: RolePermissionRow[]): number[] {
  return rows.filter((row) => row.isBranch).map((row) => row.id);
}

/**
 * 从权限树初始化已授权位图（只保存非零项，保持 PermissionDialog 的字典形状）。
 * 受限模式下必须保留完整 granted：flags 之外的位是系统管理员授予的，不能被前端裁掉。
 *
 * @param tree 后端权限树
 * @returns 菜单编号 → 已授权位掩码
 */
export function buildInitialGranted(tree: PermissionNode[]): RoleGrantedMap {
  const map: RoleGrantedMap = {};
  for (const node of flattenPermissionTree(tree)) {
    const granted = Number(node.granted);
    if (Number.isFinite(granted) && granted) map[Number(node.id)] = granted;
  }
  return map;
}

/**
 * 深拷贝授权位图，避免草稿与初始快照互相污染。
 *
 * @param map 已授权位图
 * @returns 新字典
 */
export function cloneGrantedMap(map: RoleGrantedMap): RoleGrantedMap {
  return { ...map };
}

/**
 * 统计草稿里实际置位的权限位数量（只统计矩阵中存在的权限位）。
 *
 * @param tree 权限树
 * @param map 已授权位图
 * @returns 已选权限位数量
 */
export function countGrantedFlags(tree: PermissionNode[], map: RoleGrantedMap): number {
  let count = 0;
  for (const node of flattenPermissionTree(tree)) {
    const mask = map[Number(node.id)] ?? 0;
    for (const flag of node.flags ?? []) {
      const value = Number(flag?.value);
      if (!Number.isFinite(value)) continue;
      if ((mask & value) !== 0) count += 1;
    }
  }
  return count;
}

/**
 * 切换单个权限位，返回新的位图（不修改入参；清零时删除条目）。
 *
 * @param map 当前位图
 * @param rowId 菜单编号
 * @param flagValue 权限位数值
 * @param on 是否勾选
 * @returns 新位图
 */
export function setPermissionFlag(
  map: RoleGrantedMap,
  rowId: number,
  flagValue: number,
  on: boolean,
): RoleGrantedMap {
  const current = map[rowId] ?? 0;
  const nextMask = on ? current | flagValue : current & ~flagValue;
  const next: RoleGrantedMap = { ...map };
  if (nextMask) next[rowId] = nextMask;
  else delete next[rowId];
  return next;
}

/**
 * 草稿是否与初始快照不同：用保存串（按 id 升序、All 转 -1）做归一比较。
 *
 * @param draft 当前草稿
 * @param initial 初始快照
 * @returns 是否存在未保存修改
 */
export function isPermissionDirty(draft: RoleGrantedMap, initial: RoleGrantedMap): boolean {
  return serializePermissions(draft) !== serializePermissions(initial);
}

/** 角色列表行摘要：只取后端真实存在的字段，缺字段不造值 */
export interface RoleSummary {
  id: number;
  name: string;
  remark: string;
  isSystem: boolean;
  enabled: boolean;
  type: number | null;
  dataScope: number | null;
  permissionCount: number | null;
}

function toBoolean(value: unknown, fallback: boolean): boolean {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value === 'string') return !['false', '0', 'no'].includes(value.trim().toLowerCase());
  return Boolean(value);
}

function toOptionalNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * 统计权限串 `1#3,2#8` 中所有置位的数量（二进制 1 的个数之和）。
 * 后端把 All 落库成 Int32 -1，按无符号 32 位计数，避免整角色授权显示为 0。
 *
 * @param value 角色行的 Permission 字段
 * @returns 置位数量；非字符串返回 null
 */
export function countPermissionFlags(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  let count = 0;
  for (const part of value.split(',')) {
    const bits = Number(part.split('#')[1] ?? 0);
    if (!Number.isFinite(bits) || bits === 0) continue;
    let rest = bits >>> 0;
    while (rest > 0) {
      count += rest & 1;
      rest >>>= 1;
    }
  }
  return count;
}

/**
 * 读取角色行编号（大小写不敏感）。
 *
 * @param row 列表行
 * @returns 角色编号；缺失/非法返回 0
 */
export function roleIdOf(row: Record<string, unknown> | null | undefined): number {
  if (!row) return 0;
  const value = Number(getValueByKey(row, 'Id') ?? 0);
  return Number.isFinite(value) ? value : 0;
}

/**
 * 把列表行归一成角色摘要（缺字段不造值：permissionCount 可空、dataScope 可空）。
 *
 * @param row 列表行
 * @returns 角色摘要
 */
export function toRoleSummary(row: Record<string, unknown> | null | undefined): RoleSummary {
  if (!row) {
    return {
      id: 0,
      name: '',
      remark: '',
      isSystem: false,
      enabled: true,
      type: null,
      dataScope: null,
      permissionCount: null,
    };
  }
  return {
    id: roleIdOf(row),
    name: String(getValueByKey(row, 'Name') ?? ''),
    remark: String(getValueByKey(row, 'Remark') ?? ''),
    isSystem: toBoolean(getValueByKey(row, 'IsSystem'), false),
    enabled: toBoolean(getValueByKey(row, 'Enable') ?? getValueByKey(row, 'Enabled'), true),
    type: toOptionalNumber(getValueByKey(row, 'Type')),
    dataScope: parseDataScope(getValueByKey(row, 'DataScope')),
    permissionCount: countPermissionFlags(getValueByKey(row, 'Permission')),
  };
}

/**
 * 解析后端 DataScope 数值（0..4）；数字串同样识别，其它返回 null（不造默认值）。
 *
 * @param value 原始值
 * @returns 数据范围枚举值或 null
 */
export function parseDataScope(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 4) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const n = Number(value.trim());
    return n >= 0 && n <= 4 ? n : null;
  }
  return null;
}

/**
 * 从搜索字段元数据读取 DataScope 的本地化选项（后端 dataSource 驱动）。
 *
 * @param searchFields 搜索字段元数据
 * @returns 远程下发的数据范围选项（按值升序）
 */
export function extractDataScopeOptions(
  searchFields: Array<Pick<FieldMeta, 'name' | 'dataSource'>> | undefined,
): Array<{ value: number; label: string }> {
  const field = (searchFields ?? []).find((item) => String(item.name ?? '').toLowerCase() === 'datascope');
  const source = field?.dataSource as unknown;
  if (!source || typeof source !== 'object' || Array.isArray(source)) return [];
  const options: Array<{ value: number; label: string }> = [];
  for (const [key, label] of Object.entries(source as Record<string, unknown>)) {
    const value = Number(key);
    if (!Number.isInteger(value) || value < 0 || value > 4) continue;
    options.push({ value, label: String(label ?? value) });
  }
  return options.sort((a, b) => a.value - b.value);
}

/**
 * 合并后端下发标签与本地兜底文案，始终按 0..4 顺序输出五档；
 * 后端缺某档时该档回退本地词条，不使用空字符串或臆造其他值。
 *
 * @param remote 远程选项
 * @param fallback 按枚举值取本地兜底文案
 * @returns 五档数据范围选项
 */
export function mergeDataScopeOptions(
  remote: Array<{ value: number; label: string }>,
  fallback: (value: number) => string,
): Array<{ value: number; label: string }> {
  const byValue = new Map(remote.map((item) => [item.value, item.label]));
  return DATA_SCOPE_VALUES.map((value) => ({ value, label: byValue.get(value) || fallback(value) }));
}

/**
 * 把行里的 DataScope（数字、数字串或本地化文案）解析成选项值；无法识别返回 null。
 *
 * @param value 原始值
 * @param options 当前五档选项
 * @returns 枚举值或 null
 */
export function resolveDataScopeValue(
  value: unknown,
  options: Array<{ value: number; label: string }>,
): number | null {
  const numeric = parseDataScope(value);
  if (numeric !== null) return numeric;
  if (typeof value === 'string') {
    const hit = options.find((item) => item.label === value.trim());
    if (hit) return hit.value;
  }
  return null;
}

/** 仅为兼容测试/调用方保留：收集某节点子树的同一口径（转发到共享 permission.ts） */
export { collectSubtreeIds };
