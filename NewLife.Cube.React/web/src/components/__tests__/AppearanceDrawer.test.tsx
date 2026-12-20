/**
 * 外观抽屉交互测试：六族卡片、浅深、密度、aria-pressed、重置与 Esc/关闭。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import AppearanceDrawer from '@/components/appearance/AppearanceDrawer';
import {
  APPEARANCE_FAMILY_KEY,
  APPEARANCE_MODE_KEY,
  SKIN_DENSITY_KEY,
  resetAppearance,
  useThemeStore,
  useDensityStore,
} from '@/stores/theme';

describe('AppearanceDrawer 外观抽屉', () => {
  beforeEach(() => {
    localStorage.clear();
    resetAppearance();
    localStorage.clear();
  });

  it('展示六族卡片，默认清岚/浅色/舒适，三项 aria-pressed 正确', async () => {
    render(<AppearanceDrawer open onClose={vi.fn()} />);
    await screen.findByTestId('appearance-drawer');
    expect(document.querySelectorAll('[data-testid^="theme-"]')).toHaveLength(6);
    expect(screen.getByTestId('theme-qinglan')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('theme-qingchuan')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('mode-light')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mode-dark')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('density-comfortable')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('density-compact')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('appearance-current')).toHaveTextContent('清岚 · 浅色 · 舒适');
    expect(screen.getByText('让界面适合此刻的你')).toBeInTheDocument();
  });

  it('点击主题 + 明暗 + 密度立即更新根属性、本机偏好和当前摘要', async () => {
    render(<AppearanceDrawer open onClose={vi.fn()} />);
    await screen.findByTestId('appearance-drawer');

    fireEvent.click(screen.getByTestId('theme-mushan'));
    expect(screen.getByTestId('theme-mushan')).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('mushan');
    expect(localStorage.getItem(APPEARANCE_FAMILY_KEY)).toBe('mushan');
    expect(useThemeStore.getState().family).toBe('mushan');

    fireEvent.click(screen.getByTestId('mode-dark'));
    expect(screen.getByTestId('mode-dark')).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem(APPEARANCE_MODE_KEY)).toBe('dark');

    fireEvent.click(screen.getByTestId('density-compact'));
    expect(screen.getByTestId('density-compact')).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.getAttribute('data-skin-density')).toBe('compact');
    expect(document.documentElement.getAttribute('data-cube-density')).toBe('compact');
    expect(localStorage.getItem(SKIN_DENSITY_KEY)).toBe('compact');
    expect(useThemeStore.getState().family).toBe('mushan');
    expect(useDensityStore.getState().density).toBe('compact');
    expect(screen.getByTestId('appearance-current')).toHaveTextContent('暮山 · 深色 · 紧凑');
  });

  it('恢复默认清岚/浅色/舒适并回写三个本机键', async () => {
    render(<AppearanceDrawer open onClose={vi.fn()} />);
    await screen.findByTestId('appearance-drawer');
    fireEvent.click(screen.getByTestId('theme-chapo'));
    fireEvent.click(screen.getByTestId('mode-dark'));
    fireEvent.click(screen.getByTestId('density-compact'));
    fireEvent.click(screen.getByTestId('appearance-reset'));

    expect(screen.getByTestId('theme-qinglan')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('mode-light')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('density-comfortable')).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.getAttribute('data-theme')).toBe('qinglan');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.getAttribute('data-skin-density')).toBe('comfortable');
    expect(localStorage.getItem(APPEARANCE_FAMILY_KEY)).toBe('qinglan');
    expect(localStorage.getItem(APPEARANCE_MODE_KEY)).toBe('light');
    expect(localStorage.getItem(SKIN_DENSITY_KEY)).toBe('comfortable');
    expect(screen.getByTestId('appearance-current')).toHaveTextContent('清岚 · 浅色 · 舒适');
  });

  it('关闭按钮与 Esc 都调用 onClose', async () => {
    const onClose = vi.fn();
    render(<AppearanceDrawer open onClose={onClose} />);
    await screen.findByTestId('appearance-drawer');
    fireEvent.click(screen.getByLabelText('关闭外观设置'));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
