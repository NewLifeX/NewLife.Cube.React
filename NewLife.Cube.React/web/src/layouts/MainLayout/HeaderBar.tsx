/**
 * 顶栏（折叠按钮 + 顶部/混合菜单或面包屑 + 全局搜索 + 外观/布局/明暗/语言 + 通知 + 用户菜单）。
 *
 * B-02：面包屑按菜单父子链生成；B-07：保留左右/顶部/混合三种布局切换并持久化。
 * 外观抽屉承担主题族、浅深与密度选择。
 */
import { useMemo, useState, type ReactNode } from 'react';
import { Breadcrumb, Button, Dropdown, Layout, Menu, Tooltip } from 'antd';
import {
  BgColorsOutlined,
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
import AppearanceDrawer from '@/components/appearance/AppearanceDrawer';
import { APPEARANCE_TEXT } from '@/components/appearance/labels';
import ModeSwitcher from '@/components/ModeSwitcher';
import LanguageSwitch from '@/components/LanguageSwitch';
import NavbarSearch from '@/components/NavbarSearch';
import NotificationBell from '@/components/NotificationBell';
import UserMenu from '@/components/UserMenu';
import { buildMenuItemsFromFlat, findRootMenu, openMenuTarget, resolveMenuSelection } from '@/utils/menuNav';
import { getMenuRenderKey, isAreaRootUrl } from '@/utils/menuItems';
import { resolveIcon } from '@/utils/icon';

export interface HeaderBarProps {
  /** 侧栏是否折叠 */
  collapsed?: boolean;
  /** 是否显示导航切换按钮 */
  showToggle?: boolean;
  /** 切换导航（桌面折叠 / 移动打开抽屉） */
  onToggle?: () => void;
}

/** 一级可见菜单（跳过后端区域根菜单） */
function topLevelMenus(menus: FlatMenuItem[]): FlatMenuItem[] {
  return menus.filter((m) => m.parentId == null && m.visible !== false && !isAreaRootUrl(m.path));
}

/** 取根菜单下第一个可导航叶子（混合布局点击一级菜单时跳转） */
function firstLeaf(menu: FlatMenuItem): FlatMenuItem | undefined {
  if (menu.path) return menu;
  for (const child of menu.children ?? []) {
    const leaf = firstLeaf(child);
    if (leaf) return leaf;
  }
  return undefined;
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
  const [appearanceOpen, setAppearanceOpen] = useState(false);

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
        key: getMenuRenderKey(m),
        icon: resolveIcon(m.icon, m.name),
        label: m.title || m.name,
      }));
    }
    return [];
  }, [layoutMode, topMenus]);

  const topSelectedKeys = useMemo(() => {
    if (layoutMode === 'mix') return root ? [getMenuRenderKey(root)] : [];
    return selected;
  }, [layoutMode, root, selected]);

  const prefixHit = useMemo(
    () => (selected.length ? flatMenus.find((m) => getMenuRenderKey(m) === selected[0]) : undefined),
    [flatMenus, selected],
  );

  // 面包屑：当前菜单及其祖先（选择器取稳定数组引用，计算放 useMemo）
  const crumbs = useMemo(() => {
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
  }, [flatMenus, location.pathname, baseTitle, prefixHit]);

  /** 顶部布局：完整菜单树中的点击（含下拉子项） */
  const handleTopMenuClick = ({ key }: { key: string }) => {
    const target = flatMenus.find((m) => getMenuRenderKey(m) === key);
    if (!target?.path) return;
    openMenuTarget(target, target.path, navigate);
  };

  /** 混合布局：点一级菜单跳到它下面的第一个可导航叶子 */
  const handleMixMenuClick = ({ key }: { key: string }) => {
    const target = topMenus.find((m) => getMenuRenderKey(m) === key);
    const leaf = target ? firstLeaf(target) : undefined;
    if (leaf?.path) openMenuTarget(leaf, leaf.path, navigate);
  };

  const layoutOptions: { key: LayoutMode; label: string; icon: ReactNode }[] = [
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
              onClick={handleTopMenuClick}
              style={{ flex: 1, minWidth: 0, borderBottom: 0, background: 'transparent' }}
            />
          ) : layoutMode === 'mix' ? (
            <Menu
              className="cube-shell-top-menu"
              mode="horizontal"
              items={topMenuItems}
              selectedKeys={topSelectedKeys}
              onClick={handleMixMenuClick}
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
          <Tooltip title={APPEARANCE_TEXT.trigger}>
            <Button
              type="text"
              className="cube-header-action cube-appearance-trigger"
              icon={<BgColorsOutlined />}
              onClick={() => setAppearanceOpen(true)}
              aria-label={APPEARANCE_TEXT.trigger}
              data-testid="open-appearance"
            >
              <span className="cube-appearance-label">{APPEARANCE_TEXT.trigger}</span>
            </Button>
          </Tooltip>
          <ModeSwitcher />
          {userInfo && <UserMenu />}
        </div>
      </div>
      <AppearanceDrawer open={appearanceOpen} onClose={() => setAppearanceOpen(false)} />
    </Layout.Header>
  );
}
