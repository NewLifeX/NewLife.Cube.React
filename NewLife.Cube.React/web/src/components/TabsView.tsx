/**
 * 多标签页（对齐 Vue 皮肤 components/TabsView.vue，B-05）
 *
 * 随路由自动添加标签；支持关闭单个/关闭其他/关闭全部（保留固定标签）、刷新当前；
 * 右键标签弹出上下文菜单（刷新当前/关闭当前/关闭其他/关闭全部）；
 * 会话内持久化（sessionStorage），浏览器刷新后恢复。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Dropdown, Menu, Tabs } from 'antd';
import {
  CloseOutlined,
  ColumnWidthOutlined,
  DownOutlined,
  LineOutlined,
  ReloadOutlined,
} from '@ant-design/icons';
import { useLocation, useMatches, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { buildTabId, useTabsStore } from '@/stores/tabs';
import { useMenuStore, resolveMenuTitle } from '@/stores/menu';
import { resolveConfigTitle } from '@/views/config/ConfigNav';
import type { RouteMeta } from '@/router';
import { clampTabMenuPosition, getTabMenuState } from '@/utils/tabMenu';

/** 右键菜单位置与目标标签 */
interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
  id: string;
}

const EMPTY_MENU: ContextMenuState = { open: false, x: 0, y: 0, id: '' };

