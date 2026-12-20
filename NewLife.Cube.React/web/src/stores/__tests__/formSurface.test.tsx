import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import {
  FORM_SURFACE_KEY,
  getFormSurface,
  normalizeFormSurface,
  setAndPersist,
  setFormSurface,
  useFormSurface,
} from '../formSurface';

function Probe() {
  return <span data-testid="surface-probe">{useFormSurface()}</span>;
}

describe('formSurface 本地表单打开方式 store', () => {
  beforeEach(() => {
    localStorage.removeItem(FORM_SURFACE_KEY);
    setFormSurface('drawer');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    setFormSurface('drawer');
  });

  it('只认精确 modal；缺省、drawer、非法值、JSON 旧格式均回退 drawer', () => {
    expect(normalizeFormSurface(undefined)).toBe('drawer');
    expect(normalizeFormSurface('drawer')).toBe('drawer');
    expect(normalizeFormSurface('modal')).toBe('modal');
    expect(normalizeFormSurface('MODAL')).toBe('drawer');
    expect(normalizeFormSurface('popup')).toBe('drawer');
    expect(normalizeFormSurface('"modal"')).toBe('drawer');
  });

  it('模块初始化读取已保存的 modal', async () => {
    localStorage.setItem(FORM_SURFACE_KEY, 'modal');
    vi.resetModules();
    const fresh = await import('../formSurface');
    expect(fresh.getFormSurface()).toBe('modal');
  });

  it('localStorage.getItem 抛错时初始化回退 drawer', async () => {
    vi.resetModules();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    const fresh = await import('../formSurface');
    expect(fresh.getFormSurface()).toBe('drawer');
  });

  it('setAndPersist 同时更新模块状态、localStorage 与订阅组件', () => {
    render(<Probe />);
    expect(screen.getByTestId('surface-probe')).toHaveTextContent('drawer');
    act(() => {
      expect(setAndPersist('modal')).toBe('modal');
    });
    expect(screen.getByTestId('surface-probe')).toHaveTextContent('modal');
    expect(getFormSurface()).toBe('modal');
    expect(localStorage.getItem(FORM_SURFACE_KEY)).toBe('modal');
  });

  it('setter 收到非法值时归一为 drawer 并写入存储', () => {
    setAndPersist('modal');
    expect(setAndPersist('bogus')).toBe('drawer');
    expect(getFormSurface()).toBe('drawer');
    expect(localStorage.getItem(FORM_SURFACE_KEY)).toBe('drawer');
  });

  it('localStorage.setItem 抛错时仍更新内存值与会话内订阅', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota exceeded');
    });
    render(<Probe />);
    act(() => {
      expect(setAndPersist('modal')).toBe('modal');
    });
    expect(screen.getByTestId('surface-probe')).toHaveTextContent('modal');
    expect(getFormSurface()).toBe('modal');
  });
});
