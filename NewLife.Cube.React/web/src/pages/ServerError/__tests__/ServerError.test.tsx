/**
 * 500 状态页：兼容 errorCode/errorId 的真实编号复制反馈与返回首页。
 */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ServerErrorPage from '../index';

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/error" element={<ServerErrorPage />} />
        <Route path="/" element={<div>home-page-marker</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ServerErrorPage', () => {
  it('展示服务端错误编号 errorCode 并支持复制成功反馈与返回首页', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderAt('/error?traceId=&errorCode=ERR-500-ABC');

    expect(screen.getByText('500')).toBeInTheDocument();
    expect(screen.getByText('ERR-500-ABC')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('state-copy-code'));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('ERR-500-ABC'));
    expect(await screen.findByText('已复制错误编号')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '返回首页' }));
    expect(screen.getByText('home-page-marker')).toBeInTheDocument();
  });

  it('没有真实错误编号时不显示复制块，保留重试入口', () => {
    renderAt('/error');
    expect(screen.queryByTestId('state-copy-code')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /重\s*试/ })).toBeInTheDocument();
  });
});
