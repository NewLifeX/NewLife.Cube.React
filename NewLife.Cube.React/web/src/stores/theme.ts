/**
 * 外观 Store：六套主题气质 × 明暗模式，以及独立的界面密度。
 *
 * - 主题偏好写入 cube-appearance-family / cube-appearance-mode；
 * - 旧 cube-react-theme 只迁移 mode，不信任其中可能存在的 family；
 * - 密度写入 cube-density，默认舒适；主题、明暗、密度互不覆盖；
 * - 本机存储不可用时只在当前会话生效，不阻断界面。
 */
import { create } from 'zustand';
import { applyDensityRoot, applyThemeRoot } from '@/themes';

/** 六套主题气质 */
export type ThemeFamily = 'qinglan' | 'qingchuan' | 'songmo' | 'mushan' | 'xuansu' | 'chapo';

/** 明暗模式 */
export type ThemeMode = 'light' | 'dark';

/** 界面密度 */
export type SkinDensity = 'comfortable' | 'compact';

export const THEME_FAMILIES: ThemeFamily[] = ['qinglan', 'qingchuan', 'songmo', 'mushan', 'xuansu', 'chapo'];
export const DEFAULT_THEME_FAMILY: ThemeFamily = 'qinglan';
export const DEFAULT_THEME_MODE: ThemeMode = 'light';
export const DEFAULT_SKIN_DENSITY: SkinDensity = 'comfortable';

/** 新外观键与旧明暗键；旧键只兼容 mode。 */
export const APPEARANCE_FAMILY_KEY = 'cube-appearance-family';
export const APPEARANCE_MODE_KEY = 'cube-appearance-mode';
export const LEGACY_THEME_KEY = 'cube-react-theme';
export const SKIN_DENSITY_KEY = 'cube-density';

/** 校验主题族名称 */
export function isThemeFamily(value: unknown): value is ThemeFamily {
  return typeof value === 'string' && (THEME_FAMILIES as string[]).includes(value);
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function persist(key: string, value: string): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // 隐私模式/禁用存储：保留本次会话的外观。
  }
}

/** 从本机读取主题族与明暗；新键优先，旧键只读取合法的 mode。 */
export function readStoredAppearance(): { family: ThemeFamily; mode: ThemeMode } {
  const storage = getStorage();
  let family: ThemeFamily = DEFAULT_THEME_FAMILY;
  let mode: ThemeMode = DEFAULT_THEME_MODE;
  if (!storage) return { family, mode };

  try {
    const savedFamily = storage.getItem(APPEARANCE_FAMILY_KEY);
    if (isThemeFamily(savedFamily)) family = savedFamily;

    const savedMode = storage.getItem(APPEARANCE_MODE_KEY);
    if (savedMode === 'light' || savedMode === 'dark') {
      mode = savedMode;
    } else if (savedMode === null) {
      const legacy = storage.getItem(LEGACY_THEME_KEY);
      if (legacy) {
        try {
          const parsed = JSON.parse(legacy) as { mode?: unknown };
          if (parsed?.mode === 'light' || parsed?.mode === 'dark') mode = parsed.mode;
        } catch {
          // 旧值损坏时回退默认明暗。
        }
      }
    }
  } catch {
    // 存储读取被拒绝时使用默认外观。
  }
  return { family, mode };
}

/** 从本机读取密度；非法值回退舒适。 */
export function readStoredDensity(): SkinDensity {
  const storage = getStorage();
  if (!storage) return DEFAULT_SKIN_DENSITY;
  try {
    return storage.getItem(SKIN_DENSITY_KEY) === 'compact' ? 'compact' : DEFAULT_SKIN_DENSITY;
  } catch {
    return DEFAULT_SKIN_DENSITY;
  }
}

interface ThemeState {
  family: ThemeFamily;
  mode: ThemeMode;
  setFamily: (family: ThemeFamily) => void;
  setMode: (mode: ThemeMode) => void;
  toggleMode: () => void;
  resetTheme: () => void;
}

const initialAppearance = readStoredAppearance();

export const useThemeStore = create<ThemeState>((set, get) => {
  const persistTheme = (family: ThemeFamily, mode: ThemeMode) => {
    persist(APPEARANCE_FAMILY_KEY, family);
    persist(APPEARANCE_MODE_KEY, mode);
  };

  return {
    family: initialAppearance.family,
    mode: initialAppearance.mode,
    setFamily: (family) => {
      if (!isThemeFamily(family)) return;
      set({ family });
      persistTheme(family, get().mode);
      applyThemeRoot(family, get().mode);
    },
    setMode: (mode) => {
      const next = mode === 'dark' ? 'dark' : 'light';
      set({ mode: next });
      persistTheme(get().family, next);
      applyThemeRoot(get().family, next);
    },
    toggleMode: () => {
      get().setMode(get().mode === 'dark' ? 'light' : 'dark');
    },
    resetTheme: () => {
      set({ family: DEFAULT_THEME_FAMILY, mode: DEFAULT_THEME_MODE });
      persistTheme(DEFAULT_THEME_FAMILY, DEFAULT_THEME_MODE);
      applyThemeRoot(DEFAULT_THEME_FAMILY, DEFAULT_THEME_MODE);
    },
  };
});

interface DensityState {
  density: SkinDensity;
  setDensity: (density: SkinDensity) => void;
  resetDensity: () => void;
}

export const useDensityStore = create<DensityState>((set) => ({
  density: readStoredDensity(),
  setDensity: (density) => {
    const next: SkinDensity = density === 'compact' ? 'compact' : 'comfortable';
    set({ density: next });
    persist(SKIN_DENSITY_KEY, next);
    applyDensityRoot(next);
  },
  resetDensity: () => {
    set({ density: DEFAULT_SKIN_DENSITY });
    persist(SKIN_DENSITY_KEY, DEFAULT_SKIN_DENSITY);
    applyDensityRoot(DEFAULT_SKIN_DENSITY);
  },
}));

/** 应用启动时调用：在 React 首帧前同步根属性与表格变量。 */
export function initAppearance(): void {
  const { family, mode } = useThemeStore.getState();
  const { density } = useDensityStore.getState();
  applyThemeRoot(family, mode);
  applyDensityRoot(density);
  persist(APPEARANCE_FAMILY_KEY, family);
  persist(APPEARANCE_MODE_KEY, mode);
  persist(SKIN_DENSITY_KEY, density);
}

/** 外观抽屉“恢复默认”：清岚 + 浅色 + 舒适。 */
export function resetAppearance(): void {
  useThemeStore.getState().resetTheme();
  useDensityStore.getState().resetDensity();
}

export default useThemeStore;
