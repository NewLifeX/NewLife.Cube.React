/**
 * 菜单构建工具：后端菜单树 → antd Menu items（B-02）
 *
 * - `visible=false` 的菜单不参与导航渲染（仍进入扁平列表供搜索/标签标题解析）
 * - 裸 `~` 区域根占位无前端页面，跳过；历史 `~/Admin/User`、`/~/Admin/User` 归一为站内路由
 * - 图标统一经 resolveIcon 映射（FontAwesome / Element Plus / antd 三套命名）
 * - `newWindow=true` 或外部地址：点击新窗口打开，不参与当前路由高亮
 */
import type { MenuProps } from 'antd';
import type { MenuItem } from '@newlifex/cube';
import { resolveIcon } from '@/utils/icon';
import { isExternalUrl, normalizeMenuUrl } from '@/utils/url';

export type MenuItemType = Required<MenuProps>['items'][number];

/**
 * 是否为后端区域根占位。
 *
 * 只有裸 `~`（含等价写法 `~`/`/~/`）是区域根；历史菜单的 `~/Admin/User`
 * 是站点根路径前缀，由 normalizeMenuUrl 归一到 `/Admin/User`，不能误删。
 */
export function isAreaRootUrl(url?: string): boolean {
  if (!url) return false;
  const raw = url.trim();
  return raw === '~' || raw === '~/' || raw === '/~' || raw === '/~/';
}

/** 是否为外部地址（新窗口打开，不走 SPA 路由） */
export function isExternalMenuUrl(url?: string): boolean {
  return isExternalUrl(url);
}

/** 菜单项是否需要新窗口打开 */
export function shouldOpenNewWindow(menu: { newWindow?: boolean; url?: string }): boolean {
  return menu.newWindow === true || isExternalMenuUrl(menu.url);
}

/** 菜单渲染 key：站外地址原样，站内历史前缀归一，无地址分组使用 menu-<id>。 */
export function getMenuRenderKey(menu: { id: string | number; path?: string }): string {
  const path = menu.path?.trim();
  if (!path) return `menu-${menu.id}`;
  return isExternalMenuUrl(path) ? path : normalizeMenuUrl(path);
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
    // 仅裸区域根占位跳过；带具体路径的 ~/ 前缀历史菜单正常归一导航。
    if (isAreaRootUrl(menu.url)) continue;
    const children = menu.children?.length ? buildMenuItems(menu.children) : undefined;
    const item: MenuItemType = {
      key: getMenuRenderKey({ id: menu.id, path: menu.url }),
      icon: resolveIcon(menu.icon, menu.name),
      label: menu.displayName || menu.name,
      children,
    };
    result.push(item);
  }
  return result;
}

export default buildMenuItems;
