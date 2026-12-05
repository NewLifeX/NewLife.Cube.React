/**
 * 侧边栏菜单（动态菜单树 → antd Menu）
 *
 * - 当前路径高亮（精确匹配优先、其次最长前缀）并展开父级
 * - `newWindow` / 外部地址菜单以新窗口打开
 * - 支持按根菜单过滤（mix 布局下只显示当前一级菜单的子项）
 */
import { useEffect, useMemo, useState } from 'react';
import { Menu } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { buildMenuItemsFromFlat, buildMenuTreeFromFlat, resolveMenuSelection } from '@/utils/menuNav';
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

  // flatMenus 是含各级子项的全量扁平列表；无 root 时只按根级渲染，子项由 children 展开
  const items = useMemo(
    () => (root ? buildMenuItemsFromFlat(root.children ?? []) : buildMenuTreeFromFlat(flatMenus)),
    [root, flatMenus],
  );
  const { selected, openKeys: routeOpenKeys } = useMemo(
    () => resolveMenuSelection(flatMenus, location.pathname),
    [flatMenus, location.pathname],
  );

  // 菜单异步加载或路由切换时把当前菜单链并入展开项，同时保留用户手动展开的分组
  const [openKeys, setOpenKeys] = useState<string[]>(routeOpenKeys);
  useEffect(() => {
    setOpenKeys((prev) => {
      const added = routeOpenKeys.filter((key) => !prev.includes(key));
      return added.length ? [...prev, ...added] : prev;
    });
  }, [routeOpenKeys]);

  return (
    <Menu
      className="cube-shell-menu"
      mode="inline"
      items={items}
      selectedKeys={selected}
      openKeys={openKeys}
      onOpenChange={setOpenKeys}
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
