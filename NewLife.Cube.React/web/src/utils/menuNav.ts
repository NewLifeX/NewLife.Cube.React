/**
 * 菜单导航辅助
 *
 * - 当前路径高亮/展开链兼容 `~/`、`/~/` 历史前缀（两边统一归一后比较路径部分）
 * - 扁平菜单 → antd Menu items（过滤不可见项与裸区域根）
 * - 统一菜单打开方式：newWindow > 站外整页跳转 > SPA 路由
 */
import type { FlatMenuItem } from '@/stores/menu';
import type { MenuItemType } from '@/utils/menuItems';
import { resolveIcon } from '@/utils/icon';
import { getMenuRenderKey, isAreaRootUrl, isExternalMenuUrl } from '@/utils/menuItems';
import { normalizeMenuUrl, type RouteNamingStyle } from '@/utils/url';

/** 当前路径命中的菜单与父级链 */
export interface MenuSelection {
  /** 高亮菜单（渲染 key/url） */
  selected: string[];
  /** 默认展开的父级 url 列表 */
  openKeys: string[];
}

/** 路径去掉查询串与 hash 并转小写，供菜单高亮比较。 */
function comparablePath(url: string): string {
  return url.split(/[?#]/)[0].toLowerCase();
}

/**
 * 计算当前路径的菜单高亮与展开链
 *
 * @param menus 扁平菜单（含隐藏项）
 * @param pathname 当前路由路径
 * @returns 高亮项与父级展开项
 */
export function resolveMenuSelection(menus: FlatMenuItem[], pathname: string): MenuSelection {
  const path = comparablePath(pathname || '');

  // 精确匹配优先（忽略大小写）；菜单 URL 先归一，兼容 ~/ 与 /~/ 历史写法。
  let hit: FlatMenuItem | undefined;
  for (const menu of menus) {
    if (!menu.path || isAreaRootUrl(menu.path)) continue;
    if (comparablePath(getMenuRenderKey(menu)) === path) {
      hit = menu;
      break;
    }
  }
  if (!hit) {
    // 最长前缀：/Admin/User/Detail/1 → /Admin/User
    let best = 0;
    for (const menu of menus) {
      if (!menu.path || isAreaRootUrl(menu.path)) continue;
      const p = comparablePath(getMenuRenderKey(menu));
      if (path === p || path.startsWith(p.endsWith('/') ? p : `${p}/`)) {
        if (p.length > best) {
          best = p.length;
          hit = menu;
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
    openKeys.unshift(getMenuRenderKey(parent));
    node = parent;
  }
  return { selected: hit.path ? [getMenuRenderKey(hit)] : [], openKeys };
}

/**
 * 扁平菜单 → antd Menu items（可见项、跳过后端裸区域根）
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
      key: getMenuRenderKey(menu),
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
 * 取一级菜单中命中当前路径的根菜单（保留给菜单树辅助调用）
 *
 * @param menus 扁平菜单
 * @param pathname 当前路径
 * @returns 根菜单；未命中返回 undefined
 */
export function findRootMenu(menus: FlatMenuItem[], pathname: string): FlatMenuItem | undefined {
  const path = comparablePath(pathname || '');
  const top = menus.filter((m) => m.parentId == null && m.visible !== false && !isAreaRootUrl(m.path));
  for (const root of top) {
    if (root.path && path.startsWith(comparablePath(getMenuRenderKey(root)))) return root;
    if (
      root.children?.some(
        (child) => child.path && path.startsWith(comparablePath(getMenuRenderKey(child))),
      )
    ) {
      return root;
    }
  }
  return undefined;
}

/** 菜单目标打开方式 */
export type MenuTargetKind = 'none' | 'newWindow' | 'external' | 'route';

/** 解析后的菜单目标 */
export interface MenuTarget {
  kind: MenuTargetKind;
  url: string;
}

/**
 * 解析菜单点击/搜索选中的打开方式与最终地址。
 *
 * 优先级：newWindow > 站外地址 > 站内 SPA 路由。
 * 站内 `~/`、`/~/` 前缀归一为站点根路径；站外地址保持原样不归一。
 *
 * @param target 菜单对象（含 newWindow/path/url）或直接传 URL
 * @param urlOrNewWindow 菜单对象模式下为显式 URL；字符串模式下为 newWindow 标志
 * @param style 站内路径命名风格
 */
export function resolveMenuTarget(
  target: { newWindow?: boolean; path?: string; url?: string } | string | undefined,
  urlOrNewWindow?: string | boolean,
  style: RouteNamingStyle = 'pascal',
): MenuTarget {
  let rawUrl: string;
  let newWindow: boolean;
  if (typeof target === 'string') {
    rawUrl = target;
    newWindow = urlOrNewWindow === true;
  } else {
    rawUrl = (typeof urlOrNewWindow === 'string' ? urlOrNewWindow : '') || target?.url || target?.path || '';
    newWindow = target?.newWindow === true;
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) return { kind: 'none', url: '' };

  const external = isExternalMenuUrl(trimmed);
  const normalized = external ? trimmed : normalizeMenuUrl(trimmed, style);
  if (newWindow) return { kind: 'newWindow', url: normalized };
  if (external) return { kind: 'external', url: normalized };
  return { kind: 'route', url: normalized };
}

/** 可注入的浏览器导航依赖，便于单元测试验证新窗口/整页跳转语义。 */
export interface MenuNavigationDeps {
  open?: (url: string, target: string, features: string) => Window | null;
  assign?: (url: string) => void;
}

/**
 * 按统一规则打开菜单目标，并返回实际采用的方式。
 *
 * - newWindow：`window.open(url, '_blank', 'noopener,noreferrer')`
 * - 站外地址：整页跳转（不进入 SPA navigate）
 * - 站内地址：交给 React Router navigate
 */
export function openMenuTarget(
  menu: { newWindow?: boolean; path?: string; url?: string } | undefined,
  url: string,
  navigate: (url: string) => void,
  deps: MenuNavigationDeps = {},
): MenuTargetKind {
  const target = resolveMenuTarget(menu, url);
  if (target.kind === 'none') return 'none';
  if (target.kind === 'newWindow') {
    const open = deps.open ?? ((u: string, t: string, f: string) => window.open(u, t, f));
    open(target.url, '_blank', 'noopener,noreferrer');
    return 'newWindow';
  }
  if (target.kind === 'external') {
    const assign = deps.assign ?? ((u: string) => { window.location.href = u; });
    assign(target.url);
    return 'external';
  }
  navigate(target.url);
  return 'route';
}
