/**
 * 多标签页（对齐 Vue 皮肤 components/TabsView.vue，B-05）
 *
 * 随路由自动添加标签；支持关闭单个/关闭其他/关闭全部（保留固定标签）、刷新当前；
 * 右键标签弹出上下文菜单（刷新当前/关闭当前/关闭其他/关闭全部）；
 * 会话内持久化（sessionStorage），浏览器刷新后恢复。
 */
import { useEffect, useMemo, useState } from 'react';
import { Dropdown, Menu, Tabs } from 'antd';
import { CloseOutlined, DownOutlined, ReloadOutlined } from '@ant-design/icons';
import { useLocation, useMatches, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useTabsStore } from '@/stores/tabs';
import { useMenuStore, resolveMenuTitle } from '@/stores/menu';
import { resolveConfigTitle } from '@/views/config/ConfigNav';
import type { RouteMeta } from '@/router';

/** 右键菜单位置与目标标签 */
interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
  path: string;
  fixed: boolean;
}

const EMPTY_MENU: ContextMenuState = { open: false, x: 0, y: 0, path: '', fixed: false };

export default function TabsView() {
  const { t } = useTranslation();
  const tabs = useTabsStore((s) => s.tabs);
  const activePath = useTabsStore((s) => s.activePath);
  const addTab = useTabsStore((s) => s.addTab);
  const removeTab = useTabsStore((s) => s.removeTab);
  const refreshTab = useTabsStore((s) => s.refreshTab);
  const closeOthers = useTabsStore((s) => s.closeOthers);
  const closeAll = useTabsStore((s) => s.closeAll);
  const setActive = useTabsStore((s) => s.setActive);
  const navigate = useNavigate();
  const location = useLocation();
  const matches = useMatches();
  const [menu, setMenu] = useState<ContextMenuState>(EMPTY_MENU);

  const lastMatch = matches[matches.length - 1];
  const meta = (lastMatch?.handle ?? {}) as RouteMeta;
  // catch-all 路由（dynamic 标志）承载所有动态实体页，标签标题需从菜单解析
  const isCatchAll = meta.dynamic === true;
  const flatMenus = useMenuStore((s) => s.flatMenus);

  // 标签标题：静态路由用 meta.title；动态实体页用菜单名，菜单未就绪时回退 meta.title；
  // 配置中心页（左侧隐藏菜单，不在菜单树中）优先按静态清单解析标题
  const tabTitle = useMemo(() => {
    // 静态路由：优先按词条键实时翻译（语言切换后标签标题同步更新）
    if (!isCatchAll) return meta.titleKey ? t(meta.titleKey) : meta.title || t('页面');
    const configTitle = resolveConfigTitle(location.pathname);
    if (configTitle) return configTitle;
    return resolveMenuTitle(flatMenus, location.pathname, meta.title || t('页面'));
  }, [isCatchAll, meta.title, meta.titleKey, flatMenus, location.pathname, t]);

  // 路由变化或标题就绪（菜单异步加载）时自动添加/更新标签
  useEffect(() => {
    if (meta.tab === false) return;
    addTab({
      path: location.pathname,
      title: tabTitle,
      closable: !meta.fixed,
      fixed: meta.fixed === true,
    });
    setActive(location.pathname);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, tabTitle]);

  // 右键菜单打开时，点击任意处/滚动/Esc 关闭
  useEffect(() => {
    if (!menu.open) return;
    const close = () => setMenu(EMPTY_MENU);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu.open]);

  const closeAndGo = (path: string) => {
    const wasActive = activePath === path;
    removeTab(path);
    if (wasActive) {
      const nextActive = useTabsStore.getState().activePath;
      navigate(nextActive || '/');
    }
  };

  const handleEdit = (targetKey: string | React.MouseEvent | React.KeyboardEvent, action: 'add' | 'remove') => {
    if (action !== 'remove') return;
    closeAndGo(targetKey as string);
  };

  // 仅剩固定首页（工作台）时隐藏整条标签栏，避免单独占一行；有业务标签时才显示
  const hasBusinessTab = tabs.some((t) => !t.fixed);
  if (!hasBusinessTab) return null;

  const items = tabs.map((t) => ({
    key: t.path,
    closable: t.closable && !t.fixed,
    label: (
      <span
        className="cube-tab-label"
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setMenu({ open: true, x: e.clientX, y: e.clientY, path: t.path, fixed: !!t.fixed });
        }}
        title={t.title}
      >
        {t.title}
      </span>
    ),
  }));

  const moreMenu = {
    items: [
      { key: 'refresh', icon: <ReloadOutlined />, label: t('刷新当前') },
      { type: 'divider' as const },
      { key: 'others', label: t('关闭其他') },
      { key: 'all', label: t('关闭全部') },
    ],
    onClick: ({ key }: { key: string }) => {
      if (key === 'refresh') refreshTab(activePath);
      if (key === 'others') closeOthers(activePath);
      if (key === 'all') {
        closeAll();
        // 关闭全部后仅剩固定首页：导航回工作台，标签栏随之隐藏
        const next = useTabsStore.getState().activePath;
        navigate(next || '/');
      }
    },
  };

  const contextMenu = (
    <Menu
      className="cube-tab-context-menu"
      selectable={false}
      onClick={({ key, domEvent }) => {
        domEvent.stopPropagation();
        const target = menu.path;
        setMenu(EMPTY_MENU);
        if (key === 'refresh') refreshTab(target);
        if (key === 'close') closeAndGo(target);
        if (key === 'others') {
          closeOthers(target);
          if (activePath !== target) navigate(target);
        }
        if (key === 'all') {
          closeAll();
          const next = useTabsStore.getState().activePath;
          navigate(next || '/');
        }
      }}
      items={[
        { key: 'refresh', icon: <ReloadOutlined />, label: t('刷新当前') },
        ...(menu.fixed
          ? []
          : [
              { key: 'close', icon: <CloseOutlined />, label: t('关闭当前') },
              { type: 'divider' as const },
              { key: 'others', label: t('关闭其他') },
              { key: 'all', label: t('关闭全部') },
            ]),
      ]}
    />
  );

  return (
    <div className="cube-shell-tabs" style={{ padding: '0 16px 0' }}>
      <Tabs
        type="editable-card"
        hideAdd
        size="small"
        items={items}
        activeKey={activePath}
        onChange={(key) => navigate(key)}
        onEdit={handleEdit}
        tabBarExtraContent={
          tabs.length > 1 ? (
            <Dropdown menu={moreMenu} trigger={['click']}>
              <DownOutlined style={{ fontSize: 12, cursor: 'pointer', padding: '0 8px' }} />
            </Dropdown>
          ) : null
        }
        style={{ marginBottom: 0 }}
      />
      {menu.open && (
        <div className="cube-tab-context" style={{ position: 'fixed', left: menu.x, top: menu.y, zIndex: 1100 }}>
          {contextMenu}
        </div>
      )}
    </div>
  );
}
