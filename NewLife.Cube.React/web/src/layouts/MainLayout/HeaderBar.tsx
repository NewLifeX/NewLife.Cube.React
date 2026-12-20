/**
 * 统一壳层顶栏（折叠按钮 + 面包屑 + 全局搜索 + 通知 + 外观入口 + 语言 + 明暗快捷 + 用户菜单）。
 *
 * 已移除旧 side/top/mix 布局切换；外观抽屉承担主题族、浅深与密度选择。
 */
import { useMemo, useState } from 'react';
import { Breadcrumb, Button, Layout, Tooltip } from 'antd';
import { BgColorsOutlined, MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import { useLocation } from 'react-router-dom';
import { useUserStore } from '@/stores/user';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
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
import { resolveMenuSelection } from '@/utils/menuNav';
import { getMenuRenderKey } from '@/utils/menuItems';

export interface HeaderBarProps {
  /** 侧栏是否折叠 */
  collapsed?: boolean;
  /** 是否显示导航切换按钮 */
  showToggle?: boolean;
  /** 切换导航（桌面折叠 / 移动打开抽屉） */
  onToggle?: () => void;
}

export default function HeaderBar({ collapsed, showToggle = true, onToggle }: HeaderBarProps) {
  const location = useLocation();
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const userInfo = useUserStore((s) => s.userInfo);
  const { base } = getConfig();
  const siteName = useSiteStore((s) => s.config?.name);
  const baseTitle = siteName || base.title;
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  const { selected } = useMemo(
    () => resolveMenuSelection(flatMenus, location.pathname),
    [flatMenus, location.pathname],
  );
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
          <div className="cube-shell-header-copy">
            <Breadcrumb className="cube-shell-header-breadcrumb" items={crumbs} />
          </div>
        </div>
        <div className="cube-shell-header-actions">
          <NavbarSearch />
          <NotificationBell enableStream={location.pathname !== '/notify'} />
          <LanguageSwitch />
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
