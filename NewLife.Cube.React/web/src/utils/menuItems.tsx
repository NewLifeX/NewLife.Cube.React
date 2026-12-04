/**
 * 菜单构建工具：后端菜单树 → antd Menu items（B-02）
 *
 * - `visible=false` 的菜单不参与导航渲染（仍进入扁平列表供搜索/标签标题解析）
 * - 后端区域根菜单（`~` / `~/Area`）无前端页面，跳过
 * - 图标统一经 resolveIcon 映射（FontAwesome / Element Plus / antd 三套命名）
 * - `newWindow=true` 或外部地址：点击新窗口打开，不参与当前路由高亮
 */
import type { MenuProps } from 'antd';
import type { MenuItem } from '@newlifex/cube';
import { resolveIcon } from '@/utils/icon';

export type MenuItemType = Required<MenuProps>['items'][number];

/** 是否为后端区域根菜单（`~` / `~/Area`）——仅指后端 API 区域，前端无对应页面，不可导航 */
export function isAreaRootUrl(url?: string): boolean {
  return !!url && (url === '~' || url.startsWith('~/'));
}

/** 是否为外部地址（新窗口打开，不走 SPA 路由） */
export function isExternalMenuUrl(url?: string): boolean {
  return !!url && /^(https?:)?\/\//i.test(url);
}

/** 菜单项是否需要新窗口打开 */
export function shouldOpenNewWindow(menu: { newWindow?: boolean; url?: string }): boolean {
  return menu.newWindow === true || isExternalMenuUrl(menu.url);
}

/**
 * 将后端菜单树转为 antd Menu items（自动映射图标、过滤不可见与后端区域根菜单）
 *
 * @param menus 后端菜单树（/Cube/MenuTree）
 * @returns antd Menu items
 */
export function buildMenuItems(menus: MenuItem[]): MenuItemType[] {
  const result: MenuItemType[] = [];
  for (const menu of menus) {
    if (menu.visible === false) continue;
    // 后端区域根菜单（~/Ai、~/Cube 等）前端无页面，直接跳过
    if (isAreaRootUrl(menu.url)) continue;
    const children = menu.children?.length ? buildMenuItems(menu.children) : undefined;
    const item: MenuItemType = {
      key: menu.url || `menu-${menu.id}`,
      icon: resolveIcon(menu.icon, menu.name),
      label: menu.displayName || menu.name,
      children,
    };
    result.push(item);
  }
  return result;
}

export default buildMenuItems;
