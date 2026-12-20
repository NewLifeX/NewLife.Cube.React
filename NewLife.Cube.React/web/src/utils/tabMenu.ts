/**
 * 页签右键菜单纯逻辑（对齐最新 Vue 皮肤）
 *
 * - 菜单位置收拢到视口内，避免靠近右下角时被裁切
 * - 菜单项可用态按“目标标签”计算：固定标签不可单独关闭，但仍可对其关闭其他/全部
 */

/** 菜单与视口边缘的安全间距 */
export const TAB_MENU_GAP = 8;

/** 视口内的菜单位置 */
export interface TabMenuPoint {
  left: number;
  top: number;
}

/** 页签右键菜单动作 */
export type TabMenuAction = 'refresh' | 'close' | 'closeOthers' | 'closeAll';

/** 页签右键菜单各项是否可用 */
export interface TabMenuState {
  /** 刷新始终可用 */
  refresh: boolean;
  /** 当前标签是否可关闭 */
  close: boolean;
  /** 是否存在其他可关闭的标签 */
  closeOthers: boolean;
  /** 是否存在可关闭的标签 */
  closeAll: boolean;
}

/**
 * 将菜单位置收拢到视口内，优先保留鼠标所在位置。
 *
 * @param x 鼠标或锚点横坐标
 * @param y 鼠标或锚点纵坐标
 * @param menuWidth 菜单实际宽度
 * @param menuHeight 菜单实际高度
 * @param viewportWidth 视口宽度
 * @param viewportHeight 视口高度
 * @param gap 视口安全边距
 * @returns 不超出视口的菜单位置
 */
export function clampTabMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  gap = TAB_MENU_GAP,
): TabMenuPoint {
  const maxLeft = Math.max(gap, viewportWidth - menuWidth - gap);
  const maxTop = Math.max(gap, viewportHeight - menuHeight - gap);

  return {
    left: Math.min(Math.max(x, gap), maxLeft),
    top: Math.min(Math.max(y, gap), maxTop),
  };
}

/**
 * 计算页签右键菜单各项是否可用。
 *
 * 动作始终作用于右键目标标签：固定标签不可单独关闭，但仍可对其
 * “关闭其他”或“关闭全部”；没有可关闭目标时禁用对应菜单项。
 *
 * @param tabs 当前标签列表
 * @param id 右键目标标签 id
 * @returns 菜单各项可用状态；目标标签不存在时全部不可用
 */
export function getTabMenuState(
  tabs: ReadonlyArray<{ id: string; closable: boolean }>,
  id: string,
): TabMenuState {
  const list = tabs ?? [];
  const target = list.find((item) => item.id === id);
  if (!target) return { refresh: false, close: false, closeOthers: false, closeAll: false };

  return {
    refresh: true,
    close: target.closable,
    closeOthers: list.some((item) => item.closable && item.id !== id),
    closeAll: list.some((item) => item.closable),
  };
}
