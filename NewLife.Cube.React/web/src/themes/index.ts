/**
 * 六套主题气质 × 浅深色的静态令牌与 AntD 主题配置。
 *
 * CSS 在模块顶部全部静态导入，避免首屏主题异步加载造成闪烁；
 * JS 同一份色板同步根属性、表格冻结列变量与 AntD 算法/token。
 */
import { theme as antdTheme, type ThemeConfig } from 'antd';
import type { SkinDensity, ThemeFamily, ThemeMode } from '@/stores/theme';
import './base.css';
import './qinglan.css';
import './qingchuan.css';
import './songmo.css';
import './mushan.css';
import './xuansu.css';
import './chapo.css';
import './previews.css';
import './density.css';

/** 每套主题在浅/深色下的完整语义色板 */
export interface ThemePalette {
  primary: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  bgPage: string;
  container: string;
  elevated: string;
  fillLight: string;
  border: string;
  borderLight: string;
  borderDark: string;
  text: string;
  textRegular: string;
  textSecondary: string;
  textPlaceholder: string;
  sidebarBg: string;
  navBg: string;
  navBorder: string;
  sidebarBorder: string;
  rowHover: string;
}

/** 六族 × 两模式色板（与 themes/*.css 中的种子变量一一对应） */
export const THEME_PALETTES: Record<ThemeFamily, Record<ThemeMode, ThemePalette>> = {
  qinglan: {
    light: {
      primary: '#2C5FA8', success: '#1F7353', warning: '#8B5B12', danger: '#B43C3B', info: '#266C82',
      bgPage: '#F3F6F5', container: '#FFFFFF', elevated: '#FFFFFF', fillLight: '#F7FAF9',
      border: '#E2EAE8', borderLight: '#EDF2F0', borderDark: '#D2DEDA',
      text: '#17292C', textRegular: '#354B50', textSecondary: '#586D72', textPlaceholder: '#5E7378',
      sidebarBg: '#FAFCFB', navBg: '#FCFDFD', navBorder: '#EDF2F0', sidebarBorder: '#EDF2F0', rowHover: '#F8FBFA',
    },
    dark: {
      primary: '#70AAFA', success: '#70C49E', warning: '#E2B361', danger: '#EF8E88', info: '#77BED5',
      bgPage: '#0E161A', container: '#141F24', elevated: '#141F24', fillLight: '#19272D',
      border: '#24353C', borderLight: '#1C2B31', borderDark: '#31474F',
      text: '#E9F1F0', textRegular: '#C2D4D5', textSecondary: '#90A7AB', textPlaceholder: '#80989E',
      sidebarBg: '#101A1F', navBg: '#111B20', navBorder: '#1C2B31', sidebarBorder: '#1C2B31', rowHover: '#18272D',
    },
  },
  qingchuan: {
    light: {
      primary: '#2563EB', success: '#1D7653', warning: '#8B5B12', danger: '#B83D40', info: '#246E93',
      bgPage: '#F4F7FC', container: '#FFFFFF', elevated: '#FFFFFF', fillLight: '#F7FAFD',
      border: '#E3EAF4', borderLight: '#ECF2F9', borderDark: '#CFDBEC',
      text: '#18243B', textRegular: '#3F506A', textSecondary: '#566B87', textPlaceholder: '#5F738E',
      sidebarBg: '#FBFCFE', navBg: '#FDFEFF', navBorder: '#ECF2F9', sidebarBorder: '#ECF2F9', rowHover: '#F8FBFF',
    },
    dark: {
      primary: '#86B3FF', success: '#73CCA4', warning: '#E6B765', danger: '#F29490', info: '#7AC2DC',
      bgPage: '#0D1522', container: '#162233', elevated: '#162233', fillLight: '#1C2A3E',
      border: '#24354D', borderLight: '#1B2D44', borderDark: '#324A68',
      text: '#EBF2FC', textRegular: '#C3D2E7', textSecondary: '#99B0CE', textPlaceholder: '#859EBC',
      sidebarBg: '#101927', navBg: '#111B2B', navBorder: '#1B2D44', sidebarBorder: '#1B2D44', rowHover: '#18283D',
    },
  },
  songmo: {
    light: {
      primary: '#2D6354', success: '#3D773B', warning: '#845A18', danger: '#A63D33', info: '#2E6372',
      bgPage: '#F3F0E8', container: '#FFFDF8', elevated: '#FFFDF8', fillLight: '#F9F5EC',
      border: '#E7DFD0', borderLight: '#EEE7DA', borderDark: '#D7CCB9',
      text: '#292A24', textRegular: '#484A41', textSecondary: '#655C4E', textPlaceholder: '#6C6355',
      sidebarBg: '#FAF7EF', navBg: '#FDFBF5', navBorder: '#EEE7DA', sidebarBorder: '#EEE7DA', rowHover: '#FBF8F1',
    },
    dark: {
      primary: '#7EBCA1', success: '#9BC77E', warning: '#E1B568', danger: '#EC9387', info: '#87BDC5',
      bgPage: '#141510', container: '#1B1C17', elevated: '#1B1C17', fillLight: '#22231C',
      border: '#34342B', borderLight: '#282820', borderDark: '#49473A',
      text: '#F0EADC', textRegular: '#CFC8B8', textSecondary: '#B4AD9B', textPlaceholder: '#9A9281',
      sidebarBg: '#171813', navBg: '#181913', navBorder: '#282820', sidebarBorder: '#282820', rowHover: '#22231C',
    },
  },
  mushan: {
    light: {
      primary: '#5B4BB5', success: '#227555', warning: '#895B14', danger: '#B23C51', info: '#2D6C9A',
      bgPage: '#F4F1F9', container: '#FFFFFF', elevated: '#FFFFFF', fillLight: '#F7F4FC',
      border: '#E5DEF1', borderLight: '#EDE7F6', borderDark: '#D1C7E6',
      text: '#241F35', textRegular: '#483F61', textSecondary: '#5E557A', textPlaceholder: '#675E84',
      sidebarBg: '#FAF8FE', navBg: '#FCFBFE', navBorder: '#EDE7F6', sidebarBorder: '#EDE7F6', rowHover: '#FAF8FE',
    },
    dark: {
      primary: '#BBA9F7', success: '#84CEAA', warning: '#E6BB74', danger: '#F29AA8', info: '#84BBDD',
      bgPage: '#120F1B', container: '#1A1627', elevated: '#1A1627', fillLight: '#211C31',
      border: '#322B48', borderLight: '#261F38', borderDark: '#483D63',
      text: '#F0ECF9', textRegular: '#D0C7E3', textSecondary: '#B0A5C9', textPlaceholder: '#9B91B2',
      sidebarBg: '#16121F', navBg: '#171321', navBorder: '#261F38', sidebarBorder: '#261F38', rowHover: '#1C1829',
    },
  },
  xuansu: {
    light: {
      primary: '#1F1F1D', success: '#1E7353', warning: '#865C15', danger: '#B23831', info: '#376A7D',
      bgPage: '#F4F4F2', container: '#FFFFFF', elevated: '#FFFFFF', fillLight: '#F8F8F6',
      border: '#E6E6E1', borderLight: '#EDEDE8', borderDark: '#D2D2CB',
      text: '#181816', textRegular: '#43433E', textSecondary: '#595952', textPlaceholder: '#606059',
      sidebarBg: '#FBFBF9', navBg: '#FDFDFB', navBorder: '#EDEDE8', sidebarBorder: '#EDEDE8', rowHover: '#FAFAF8',
    },
    dark: {
      primary: '#EDEDE9', success: '#7FC7A1', warning: '#E1B86D', danger: '#EF9484', info: '#83BDCB',
      bgPage: '#0E0E0E', container: '#181817', elevated: '#181817', fillLight: '#1F1F1E',
      border: '#30302C', borderLight: '#252522', borderDark: '#484840',
      text: '#EFEFEA', textRegular: '#CFCFC8', textSecondary: '#B4B4AC', textPlaceholder: '#A5A59D',
      sidebarBg: '#121212', navBg: '#131312', navBorder: '#252522', sidebarBorder: '#252522', rowHover: '#1F1F1C',
    },
  },
  chapo: {
    light: {
      primary: '#7F532F', success: '#397142', warning: '#7D6500', danger: '#B24235', info: '#2F6E7A',
      bgPage: '#F5F0E7', container: '#FFFDF8', elevated: '#FFFDF8', fillLight: '#FAF4EA',
      border: '#E8DDCC', borderLight: '#EFE5D6', borderDark: '#D6C5AF',
      text: '#2B2116', textRegular: '#514333', textSecondary: '#6B5B48', textPlaceholder: '#736350',
      sidebarBg: '#FAF6EE', navBg: '#FDFAF4', navBorder: '#EFE5D6', sidebarBorder: '#EFE5D6', rowHover: '#FDF8F0',
    },
    dark: {
      primary: '#D3AD70', success: '#91C78B', warning: '#D9BE68', danger: '#F09483', info: '#88BEC5',
      bgPage: '#14100A', container: '#1C1710', elevated: '#1C1710', fillLight: '#241E15',
      border: '#3A3022', borderLight: '#2C2419', borderDark: '#514330',
      text: '#F4EBDD', textRegular: '#D7C8B1', textSecondary: '#B8A68B', textPlaceholder: '#A7967D',
      sidebarBg: '#17130C', navBg: '#18140D', navBorder: '#2C2419', sidebarBorder: '#2C2419', rowHover: '#231E14',
    },
  },
};

