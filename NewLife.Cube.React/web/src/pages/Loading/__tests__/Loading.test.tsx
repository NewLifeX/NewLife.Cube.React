/**
 * 加载状态页：可访问状态、骨架屏、说明文案与移动端不溢出样式。
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import LoadingPage from '../index';

describe('LoadingPage', () => {
  it('渲染 status/live/busy 语义、骨架屏、spinner 与说明文案', () => {
    render(<LoadingPage />);

    const status = screen.getByTestId('page-loading');
    expect(status).toHaveAttribute('role', 'status');
    expect(status).toHaveAttribute('aria-live', 'polite');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('加载中')).toBeInTheDocument();
    expect(screen.getByText('正在整理数据')).toBeInTheDocument();
    expect(screen.getByText(/首次打开使用骨架屏/)).toBeInTheDocument();
    expect(screen.getByText('正在加载，请稍候')).toBeInTheDocument();
    expect(status.querySelector('.ant-skeleton')).not.toBeNull();
    expect(status.querySelector('.ant-spin-spinning')).not.toBeNull();
  });

  it('容器与卡片限制宽度并隐藏横向溢出，适配窄屏', () => {
    render(<LoadingPage />);
    const status = screen.getByTestId('page-loading');
    const card = status.querySelector('.ant-card') as HTMLElement | null;

    expect(status).toHaveStyle({ overflowX: 'hidden', boxSizing: 'border-box' });
    expect(card).not.toBeNull();
    expect(card).toHaveStyle({ maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden' });
  });
});
