/**
 * NavbarSearch 导航搜索交互测试（jsdom 隔离浏览器）
 *
 * 覆盖：searchable 过滤、Ctrl/⌘+K 聚焦选择、移动端/组合键不劫持、卸载清理、
 * 站内与 ~/ 历史路径选中、newWindow 打开方式、最近使用、空态与高亮。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NavbarSearch, {
  MAX_RECENT_MENUS,
  MENU_SEARCH_RECENT_KEY,
  addRecentSearchUrl,
  loadRecentSearchUrls,
} from '../NavbarSearch';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { useSiteStore } from '@/stores/site';
import { resetAppearance } from '@/stores/theme';

vi.mock('@/stores/reactSetting', () => ({
  useReactSetting: () => ({ formStyle: 'inline', descMode: 1, inputClear: false, areaPickerStyle: 'cascader' }),
}));

const menus: FlatMenuItem[] = [
  { id: 1, name: 'system', path: '/Admin', title: '系统管理', visible: true },
  { id: 2, name: 'user', path: '/Admin/User', title: '用户管理', visible: true, parentId: 1 },
  { id: 3, name: 'userOnline', path: '/Admin/UserOnline', title: '用户在线', visible: false, parentId: 1 },
  { id: 4, name: 'tenant', path: '/Admin/Tenant', title: '租户管理', visible: true, parentId: 1 },
  {
    id: 5,
    name: 'tenantUser',
    path: '/Admin/TenantUser',
    title: '租户关系',
    visible: false,
    parentId: 1,
    searchable: false,
  },
  { id: 6, name: 'external', path: 'https://example.com/report', title: '外部报表', visible: true },
  { id: 7, name: 'print', path: '/Admin/Print', title: '打印预览', visible: true, newWindow: true, parentId: 1 },
  { id: 8, name: 'legacy', path: '~/Admin/Legacy', title: '旧前缀入口', visible: true, parentId: 1 },
];

const originalMatchMedia = window.matchMedia;

/** 打开下拉并输入关键字 */
function typeKeyword(keyword: string) {
  const input = screen.getByPlaceholderText('搜索菜单');
  fireEvent.focus(input);
  fireEvent.change(input, { target: { value: keyword } });
  return input;
}

/** 点击下拉候选项（AntD AutoComplete/Select） */
async function selectOption(title: string) {
  const text = await screen.findByText(title);
  const option = text.closest('.ant-select-item-option') ?? text.parentElement!;
  fireEvent.mouseDown(option);
  fireEvent.click(option);
}

function dispatchGlobalKey(init: KeyboardEventInit) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(event);
  return event;
}

