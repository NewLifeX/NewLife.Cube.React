/**
 * 菜单导航辅助（B-02）
 *
 * - 当前路径 → 高亮菜单与展开的父级链（精确匹配优先，其次最长前缀，兼容详情/表单子路径）
 * - 扁平菜单 → antd Menu items（过滤不可见与后端区域根菜单）
 */
import type { FlatMenuItem } from '@/stores/menu';
import type { MenuItemType } from '@/utils/menuItems';
import { resolveIcon } from '@/utils/icon';
import { isAreaRootUrl } from '@/utils/menuItems';

/** 当前路径命中的菜单与父级链 */
export interface MenuSelection {
  /** 高亮菜单（url） */
  selected: string[];
  /** 默认展开的父级 url 列表 */
  openKeys: string[];
}

/**
 * 计算当前路径的菜单高亮与展开链
 *
 * @param menus 扁平菜单（含隐藏项）
 * @param pathname 当前路由路径
 * @returns 高亮项与父级展开项
 */
export function resolveMenuSelection(menus: FlatMenuItem[], pathname: string): MenuSelection {
  const path = (pathname || '').toLowerCase();
  const candidates = menus.filter((m) => m.path && !isAreaRootUrl(m.path));

  // 精确匹配优先（忽略大小写）
  let hit = candidates.find((m) => path === m.path.toLowerCase());
  if (!hit) {
    // 最长前缀：/Admin/User/Detail/1 → /Admin/User
    let best = 0;
    for (const m of candidates) {
      const p = m.path.toLowerCase();
      if (path === p || path.startsWith(p.endsWith('/') ? p : `${p}/`)) {
        if (p.length > best) {
          best = p.length;
          hit = m;
        }
      }
    }
  }
  if (!hit) return { selected: [], openKeys: [] };

  const openKeys: string[] = [];
  let node: FlatMenuItem | undefined = hit;
  let guard = 0;
  while (node?.parentId != null && guard++ < 20) {
    const parent = menus.find((m) => String(m.id) === String(node!.parentId));
    if (!parent) break;
    // 无 url 的分组菜单渲染 key 为 menu-<id>，与 buildMenuItemsFromFlat 保持一致
    openKeys.unshift(parent.path || `menu-${parent.id}`);
    node = parent;
  }
  return { selected: hit.path ? [hit.path] : [], openKeys };
}

/**
 * 扁平菜单 → antd Menu items（可见项、跳过后端区域根菜单）
 *
 * @param menus 扁平菜单
 * @returns antd Menu items
 */
export function buildMenuItemsFromFlat(menus: FlatMenuItem[]): MenuItemType[] {
  const result: MenuItemType[] = [];
  for (const menu of menus) {
    if (menu.visible === false) continue;
    if (isAreaRootUrl(menu.path)) continue;
    const children = menu.children?.length ? buildMenuItemsFromFlat(menu.children) : undefined;
    result.push({
      key: menu.path || `menu-${menu.id}`,
      icon: resolveIcon(menu.icon, menu.name),
      label: menu.title || menu.name,
      children,
    });
  }
  return result;
}

/**
 * 完整扁平菜单（含各级子项）→ antd Menu items
 *
 * 只渲染根级菜单，子项通过 `children` 逐层展开，避免子菜单在根级重复出现。
 *
 * @param menus 扁平菜单（flattenMenu 产出的全量列表）
 * @returns antd Menu items
 */
export function buildMenuTreeFromFlat(menus: FlatMenuItem[]): MenuItemType[] {
  return buildMenuItemsFromFlat(menus.filter((m) => m.parentId == null));
}

/**
 * 取一级菜单中命中当前路径的根菜单（mix 布局：顶部一级 + 左侧二级）
 *
 * @param menus 扁平菜单
 * @param pathname 当前路径
 * @returns 根菜单；未命中返回 undefined
 */
export function findRootMenu(menus: FlatMenuItem[], pathname: string): FlatMenuItem | undefined {
  const path = (pathname || '').toLowerCase();
  const top = menus.filter((m) => m.parentId == null && m.visible !== false && !isAreaRootUrl(m.path));
  for (const root of top) {
    if (root.path && path.startsWith(root.path.toLowerCase())) return root;
    if (root.children?.some((c) => c.path && path.startsWith(c.path.toLowerCase()))) return root;
  }
  return top[0];
}
