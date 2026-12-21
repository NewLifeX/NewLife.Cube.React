/**
 * 主布局（Sider 动态菜单 + Header + 多标签 + Content + Footer）
 *
 * - 布局模式（B-07）：side 左右 / top 顶部 / mix 混合（顶部一级 + 左侧二级），持久化
 * - 桌面端：左侧 Sider 可折叠并记住折叠偏好；移动端（<lg）使用 Drawer 导航（B-10）
 * - Content 内容居中限制最大宽度，保证大屏观感
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Drawer, Layout } from 'antd';
import { useLocation } from 'react-router-dom';
import SiderMenu from './SiderMenu';
import HeaderBar from './HeaderBar';
import TabsView from '@/components/TabsView';
import UserNav from '@/components/UserNav';
import { t } from '@/i18n';
import AiAssistant from '@/components/ai/AiAssistant';
import { getConfig } from '@/configure';
import { useSiteStore } from '@/stores/site';
import { readSidebarCollapsed, useLayoutStore, writeSidebarCollapsed } from '@/stores/layout';
import { useMenuStore } from '@/stores/menu';
import { findRootMenu } from '@/utils/menuNav';
import { isAuditLogPage } from '@/utils/audit';

const { Sider, Content, Footer } = Layout;

// 移动端断点：与 antd Sider breakpoint="lg"（<992px）保持一致
const MOBILE_QUERY = '(max-width: 991.98px)';

/** 判断当前视口是否移动端 */
function isMobileViewport() {
  return typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches;
}

export default function MainLayout({ children }: { children: ReactNode }) {
  const cfg = getConfig().ui.layout;
  const base = getConfig().base;
  const location = useLocation();
  // 审计日志的主体是日志正文：去掉 1440px 居中上限，让详细信息列拿到更多空间
  const widePage = isAuditLogPage(undefined, location.pathname);
  const siteConfig = useSiteStore((s) => s.config);
  const loadSite = useSiteStore((s) => s.load);
  const layoutMode = useLayoutStore((s) => s.mode);
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const [collapsed, setCollapsed] = useState(() => readSidebarCollapsed(cfg.sider.defaultCollapsed));
  const [isMobile, setIsMobile] = useState(isMobileViewport);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // 用 matchMedia 主动监听窄视口：antd Sider 的 onBreakpoint 初始挂载时不一定触发，
  // 会导致移动端初始进入时 isMobile=false、顶栏切换按钮走桌面折叠分支而打不开 Drawer
  useEffect(() => {
    const mql = window.matchMedia(MOBILE_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // 加载站点品牌（服务端名称/Logo 优先，失败回退静态配置）
  useEffect(() => {
    void loadSite();
  }, [loadSite]);

  /** 桌面折叠写入本机偏好；移动断点触发的自动折叠不覆盖桌面偏好。 */
  const changeCollapsed = (next: boolean, persist = true) => {
    setCollapsed(next);
    if (persist) writeSidebarCollapsed(next);
  };

  // 导航切换：移动端打开 Drawer，桌面端折叠/展开 Sider
  const toggleNav = () => {
    if (isMobile) setDrawerOpen(true);
    else changeCollapsed(!collapsed);
  };

  const brand = {
    ...base,
    title: siteConfig?.name || base.title,
    logo: siteConfig?.logo || base.logo,
  };

  // 混合布局：侧栏只显示当前一级菜单的子项
  const mixRoot = layoutMode === 'mix' ? findRootMenu(flatMenus, location.pathname) : null;
  const showSider = cfg.sider.show && layoutMode !== 'top';

  const siderPanel = (isDrawer: boolean) => (
    <div className="cube-shell-sider-panel">
      <div className="cube-shell-brand">
        <div className="cube-shell-brand-mark">
          {brand.logo ? <img src={brand.logo} alt="logo" /> : '🧊'}
        </div>
        <div className="cube-shell-brand-copy">
          <div className="cube-shell-brand-title">{brand.title}</div>
          <div className="cube-shell-brand-subtitle">{t('React 皮肤 · AntD6')}</div>
        </div>
      </div>
      <div className="cube-shell-menu-wrap">
        <SiderMenu onNavigate={isDrawer ? () => setDrawerOpen(false) : undefined} root={isDrawer ? null : mixRoot} />
      </div>
      <div className="cube-shell-menu-footer">NewLife.Cube.React</div>
    </div>
  );

  return (
    <Layout className="cube-main-layout" style={{ height: '100%', overflow: 'hidden' }}>
      {showSider && (
        <Sider
          className="cube-shell-sider"
          collapsible
          collapsed={collapsed}
          onCollapse={(next) => changeCollapsed(next, !isMobile)}
          trigger={null}
          breakpoint="lg"
          collapsedWidth={0}
          onBreakpoint={(broken) => setIsMobile(broken)}
          width={cfg.sider.width}
        >
          {siderPanel(false)}
        </Sider>
      )}
      <Layout className="cube-main-content">
        {cfg.header.show && (
          <HeaderBar collapsed={collapsed} showToggle={isMobile || layoutMode !== 'top'} onToggle={toggleNav} />
        )}
        <TabsView />
        <Content className="cube-shell-body">
          <div className={`cube-shell-page-container${widePage ? ' cube-shell-page-container--wide' : ''}`}>
            <UserNav />
            {children}
          </div>
        </Content>
        {cfg.footer.show && (
          <Footer className="cube-shell-footer">
            <div className="cube-shell-footer-inner">{brand.footer || t('魔方 React 皮肤')}</div>
          </Footer>
        )}
      </Layout>
      {/* AI 助手（全局悬浮） */}
      <AiAssistant />
      {/* 移动端抽屉导航 */}
      <Drawer
        className="cube-mobile-drawer"
        placement="left"
        width={cfg.sider.width}
        open={isMobile && drawerOpen}
        onClose={() => setDrawerOpen(false)}
        styles={{ body: { padding: 0 } }}
        title={brand.title}
      >
        {siderPanel(true)}
      </Drawer>
    </Layout>
  );
}
