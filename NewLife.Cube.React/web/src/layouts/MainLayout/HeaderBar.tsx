/**
 * 顶栏（折叠按钮 + 面包屑 + 顶栏菜单/搜索 + 布局/主题/语言 + 通知 + 用户菜单）
 *
 * B-02：面包屑按菜单父子链生成；B-07：支持左右/顶部/混合三种布局切换（持久化）。
 */
import { useMemo } from 'react';
import { Breadcrumb, Button, Dropdown, Layout, Menu, Tooltip } from 'antd';
import {
  BorderOutlined,
  LayoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  ProfileOutlined,
  SplitCellsOutlined,
} from '@ant-design/icons';
import { useLocation, useNavigate } from 'react-router-dom';
import { useUserStore } from '@/stores/user';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { useLayoutStore, type LayoutMode } from '@/stores/layout';
import { useSiteStore } from '@/stores/site';
import { findConfigCenter } from '@/views/config/ConfigNav';
import { getConfig } from '@/configure';
import { t } from '@/i18n';
import ModeSwitcher from '@/components/ModeSwitcher';
import LanguageSwitch from '@/components/LanguageSwitch';
import NavbarSearch from '@/components/NavbarSearch';
import NotificationBell from '@/components/NotificationBell';
import UserMenu from '@/components/UserMenu';
import { buildMenuItemsFromFlat, findRootMenu, resolveMenuSelection } from '@/utils/menuNav';
import { isAreaRootUrl, isExternalMenuUrl } from '@/utils/menuItems';
import { resolveIcon } from '@/utils/icon';

export interface HeaderBarProps {
  /** 侧栏是否折叠 */
  collapsed?: boolean;
  /** 是否显示导航切换按钮（移动端始终显示；顶部布局桌面端隐藏） */
  showToggle?: boolean;
  /** 切换导航（桌面折叠 / 移动打开抽屉） */
  onToggle?: () => void;
}

/** 一级可见菜单（跳过后端区域根菜单） */
function topLevelMenus(menus: FlatMenuItem[]): FlatMenuItem[] {
  return menus.filter((m) => m.parentId == null && m.visible !== false && !isAreaRootUrl(m.path));
}

/** 取根菜单下第一个可导航叶子（混合布局点击一级菜单时跳转） */
function firstLeaf(menu: FlatMenuItem): string {
  if (menu.path) return menu.path;
  for (const child of menu.children ?? []) {
    const url = firstLeaf(child);
    if (url) return url;
  }
  return '';
}

