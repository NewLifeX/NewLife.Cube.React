/**
 * 外观抽屉的本地中文文案。
 *
 * 本批任务不改 i18n 词条；这些是新增界面文案集中位置，后续如需国际化可直接替换为 t key。
 */
import type { SkinDensity, ThemeFamily, ThemeMode } from '@/stores/theme';

export const APPEARANCE_TEXT = {
  trigger: '外观',
  title: '让界面适合此刻的你',
  subtitle: '选择一种界面气质与明暗模式，偏好将保存在当前设备。',
  theme: '主题气质',
  themeHint: '6 套完整气质 · 仅保存本机',
  recommended: '推荐',
  mode: '显示模式',
  modeHint: '随气质自动适配',
  density: '界面密度',
  densityHint: '随时可切换',
  light: '浅色',
  lightDesc: '明亮清晰，白天首选',
  dark: '深色',
  darkDesc: '降低亮度，夜间专注',
  densityComfortable: '舒适',
  densityComfortableDesc: '行高 54 px · 适合大多数场景',
  densityCompact: '紧凑',
  densityCompactDesc: '行高 42 px · 一屏查看更多',
  note: '主题只改变颜色、表面与插画色调，六套气质共用同一套布局和组件位置；主题、明暗、密度只保存在当前浏览器，不覆盖管理员的站点设置。',
  current: '当前',
  reset: '恢复默认',
  close: '关闭外观设置',
} as const;

export interface AppearanceFamilyOption {
  id: ThemeFamily;
  label: string;
  description: string;
  icon: string;
  recommended: boolean;
}

/** 六套主题家族卡片元数据（名称/描述取自 Vue 生产词条，中文常量避免本批改 i18n）。 */
export const APPEARANCE_FAMILIES: AppearanceFamilyOption[] = [
  { id: 'qinglan', label: '清岚', description: '月白 · 黛蓝', icon: '◐', recommended: true },
  { id: 'qingchuan', label: '晴川', description: '晴空 · 清蓝', icon: '◑', recommended: false },
  { id: 'songmo', label: '松墨', description: '宣纸 · 松绿', icon: '❖', recommended: false },
  { id: 'mushan', label: '暮山', description: '雾紫 · 靛青', icon: '◈', recommended: false },
  { id: 'xuansu', label: '玄素', description: '纸白 · 墨黑', icon: '◒', recommended: false },
  { id: 'chapo', label: '茶珀', description: '暖纸 · 茶金', icon: '◍', recommended: false },
];

export const APPEARANCE_MODES: { id: ThemeMode; label: string; description: string }[] = [
  { id: 'light', label: APPEARANCE_TEXT.light, description: APPEARANCE_TEXT.lightDesc },
  { id: 'dark', label: APPEARANCE_TEXT.dark, description: APPEARANCE_TEXT.darkDesc },
];

export const APPEARANCE_DENSITIES: { id: SkinDensity; label: string; description: string; rows: number[] }[] = [
  {
    id: 'comfortable',
    label: APPEARANCE_TEXT.densityComfortable,
    description: APPEARANCE_TEXT.densityComfortableDesc,
    rows: [6, 13, 20],
  },
  {
    id: 'compact',
    label: APPEARANCE_TEXT.densityCompact,
    description: APPEARANCE_TEXT.densityCompactDesc,
    rows: [8, 12, 16],
  },
];