export default function TabsView() {
  const { t } = useTranslation();
  const tabs = useTabsStore((s) => s.tabs);
  const activeId = useTabsStore((s) => s.activeId);
  const addTab = useTabsStore((s) => s.addTab);
  const removeTab = useTabsStore((s) => s.removeTab);
  const refreshTab = useTabsStore((s) => s.refreshTab);
  const closeOthers = useTabsStore((s) => s.closeOthers);
  const closeAll = useTabsStore((s) => s.closeAll);
  const refreshTitles = useTabsStore((s) => s.refreshTitles);
  const setActive = useTabsStore((s) => s.setActive);
  const navigate = useNavigate();
  const location = useLocation();
  const matches = useMatches();
  const [menu, setMenu] = useState<ContextMenuState>(EMPTY_MENU);
  const [menuPos, setMenuPos] = useState({ left: 0, top: 0 });
  const menuRef = useRef<HTMLDivElement>(null);

  const lastMatch = matches[matches.length - 1];
  const meta = (lastMatch?.handle ?? {}) as RouteMeta;
  // catch-all 路由（dynamic 标志）承载所有动态实体页，标签标题需从菜单解析
  const isCatchAll = meta.dynamic === true;
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const fullPath = location.pathname + location.search + location.hash;
  const currentTabId = buildTabId(location.pathname, fullPath);

  // 标签标题：静态路由用 meta.title；动态实体页用菜单名，菜单未就绪时回退 meta.title；
  // 配置中心页（左侧隐藏菜单，不在菜单树中）优先按静态清单解析标题
  const tabTitle = useMemo(() => {
    // 菜单显示名是页面标题的可信来源（静态接管路由也一致），其次才回退静态标题
    const menuTitle = resolveMenuTitle(flatMenus, location.pathname, '');
    if (menuTitle) return menuTitle;
    const configTitle = resolveConfigTitle(location.pathname);
    if (configTitle) return configTitle;
    // 静态路由：优先按词条键实时翻译（语言切换后标签标题同步更新）
    if (!isCatchAll) return meta.titleKey ? t(meta.titleKey) : meta.title || t('页面');
    return meta.title || t('页面');
  }, [isCatchAll, meta.title, meta.titleKey, flatMenus, location.pathname, t]);

  // 路由变化或标题就绪（菜单异步加载）时自动添加/更新标签
  useEffect(() => {
    if (meta.tab === false) return;
    addTab({
      path: location.pathname,
      fullPath,
      title: tabTitle,
      closable: !meta.fixed,
      fixed: meta.fixed === true,
    });
    setActive(currentTabId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname, location.search, location.hash, tabTitle]);

  // 菜单异步加载/语言切换后，一并刷新已恢复的非激活标签标题，避免旧会话保留内部路由名。
  useEffect(() => {
    if (!flatMenus.length) return;
    refreshTitles((tab) => {
      const configTitle = resolveConfigTitle(tab.path);
      if (configTitle) return configTitle;
      return resolveMenuTitle(flatMenus, tab.path, '') || undefined;
    });
  }, [flatMenus, refreshTitles, t]);

  // 右键菜单打开时，点击任意处/滚动/缩放/Esc 关闭
  useEffect(() => {
    if (!menu.open) return;
    const close = () => setMenu(EMPTY_MENU);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu.open]);

  // 菜单渲染后按实际尺寸收拢到视口内；位置变化不影响目标标签与菜单动作。
  useLayoutEffect(() => {
    if (!menu.open) return;
    const el = menuRef.current;
    const next = clampTabMenuPosition(
      menu.x,
      menu.y,
      el?.offsetWidth || 160,
      el?.offsetHeight || 176,
      window.innerWidth,
      window.innerHeight,
    );
    setMenuPos(next);
  }, [menu.open, menu.x, menu.y]);

  const closeAndGo = (id: string) => {
    const wasActive = activeId === id;
    removeTab(id);
    if (wasActive) {
      const { activeId: nextId, tabs: remaining } = useTabsStore.getState();
      const next = remaining.find((item) => item.id === nextId);
      navigate(next?.fullPath || '/');
    }
  };

  const handleEdit = (targetKey: string | React.MouseEvent | React.KeyboardEvent, action: 'add' | 'remove') => {
    if (action !== 'remove') return;
    closeAndGo(targetKey as string);
  };

  const openContextMenu = (event: { clientX: number; clientY: number }, id: string) => {
    setMenu({ open: true, x: event.clientX, y: event.clientY, id });
  };

  const resolveTabId = (target: EventTarget | null) => {
    const tab = (target as HTMLElement | null)?.closest('.ant-tabs-tab');
    return tab?.querySelector<HTMLElement>('.cube-tab-label')?.dataset.tabId || '';
  };

  // 仅剩固定首页（工作台）时隐藏整条标签栏，避免单独占一行；有业务标签时才显示
  const hasBusinessTab = tabs.some((t) => !t.fixed);
  if (!hasBusinessTab) return null;

  const items = tabs.map((t) => ({
    key: t.id,
    closable: t.closable && !t.fixed,
    label: (
      <span
        className="cube-tab-label"
        data-tab-id={t.id}
        title={t.title}
      >
        {t.title}
      </span>
    ),
  }));

  const moreMenu = {
    items: [
      { key: 'refresh', icon: <ReloadOutlined aria-hidden="true" />, label: t('刷新当前') },
      { type: 'divider' as const },
      { key: 'others', icon: <ColumnWidthOutlined aria-hidden="true" />, label: t('关闭其他') },
      { key: 'all', icon: <LineOutlined aria-hidden="true" />, label: t('关闭全部') },
    ],
    onClick: ({ key }: { key: string }) => {
      if (key === 'refresh') refreshTab(activeId);
      if (key === 'others') closeOthers(activeId);
      if (key === 'all') {
        closeAll();
        // 关闭全部后仅剩固定首页：导航回工作台，标签栏随之隐藏
        const { tabs: remaining, activeId: nextId } = useTabsStore.getState();
        navigate(remaining.find((item) => item.id === nextId)?.fullPath || '/');
      }
    },
  };

  const contextState = getTabMenuState(tabs, menu.id);

  return (
    <div
      className="cube-shell-tabs"
      style={{ padding: '0 16px 0' }}
      onContextMenu={(e) => {
        const id = resolveTabId(e.target);
        if (!id) return;
        e.preventDefault();
        e.stopPropagation();
        openContextMenu(e, id);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
        const id = resolveTabId(e.target);
        if (!id) return;
        e.preventDefault();
        const tab = (e.target as HTMLElement).closest('.ant-tabs-tab');
        const rect = (tab?.querySelector('.ant-tabs-tab-btn') ?? tab)?.getBoundingClientRect();
        if (!rect) return;
        openContextMenu({ clientX: rect.left + 4, clientY: rect.bottom }, id);
      }}
    >
      <Tabs
        type="editable-card"
        hideAdd
        size="small"
        items={items}
        activeKey={activeId}
        onChange={(key) => {
          const tab = tabs.find((item) => item.id === key);
          if (tab) navigate(tab.fullPath);
        }}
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
        <div
          ref={menuRef}
          className="cube-tab-context"
          style={{ position: 'fixed', left: menuPos.left, top: menuPos.top, zIndex: 1100 }}
          data-testid="tab-context-menu"
        >
          <Menu
            className="cube-tab-context-menu"
            selectable={false}
            onClick={({ key, domEvent }) => {
              domEvent.stopPropagation();
              const target = menu.id;
              const targetTab = tabs.find((item) => item.id === target);
              setMenu(EMPTY_MENU);
              if (key === 'refresh') {
                if (activeId !== target) navigate(targetTab?.fullPath || '/');
                refreshTab(target);
              }
              if (key === 'close') closeAndGo(target);
              if (key === 'others') {
                closeOthers(target);
                if (activeId !== target) navigate(targetTab?.fullPath || '/');
              }
              if (key === 'all') {
                closeAll();
                const { tabs: remaining, activeId: nextId } = useTabsStore.getState();
                navigate(remaining.find((item) => item.id === nextId)?.fullPath || '/');
              }
            }}
            items={[
              {
                key: 'refresh',
                icon: <ReloadOutlined aria-hidden="true" />,
                label: t('刷新当前'),
                disabled: !contextState.refresh,
              },
              { type: 'divider' as const },
              {
                key: 'close',
                icon: <CloseOutlined aria-hidden="true" />,
                label: t('关闭当前'),
                disabled: !contextState.close,
              },
              {
                key: 'others',
                icon: <ColumnWidthOutlined aria-hidden="true" />,
                label: t('关闭其他'),
                disabled: !contextState.closeOthers,
              },
              {
                key: 'all',
                icon: <LineOutlined aria-hidden="true" />,
                label: t('关闭全部'),
                disabled: !contextState.closeAll,
              },
            ]}
          />
        </div>
      )}
    </div>
  );
}