export default function HeaderBar({ collapsed, showToggle = true, onToggle }: HeaderBarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const userInfo = useUserStore((s) => s.userInfo);
  const { base } = getConfig();
  const siteName = useSiteStore((s) => s.config?.name);
  const baseTitle = siteName || base.title;
  const layoutMode = useLayoutStore((s) => s.mode);
  const setLayoutMode = useLayoutStore((s) => s.setMode);

  const topMenus = useMemo(() => topLevelMenus(flatMenus), [flatMenus]);
  const root = useMemo(() => findRootMenu(flatMenus, location.pathname), [flatMenus, location.pathname]);
  const { selected } = useMemo(
    () => resolveMenuSelection(flatMenus, location.pathname),
    [flatMenus, location.pathname],
  );

  // 顶栏菜单：顶部布局显示完整层级（含下拉子菜单），混合布局只显示一级
  const topMenuItems = useMemo(() => {
    if (layoutMode === 'top') return buildMenuItemsFromFlat(topMenus);
    if (layoutMode === 'mix') {
      return topMenus.map((m) => ({
        key: m.path || `root:${m.id}`,
        icon: resolveIcon(m.icon, m.name),
        label: m.title || m.name,
      }));
    }
    return [];
  }, [layoutMode, topMenus]);

  const topSelectedKeys = useMemo(() => {
    if (layoutMode === 'mix') return root ? [root.path || `root:${root.id}`] : [];
    return selected;
  }, [layoutMode, root, selected]);

  const openMenu = (menu: { newWindow?: boolean; url?: string } | undefined, url: string) => {
    if (!url) return;
    if (menu?.newWindow === true || isExternalMenuUrl(url)) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    navigate(url);
  };

  // 面包屑：当前菜单及其祖先（选择器取稳定数组引用，计算放 useMemo）
  const crumbs = useMemo(() => {
    const lower = location.pathname.toLowerCase();
    const current = flatMenus.find((m) => m.path && lower === m.path.toLowerCase());
    const prefixHit = current
      ? current
      : flatMenus
          .filter((m) => m.path && lower.startsWith(m.path.toLowerCase()))
          .sort((a, b) => b.path.length - a.path.length)[0];
    if (!prefixHit) {
      // 配置中心页（左侧隐藏菜单，不在菜单树中）：显示 系统管理 / 配置名
      const config = findConfigCenter(location.pathname);
      if (config) return [{ title: t('系统管理') }, { title: config.label }];
      return [{ title: baseTitle }];
    }
    const chain: { title: string }[] = [];
    let node: FlatMenuItem | undefined = prefixHit;
    let guard = 0;
    while (node && guard++ < 10) {
      chain.unshift({ title: node.title || node.name });
      const parentId: string | number | null | undefined = node.parentId;
      node = parentId != null ? flatMenus.find((m) => String(m.id) === String(parentId)) : undefined;
    }
    return chain;
  }, [flatMenus, location.pathname, baseTitle]);

  const layoutOptions: { key: LayoutMode; label: string; icon: React.ReactNode }[] = [
    { key: 'side', label: t('左右布局'), icon: <LayoutOutlined /> },
    { key: 'top', label: t('顶部布局'), icon: <BorderOutlined /> },
    { key: 'mix', label: t('混合布局'), icon: <ProfileOutlined /> },
  ];

  return (
    <Layout.Header className="cube-shell-header">
      <div className="cube-shell-header-inner">
        <div className="cube-shell-header-main">
          {showToggle && (
            <Button
              className="cube-shell-sidebar-toggle"
              type="text"
              icon={collapsed ? <MenuUnfoldOutlined /> : <MenuFoldOutlined />}
              onClick={onToggle}
              aria-label={t('切换导航')}
            />
          )}
          {layoutMode === 'top' ? (
            <Menu
              className="cube-shell-top-menu"
              mode="horizontal"
              items={topMenuItems}
              selectedKeys={topSelectedKeys}
              onClick={({ key }) => {
                // 无 url 的分组菜单 key 为 menu-<id>，只展开子菜单，不导航
                if (!key.startsWith('/') && !isExternalMenuUrl(key)) return;
                const target = flatMenus.find((m) => m.path === key);
                openMenu(target, key);
              }}
              style={{ flex: 1, minWidth: 0, borderBottom: 0, background: 'transparent' }}
            />
          ) : layoutMode === 'mix' ? (
            <Menu
              className="cube-shell-top-menu"
              mode="horizontal"
              items={topMenuItems}
              selectedKeys={topSelectedKeys}
              onClick={({ key }) => {
                const target = topMenus.find((m) => (m.path || `root:${m.id}`) === key);
                if (!target) return;
                const url = firstLeaf(target);
                if (url) openMenu(flatMenus.find((m) => m.path === url), url);
              }}
              style={{ flex: 1, minWidth: 0, borderBottom: 0, background: 'transparent' }}
            />
          ) : (
            <div className="cube-shell-header-copy">
              <Breadcrumb className="cube-shell-header-breadcrumb" items={crumbs} />
            </div>
          )}
        </div>
        <div className="cube-shell-header-actions">
          <NavbarSearch />
          <NotificationBell enableStream={location.pathname !== '/notify'} />
          <LanguageSwitch />
          <Dropdown
            trigger={['click']}
            menu={{
              items: layoutOptions.map((o) => ({ key: o.key, icon: o.icon, label: o.label })),
              selectable: true,
              selectedKeys: [layoutMode],
              onClick: ({ key }) => setLayoutMode(key as LayoutMode),
            }}
          >
            <Tooltip title={t('切换布局')}>
              <Button type="text" className="cube-header-action" icon={<SplitCellsOutlined />} aria-label={t('切换布局')} />
            </Tooltip>
          </Dropdown>
          <ModeSwitcher />
          {userInfo && <UserMenu />}
        </div>
      </div>
    </Layout.Header>
  );
}
