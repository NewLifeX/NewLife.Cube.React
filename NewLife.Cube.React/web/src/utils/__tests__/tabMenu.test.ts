/**
 * 页签右键菜单纯逻辑：位置收拢与目标标签可用态。
 */
import { describe, expect, it } from 'vitest';
import { clampTabMenuPosition, getTabMenuState } from '@/utils/tabMenu';

const home = { id: '/', closable: false };
const user = { id: '/Admin/User', closable: true };
const log = { id: '/Admin/Log', closable: true };

describe('clampTabMenuPosition', () => {
  it('靠近右下角时回收到视口内', () => {
    expect(clampTabMenuPosition(1010, 790, 160, 170, 1024, 768)).toEqual({ left: 856, top: 590 });
  });

  it('常规位置保持鼠标坐标', () => {
    expect(clampTabMenuPosition(40, 50, 160, 170, 1024, 768)).toEqual({ left: 40, top: 50 });
  });
});

describe('getTabMenuState', () => {
  it('固定首页可刷新和关闭其他，关闭当前置灰', () => {
    expect(getTabMenuState([home, user, log], '/')).toEqual({
      refresh: true,
      close: false,
      closeOthers: true,
      closeAll: true,
    });
  });

  it('仅剩首页时关闭类菜单全部置灰', () => {
    expect(getTabMenuState([home], '/')).toEqual({
      refresh: true,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });

  it('只有一个可关闭目标时，该目标没有“关闭其他”对象', () => {
    expect(getTabMenuState([home, user], '/Admin/User')).toEqual({
      refresh: true,
      close: true,
      closeOthers: false,
      closeAll: true,
    });
  });

  it('目标标签不存在时全部不可用', () => {
    expect(getTabMenuState([home, user], '/missing')).toEqual({
      refresh: false,
      close: false,
      closeOthers: false,
      closeAll: false,
    });
  });
});