/** 取合法色板，未知值回退清岚浅色。 */
export function getThemePalette(family: ThemeFamily, mode: ThemeMode): ThemePalette {
  return THEME_PALETTES[family]?.[mode] ?? THEME_PALETTES.qinglan.light;
}

/** 界面密度对应的 AntD 控件尺寸。 */
export function getDensityComponentSize(density: SkinDensity): 'small' | 'middle' {
  return density === 'compact' ? 'small' : 'middle';
}

/** 将主题、明暗与密度解析为 AntD ThemeConfig（含算法与控件高度）。 */
export function buildThemeConfig(family: ThemeFamily, mode: ThemeMode, density: SkinDensity): ThemeConfig;
/** 兼容旧签名：仅传明暗时使用清岚与舒适密度。 */
export function buildThemeConfig(mode: ThemeMode): ThemeConfig;
export function buildThemeConfig(
  familyOrMode: ThemeFamily | ThemeMode,
  modeOrDensity?: ThemeMode | SkinDensity,
  densityArg?: SkinDensity,
): ThemeConfig {
  const legacyMode = familyOrMode === 'light' || familyOrMode === 'dark';
  const family: ThemeFamily = legacyMode ? 'qinglan' : familyOrMode;
  const mode: ThemeMode = legacyMode ? familyOrMode : modeOrDensity === 'dark' ? 'dark' : 'light';
  const density: SkinDensity = legacyMode
    ? 'comfortable'
    : densityArg === 'compact' || modeOrDensity === 'compact'
      ? 'compact'
      : 'comfortable';
  const p = getThemePalette(family, mode);
  const compact = density === 'compact';

  return {
    algorithm: mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: p.primary,
      colorInfo: p.info,
      colorSuccess: p.success,
      colorWarning: p.warning,
      colorError: p.danger,
      colorLink: p.primary,
      colorLinkHover: p.primary,
      colorTextLightSolid: mode === 'dark' ? '#071A27' : '#FFFFFF',
      colorBgLayout: p.bgPage,
      colorBgContainer: p.container,
      colorBgElevated: p.elevated,
      colorBorder: p.border,
      colorBorderSecondary: p.borderLight,
      colorText: p.text,
      colorTextSecondary: p.textSecondary,
      colorTextTertiary: p.textPlaceholder,
      colorTextQuaternary: p.textPlaceholder,
      controlHeight: compact ? 28 : 36,
      controlHeightSM: compact ? 24 : 28,
      controlHeightLG: compact ? 36 : 44,
    },
    components: {
      Layout: {
        siderBg: p.sidebarBg,
        headerBg: p.navBg,
        bodyBg: p.bgPage,
        footerBg: p.bgPage,
        headerColor: p.text,
      },
      Menu: {
        itemBg: p.sidebarBg,
        subMenuItemBg: p.sidebarBg,
        popupBg: p.elevated,
        itemColor: p.textRegular,
        itemHoverColor: p.text,
        itemHoverBg: p.fillLight,
        itemSelectedBg: p.fillLight,
        itemSelectedColor: p.primary,
        subMenuItemSelectedColor: p.primary,
        itemActiveBg: p.fillLight,
        groupTitleColor: p.textSecondary,
        itemDisabledColor: p.textPlaceholder,
      },
      Table: {
        headerBg: p.fillLight,
        headerColor: p.text,
        rowHoverBg: p.rowHover,
        borderColor: p.borderLight,
        headerSplitColor: p.borderLight,
        cellPaddingBlock: compact ? 10 : 16,
        cellPaddingBlockMD: compact ? 10 : 16,
        cellPaddingBlockSM: compact ? 10 : 8,
      },
    },
  };
}

