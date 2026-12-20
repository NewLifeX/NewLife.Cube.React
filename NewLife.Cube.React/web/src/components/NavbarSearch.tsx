/**
 * 导航搜索（菜单快速搜索，对齐 Vue 皮肤 SearchBar）
 *
 * - 是否显示由站点 features.menuSearch 控制，缺失（旧后端）默认显示；
 * - 支持显示名、菜单名、地址与拼音，隐藏菜单参与、searchable=false 过滤；
 * - 空输入聚焦展示最近使用（最多 8）；搜索命中优先最近使用，首词高亮；
 * - Ctrl/⌘+K 非移动端聚焦并全选；选中项按 newWindow > 外链 > 站内路由打开。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AutoComplete } from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useMenuStore, type FlatMenuItem } from '@/stores/menu';
import { useSiteStore } from '@/stores/site';
import { getRecentMenus, highlightSegments, searchMenus } from '@/utils/menuSearch';
import { openMenuTarget } from '@/utils/menuNav';
import { normalizeMenuUrl } from '@/utils/url';
import { t } from '@/i18n';
import { useReactSetting } from '@/stores/reactSetting';
import FocusClearInput from '@/components/field/FocusClearInput';

export const MENU_SEARCH_RECENT_KEY = 'cube-menu-search-recent';
export const MAX_RECENT_MENUS = 12;
export const SEARCH_NO_RESULT_TEXT = '未找到匹配的菜单';

/** 读取最近搜索 URL；坏 JSON、非数组与非字符串项都安全回退。 */
export function loadRecentSearchUrls(): string[] {
  try {
    const raw = localStorage.getItem(MENU_SEARCH_RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

/**
 * 记录最近使用 URL：置顶、去重（按归一后的路径）、最多 12 条。
 * 传入 currentUrls 时作为存储不可用/陈旧时的会话基线，读写异常仍返回内存结果。
 */
export function addRecentSearchUrl(url: string, currentUrls?: string[]): string[] {
  const normalized = normalizeMenuUrl(url?.trim() ?? '');
  const current = currentUrls ?? loadRecentSearchUrls();
  if (!normalized) return current;
  const next = [normalized, ...current.filter((item) => normalizeMenuUrl(item) !== normalized)].slice(
    0,
    MAX_RECENT_MENUS,
  );
  try {
    localStorage.setItem(MENU_SEARCH_RECENT_KEY, JSON.stringify(next));
  } catch {
    // 存储不可用时仍返回更新后的内存列表。
  }
  return next;
}

function isMobileSearchViewport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(max-width: 991.98px)').matches
  );
}

function firstToken(keyword: string): string {
  return keyword.trim().split(/\s+/)[0] ?? '';
}

function HighlightedTitle({ text, keyword }: { text: string; keyword: string }) {
  const segments = highlightSegments(text, firstToken(keyword));
  if (segments.length <= 1) {
    return (
      <span className="cube-navbar-search-title-text">
        {segments[0]?.match ? <mark>{segments[0].text}</mark> : text}
      </span>
    );
  }
  return (
    <>
      <span className="cube-navbar-search-title-text" aria-hidden="true">
        {segments.map((segment, index) =>
          segment.match ? <mark key={index}>{segment.text}</mark> : <span key={index}>{segment.text}</span>,
        )}
      </span>
      <span className="cube-navbar-search-sr">{text}</span>
    </>
  );
}

export default function NavbarSearch() {
  const navigate = useNavigate();
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const menuSearchEnabled = useSiteStore((s) => s.config?.features?.menuSearch !== false);
  const [value, setValue] = useState('');
  const [recentUrls, setRecentUrls] = useState<string[]>(loadRecentSearchUrls);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchHostRef = useRef<HTMLSpanElement>(null);
  const { inputClear } = useReactSetting();

  const results = useMemo(() => {
    if (!value.trim()) return getRecentMenus(flatMenus, recentUrls, 8);
    return searchMenus(flatMenus, value, 10, recentUrls);
  }, [flatMenus, recentUrls, value]);

  const options = useMemo(
    () =>
      results.map(({ menu, path }) => ({
        value: String(menu.id),
        label: (
          <span className="cube-navbar-search-option">
            <span className="cube-navbar-search-title">
              <HighlightedTitle text={menu.title || menu.name} keyword={value} />
              {!value.trim() && <em className="cube-navbar-search-recent-tag">最近</em>}
            </span>
            <span className="cube-navbar-search-path">{path}</span>
          </span>
        ),
      })),
    [results, value],
  );

  // Ctrl/⌘+K：仅桌面端、无 Alt/Shift 时聚焦并全选输入框，不劫持其它快捷键。
  useEffect(() => {
    if (!menuSearchEnabled) return;
    const onGlobalKeydown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'k' || isMobileSearchViewport()) return;
      const input = searchHostRef.current?.querySelector<HTMLInputElement>('input');
      if (!input) return;
      event.preventDefault();
      input.focus();
      input.select();
    };
    window.addEventListener('keydown', onGlobalKeydown);
    return () => window.removeEventListener('keydown', onGlobalKeydown);
  }, [menuSearchEnabled]);

  if (!menuSearchEnabled) return null;

  const selectResult = (menuId: string) => {
    const menu = flatMenus.find((item) => String(item.id) === menuId);
    if (!menu?.path) return;
    setRecentUrls((previous) => addRecentSearchUrl(menu.path, previous));
    openMenuTarget(menu, menu.path, navigate);
    setValue('');
    setDropdownOpen(false);
  };

  return (
    <span ref={searchHostRef} className="cube-navbar-search-host" style={{ display: 'contents' }}>
      <AutoComplete
        className="cube-navbar-search"
        options={options}
        value={value}
        open={dropdownOpen}
        onOpenChange={setDropdownOpen}
        onChange={(next) => {
          setValue(next);
          setDropdownOpen(true);
        }}
        onSelect={(menuId) => selectResult(menuId)}
        notFoundContent={
          value.trim() && options.length === 0 ? (
            <div className="cube-navbar-search-empty">{SEARCH_NO_RESULT_TEXT}</div>
          ) : null
        }
      >
        <FocusClearInput
          prefix={<SearchOutlined />}
          showClear={inputClear}
          placeholder={t('搜索菜单')}
          aria-label={t('搜索菜单')}
          autoComplete="off"
          onFocus={() => setDropdownOpen(true)}
        />
      </AutoComplete>
    </span>
  );
}
