/**
 * 六套主题 × 浅深、密度、持久化与首帧根属性测试。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { theme as antdTheme } from 'antd';
import {
  APPEARANCE_FAMILY_KEY,
  APPEARANCE_MODE_KEY,
  DEFAULT_SKIN_DENSITY,
  DEFAULT_THEME_FAMILY,
  DEFAULT_THEME_MODE,
  LEGACY_THEME_KEY,
  SKIN_DENSITY_KEY,
  THEME_FAMILIES,
  initAppearance,
  readStoredAppearance,
  readStoredDensity,
  resetAppearance,
  useDensityStore,
  useThemeStore,
  type ThemeFamily,
  type ThemeMode,
} from '@/stores/theme';
import { THEME_PALETTES, buildThemeConfig, getDensityComponentSize } from '@/themes';

function root() {
  return document.documentElement;
}

describe('外观偏好（六族 × 浅深 × 密度）', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAppearance();
    localStorage.clear();
    root().removeAttribute('data-theme');
    root().classList.remove('dark');
    root().removeAttribute('data-skin-density');
    root().removeAttribute('data-cube-density');
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('默认清岚浅色与舒适密度', () => {
    expect(DEFAULT_THEME_FAMILY).toBe('qinglan');
    expect(DEFAULT_THEME_MODE).toBe('light');
    expect(DEFAULT_SKIN_DENSITY).toBe('comfortable');
    expect(useThemeStore.getState().family).toBe('qinglan');
    expect(useThemeStore.getState().mode).toBe('light');
    expect(useDensityStore.getState().density).toBe('comfortable');
    const cfg = buildThemeConfig('qinglan', 'light', 'comfortable');
    expect(cfg.token?.colorPrimary).toBe(THEME_PALETTES.qinglan.light.primary);
    expect(cfg.algorithm).toBe(antdTheme.defaultAlgorithm);
    expect(getDensityComponentSize('comfortable')).toBe('middle');
  });

  it.each(THEME_FAMILIES)('主题族 %s 的浅色与深色联动根属性、AntD 算法及令牌', (family) => {
    for (const mode of ['light', 'dark'] as ThemeMode[]) {
      useThemeStore.getState().setFamily(family);
      useThemeStore.getState().setMode(mode);
      const palette = THEME_PALETTES[family][mode];
      expect(root().getAttribute('data-theme')).toBe(family);
      expect(root().classList.contains('dark')).toBe(mode === 'dark');
      expect(root().style.colorScheme).toBe(mode);
      expect(document.body.dataset.cubeMode).toBe(mode);
      expect(localStorage.getItem(APPEARANCE_FAMILY_KEY)).toBe(family);
      expect(localStorage.getItem(APPEARANCE_MODE_KEY)).toBe(mode);

      const cfg = buildThemeConfig(family, mode, 'comfortable');
      expect(cfg.algorithm).toBe(mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm);
      expect(cfg.token?.colorPrimary).toBe(palette.primary);
      expect(cfg.token?.colorSuccess).toBe(palette.success);
      expect(cfg.token?.colorWarning).toBe(palette.warning);
      expect(cfg.token?.colorError).toBe(palette.danger);
      expect(cfg.token?.colorInfo).toBe(palette.info);
      expect(cfg.token?.colorBgLayout).toBe(palette.bgPage);
      expect(cfg.token?.colorBgContainer).toBe(palette.container);
      expect(cfg.token?.colorText).toBe(palette.text);
      expect(cfg.components?.Layout?.siderBg).toBe(palette.sidebarBg);
      expect(cfg.components?.Layout?.headerBg).toBe(palette.navBg);
      expect(cfg.components?.Table?.headerBg).toBe(palette.fillLight);
      expect(root().style.getPropertyValue('--cube-table-header-bg').toLowerCase()).toBe(
        palette.fillLight.toLowerCase(),
      );
      expect(root().style.getPropertyValue('--cube-table-row-hover-bg').toLowerCase()).toBe(
        palette.rowHover.toLowerCase(),
      );
    }
  });

  it('六套主题主色互不相同，确保不是单主题换名', () => {
    const primaries = THEME_FAMILIES.map((family) => THEME_PALETTES[family].light.primary);
    expect(new Set(primaries).size).toBe(6);
  });

  it('非法本地值回退默认；旧 cube-react-theme 只迁移 mode，忽略其中 family', async () => {
    localStorage.setItem(APPEARANCE_FAMILY_KEY, 'not-a-family');
    localStorage.setItem(APPEARANCE_MODE_KEY, 'sepia');
    localStorage.setItem(SKIN_DENSITY_KEY, 'huge');
    expect(readStoredAppearance()).toEqual({ family: 'qinglan', mode: 'light' });
    expect(readStoredDensity()).toBe('comfortable');

    localStorage.clear();
    localStorage.setItem(LEGACY_THEME_KEY, JSON.stringify({ family: 'chapo', mode: 'dark' }));
    expect(readStoredAppearance()).toEqual({ family: 'qinglan', mode: 'dark' });
    expect(localStorage.getItem(APPEARANCE_FAMILY_KEY)).toBeNull();

    vi.resetModules();
    const mod = await import('@/stores/theme');
    expect(mod.useThemeStore.getState()).toMatchObject({ family: 'qinglan', mode: 'dark' });
    mod.initAppearance();
    expect(localStorage.getItem(APPEARANCE_FAMILY_KEY)).toBe('qinglan');
    expect(localStorage.getItem(APPEARANCE_MODE_KEY)).toBe('dark');
  });

  it('新明暗键存在时优先于旧键', () => {
    localStorage.setItem(APPEARANCE_MODE_KEY, 'light');
    localStorage.setItem(LEGACY_THEME_KEY, JSON.stringify({ family: 'mushan', mode: 'dark' }));
    expect(readStoredAppearance()).toEqual({ family: 'qinglan', mode: 'light' });
  });

  it('密度独立持久化并同步 data-skin-density / data-cube-density，切主题不改密度', () => {
    useDensityStore.getState().setDensity('compact');
    expect(useDensityStore.getState().density).toBe('compact');
    expect(root().getAttribute('data-skin-density')).toBe('compact');
    expect(root().getAttribute('data-cube-density')).toBe('compact');
    expect(localStorage.getItem(SKIN_DENSITY_KEY)).toBe('compact');

    useThemeStore.getState().setFamily('mushan');
    useThemeStore.getState().setMode('dark');
    expect(useDensityStore.getState().density).toBe('compact');
    expect(root().getAttribute('data-skin-density')).toBe('compact');

    useDensityStore.getState().setDensity('comfortable');
    expect(useThemeStore.getState().family).toBe('mushan');
    expect(useThemeStore.getState().mode).toBe('dark');
    expect(root().getAttribute('data-skin-density')).toBe('comfortable');
    expect(root().getAttribute('data-cube-density')).toBe('medium');
  });

  it('紧凑时 AntD 控件与表格 cellPaddingBlock 小于舒适，算法随明暗切换', () => {
    const comfortable = buildThemeConfig('qinglan', 'light', 'comfortable');
    const compact = buildThemeConfig('qinglan', 'dark', 'compact');
    const comfortableHeight = comfortable.token?.controlHeight ?? Number.MAX_SAFE_INTEGER;
    const comfortableSmall = comfortable.token?.controlHeightSM ?? Number.MAX_SAFE_INTEGER;
    const comfortablePadding = comfortable.components?.Table?.cellPaddingBlock ?? Number.MAX_SAFE_INTEGER;
    expect(compact.token?.controlHeight ?? Number.MAX_SAFE_INTEGER).toBeLessThan(comfortableHeight);
    expect(compact.token?.controlHeightSM ?? Number.MAX_SAFE_INTEGER).toBeLessThan(comfortableSmall);
    expect(compact.components?.Table?.cellPaddingBlock ?? Number.MAX_SAFE_INTEGER).toBeLessThan(
      comfortablePadding,
    );
    expect(getDensityComponentSize('compact')).toBe('small');
    expect(getDensityComponentSize('comfortable')).toBe('middle');
    expect(compact.algorithm).toBe(antdTheme.darkAlgorithm);
    expect(comfortable.algorithm).toBe(antdTheme.defaultAlgorithm);
  });

  it('恢复默认清岚 + 浅色 + 舒适并回写本机偏好', () => {
    useThemeStore.getState().setFamily('chapo');
    useThemeStore.getState().setMode('dark');
    useDensityStore.getState().setDensity('compact');
    resetAppearance();
    expect(useThemeStore.getState()).toMatchObject({ family: 'qinglan', mode: 'light' });
    expect(useDensityStore.getState().density).toBe('comfortable');
    expect(root().getAttribute('data-theme')).toBe('qinglan');
    expect(root().classList.contains('dark')).toBe(false);
    expect(root().getAttribute('data-skin-density')).toBe('comfortable');
    expect(localStorage.getItem(APPEARANCE_FAMILY_KEY)).toBe('qinglan');
    expect(localStorage.getItem(APPEARANCE_MODE_KEY)).toBe('light');
    expect(localStorage.getItem(SKIN_DENSITY_KEY)).toBe('comfortable');
  });

  it('initAppearance 可为首帧同步根属性并写入默认键', () => {
    useThemeStore.setState({ family: 'songmo', mode: 'dark' });
    useDensityStore.setState({ density: 'compact' });
    root().setAttribute('data-theme', 'chapo');
    root().classList.add('dark');
    root().setAttribute('data-skin-density', 'comfortable');
    initAppearance();
    expect(root().getAttribute('data-theme')).toBe('songmo');
    expect(root().classList.contains('dark')).toBe(true);
    expect(root().getAttribute('data-skin-density')).toBe('compact');
    expect(root().getAttribute('data-cube-density')).toBe('compact');
    expect(localStorage.getItem(APPEARANCE_FAMILY_KEY)).toBe('songmo');
    expect(localStorage.getItem(APPEARANCE_MODE_KEY)).toBe('dark');
    expect(localStorage.getItem(SKIN_DENSITY_KEY)).toBe('compact');
  });

  it('非法 setFamily 被忽略；存储禁用时查询与切换不崩', () => {
    const before = useThemeStore.getState().family;
    useThemeStore.getState().setFamily('bogus' as ThemeFamily);
    expect(useThemeStore.getState().family).toBe(before);

    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });
    expect(readStoredAppearance()).toEqual({ family: 'qinglan', mode: 'light' });
    expect(readStoredDensity()).toBe('comfortable');
    expect(() => useThemeStore.getState().setFamily('mushan')).not.toThrow();
    expect(() => useThemeStore.getState().setMode('dark')).not.toThrow();
    expect(() => useThemeStore.getState().toggleMode()).not.toThrow();
    expect(() => useDensityStore.getState().setDensity('compact')).not.toThrow();
    expect(() => initAppearance()).not.toThrow();
    expect(root().getAttribute('data-theme')).toBe('mushan');
  });
});