/** 注入表格冻结列不透明背景变量（随主题族与明暗切换）。 */
export function applyTableCellCssVars(familyOrMode: ThemeFamily | ThemeMode, modeArg?: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const legacyMode = familyOrMode === 'light' || familyOrMode === 'dark';
  const family: ThemeFamily = legacyMode ? 'qinglan' : familyOrMode;
  const mode: ThemeMode = legacyMode ? familyOrMode : modeArg === 'dark' ? 'dark' : 'light';
  const p = getThemePalette(family, mode);
  const root = document.documentElement;
  root.style.setProperty('--cube-table-header-bg', p.fillLight);
  root.style.setProperty('--cube-table-row-hover-bg', p.rowHover);
  root.style.setProperty('--cube-table-striped-bg', p.fillLight);
}

/** 同步主题根属性、浏览器配色与表格冻结列变量。 */
export function applyThemeRoot(family: ThemeFamily, mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', family);
  root.classList.toggle('dark', mode === 'dark');
  root.style.colorScheme = mode;
  root.dataset.cubeMode = mode;
  if (document.body) document.body.dataset.cubeMode = mode;
  applyTableCellCssVars(family, mode);
}

/** 同步密度根属性与旧表格密度契约。 */
export function applyDensityRoot(density: SkinDensity): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const normalized: SkinDensity = density === 'compact' ? 'compact' : 'comfortable';
  root.setAttribute('data-skin-density', normalized);
  root.dataset.cubeDensity = normalized === 'compact' ? 'compact' : 'medium';
}
