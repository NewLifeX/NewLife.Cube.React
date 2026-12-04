/**
 * 侧边栏菜单（动态菜单树 → antd Menu）
 *
 * - 当前路径高亮（精确匹配优先、其次最长前缀）并展开父级
 * - `newWindow` / 外部地址菜单以新窗口打开
 * - 支持按根菜单过滤（mix 布局下只显示当前一级菜单的子项）
 */
import { useMemo } from 'react';
import { Menu } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { buildMenuItemsFromFlat, resolveMenuSelection } from '@/utils/menuNav';
import { isExternalMenuUrl } from '@/utils/menuItems';

export interface SiderMenuProps {
  /** 导航后回调（移动端关闭抽屉） */
  onNavigate?: () => void;
  /** 仅显示指定根菜单的子项（mix 布局） */
  root?: FlatMenuItem | null;
}

export default function SiderMenu({ onNavigate, root }: SiderMenuProps) {
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const navigate = useNavigate();
  const location = useLocation();

  const menus = useMemo(() => (root ? (root.children ?? []) : flatMenus), [root, flatMenus]);
  const items = useMemo(() => buildMenuItemsFromFlat(menus), [menus]);
  const { selected, openKeys } = useMemo(
    () => resolveMenuSelection(flatMenus, location.pathname),
    [flatMenus, location.pathname],
  );

  return (
    <Menu
      className="cube-shell-menu"
      mode="inline"
      items={items}
      selectedKeys={selected}
      defaultOpenKeys={openKeys}
      onClick={({ key }) => {
        // 无 url 的分组菜单 key 为 menu-<id>，只展开子菜单，不导航
        if (!key.startsWith('/') && !isExternalMenuUrl(key)) {
          onNavigate?.();
          return;
        }
        const target = flatMenus.find((m) => m.path === key);
        if (target?.newWindow || isExternalMenuUrl(key)) {
          window.open(key, '_blank', 'noopener,noreferrer');
          onNavigate?.();
          return;
        }
        if (key !== location.pathname) navigate(key);
        onNavigate?.();
      }}
      style={{ height: '100%', borderRight: 0, overflowY: 'auto' }}
    />
  );
}
