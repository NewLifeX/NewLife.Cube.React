/**
 * 404 状态页：真实编号复制、返回首页与仅在存在站内历史时回退上一页。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import NotFoundPage from '../index';

function renderAt(entries: string[], initialIndex = 0) {
  return render(
    <MemoryRouter initialEntries={entries} initialIndex={initialIndex}>
      <Routes>
        <Route path="/" element={<div>home-page-marker</div>} />
        <Route path="/previous" element={<div>previous-page-marker</div>} />
        <Route path="/missing" element={<NotFoundPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('NotFoundPage', () => {
  beforeEach(() => {
    window.history.replaceState(null, '');
    vi.clearAllMocks();
  });

  it('展示 404 文案与两个出口，点击返回首页回到工作台', () => {
    renderAt(['/missing']);
    expect(screen.getByText('404')).toBeInTheDocument();
    expect(screen.getByText('页面走丢了')).toBeInTheDocument();
    expect(screen.getByText('抱歉，您访问的页面不存在')).toBeInTheDocument();
    expect(screen.getByTestId('page-not-found')).toBeInTheDocument();
    expect(screen.queryByTestId('state-copy-code')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '返回首页' }));
    expect(screen.getByText('home-page-marker')).toBeInTheDocument();
  });

  it('无站内历史时返回上一页回落首页；history.state.back 存在时真实回退', () => {
    const first = renderAt(['/missing']);
    fireEvent.click(screen.getByRole('button', { name: '返回上一页' }));
    expect(screen.getByText('home-page-marker')).toBeInTheDocument();
    first.unmount();

    window.history.replaceState({ back: '/previous' }, '');
    renderAt(['/previous', '/missing'], 1);
    fireEvent.click(screen.getByRole('button', { name: '返回上一页' }));
    expect(screen.getByText('previous-page-marker')).toBeInTheDocument();
  });

  it('展示 errorId 等真实错误编号并复制反馈', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderAt(['/missing?errorId=ERR-404&traceId=']);

    expect(screen.getByText('ERR-404')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('state-copy-code'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ERR-404'));
    expect(await screen.findByText('已复制错误编号')).toBeInTheDocument();
  });
});