describe('NavbarSearch 导航搜索', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAppearance();
    localStorage.clear();
    useMenuStore.setState({ flatMenus: menus, activePath: '' });
    useSiteStore.setState({ config: null });
  });

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('显式 searchable=false 的菜单不出现在候选，searchable=true 的正常命中', async () => {
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );

    typeKeyword('租户');
    await waitFor(() => expect(screen.getByText('租户管理')).toBeInTheDocument());
    expect(screen.queryByText('租户关系')).not.toBeInTheDocument();
  });

  it('未标记 searchable 的隐藏菜单沿用原行为，仍参与搜索', async () => {
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );

    typeKeyword('在线');
    await waitFor(() => expect(screen.getByText('用户在线')).toBeInTheDocument());
  });

  it('Ctrl+K 与 Meta+K 阻止默认、聚焦并全选已有输入；Alt/Shift 组合不劫持', async () => {
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );
    const input = typeKeyword('用户') as HTMLInputElement;

    for (const init of [
      { key: 'k', ctrlKey: true },
      { key: 'K', metaKey: true },
    ]) {
      input.blur();
      const event = dispatchGlobalKey(init);
      expect(event.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(input);
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe('用户'.length);
    }

    for (const init of [
      { key: 'k', ctrlKey: true, altKey: true },
      { key: 'k', ctrlKey: true, shiftKey: true },
      { key: 'k' },
      { key: 'j', ctrlKey: true },
    ]) {
      input.blur();
      const event = dispatchGlobalKey(init);
      expect(event.defaultPrevented).toBe(false);
      expect(document.activeElement).not.toBe(input);
    }
  });

  it('移动视口不触发 Ctrl+K；卸载后监听器已清理', () => {
    window.matchMedia = ((query: string) =>
      ({
        matches: query === '(max-width: 991.98px)',
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }) as unknown as MediaQueryList) as typeof window.matchMedia;

    const first = render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );
    const mobileInput = screen.getByPlaceholderText('搜索菜单');
    const mobileEvent = dispatchGlobalKey({ key: 'k', ctrlKey: true });
    expect(mobileEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(mobileInput);
    first.unmount();

    window.matchMedia = originalMatchMedia;
    const second = render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );
    const input = screen.getByPlaceholderText('搜索菜单');
    second.unmount();
    const unmountedEvent = dispatchGlobalKey({ key: 'k', ctrlKey: true });
    expect(unmountedEvent.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(input);
  });

  it('选中站内菜单走 SPA 跳转，清空输入并记录最近使用', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/Admin/User" element={<div>用户列表页</div>} />
          <Route path="*" element={<div>首页</div>} />
        </Routes>
        <NavbarSearch />
      </MemoryRouter>,
    );
    const input = typeKeyword('用户');
    await selectOption('用户管理');
    await waitFor(() => expect(screen.getByText('用户列表页')).toBeInTheDocument());
    expect(input).toHaveValue('');
    expect(JSON.parse(localStorage.getItem(MENU_SEARCH_RECENT_KEY) || '[]')).toEqual(['/Admin/User']);
  });

  it('选中 newWindow 菜单调用 window.open(_blank, noopener,noreferrer) 并记录最近', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );
    const input = typeKeyword('打印');
    await selectOption('打印预览');
    await waitFor(() =>
      expect(open).toHaveBeenCalledWith('/Admin/Print', '_blank', 'noopener,noreferrer'),
    );
    expect(input).toHaveValue('');
    expect(JSON.parse(localStorage.getItem(MENU_SEARCH_RECENT_KEY) || '[]')).toEqual(['/Admin/Print']);
  });

  it('历史 ~/ 路径菜单归一后进入站内路由，最近使用保存归一地址', async () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/Admin/Legacy" element={<div>历史前缀页</div>} />
          <Route path="*" element={<div>首页</div>} />
        </Routes>
        <NavbarSearch />
      </MemoryRouter>,
    );
    typeKeyword('旧前缀');
    await selectOption('旧前缀入口');
    await waitFor(() => expect(screen.getByText('历史前缀页')).toBeInTheDocument());
    expect(JSON.parse(localStorage.getItem(MENU_SEARCH_RECENT_KEY) || '[]')).toEqual(['/Admin/Legacy']);
  });

  it('空输入聚焦展示最近使用：过滤失效与 searchable=false，并去重', async () => {
    localStorage.setItem(
      MENU_SEARCH_RECENT_KEY,
      JSON.stringify([
        '/Admin/User',
        '/Admin/UserOnline',
        '/Admin/TenantUser',
        '/missing',
        '/Admin/User',
      ]),
    );
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );
    const input = screen.getByPlaceholderText('搜索菜单');
    fireEvent.focus(input);
    expect(await screen.findByText('用户管理')).toBeInTheDocument();
    expect(screen.getByText('用户在线')).toBeInTheDocument();
    expect(screen.queryByText('租户关系')).not.toBeInTheDocument();
    expect(screen.getAllByText('最近')).toHaveLength(2);
  });

  it('无匹配时展示空态，命中标题用 mark 高亮首词', async () => {
    render(
      <MemoryRouter>
        <NavbarSearch />
      </MemoryRouter>,
    );
    typeKeyword('完全不存在');
    expect(await screen.findByText('未找到匹配的菜单')).toBeInTheDocument();

    const input = screen.getByPlaceholderText('搜索菜单');
    fireEvent.change(input, { target: { value: '用户' } });
    await screen.findByText('用户管理');
    const mark = document.querySelector('.cube-navbar-search-title mark');
    expect(mark).toHaveTextContent('用户');
  });

  it('最近搜索工具：坏 JSON 安全回退，置顶去重且最多 12 条', () => {
    localStorage.setItem(MENU_SEARCH_RECENT_KEY, '{bad json');
    expect(loadRecentSearchUrls()).toEqual([]);
    localStorage.setItem(MENU_SEARCH_RECENT_KEY, JSON.stringify({ not: 'array' }));
    expect(loadRecentSearchUrls()).toEqual([]);

    for (let i = 0; i < 14; i += 1) addRecentSearchUrl(`~/Admin/Page${i}`);
    const list = loadRecentSearchUrls();
    expect(list).toHaveLength(MAX_RECENT_MENUS);
    expect(list[0]).toBe('/Admin/Page13');
    expect(list[11]).toBe('/Admin/Page2');

    const updated = addRecentSearchUrl('/Admin/Page5');
    expect(updated).toHaveLength(MAX_RECENT_MENUS);
    expect(updated[0]).toBe('/Admin/Page5');
    expect(updated.filter((url) => url === '/Admin/Page5')).toHaveLength(1);
  });
});
