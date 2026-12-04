/**
 * 批量操作条测试（C-10）
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { App } from 'antd';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import BatchBar from '../BatchBar';

const post = vi.fn();

vi.mock('@/api', () => ({
  api: {
    client: {
      post: (...args: unknown[]) => post(...args),
    },
  },
}));

/** 包一层 App，提供 message 上下文 */
function renderBar(props: Partial<React.ComponentProps<typeof BatchBar>> = {}) {
  return render(
    <App>
      <BatchBar
        count={3}
        type="/Admin/User"
        selectedKeys={[1, 2, 3]}
        onClear={vi.fn()}
        onDelete={vi.fn()}
        {...props}
      />
    </App>,
  );
}

describe('BatchBar 批量操作条', () => {
  beforeEach(() => post.mockReset().mockResolvedValue({ data: { code: 0, message: 'ok' } }));

  it('显示已选数量与批量操作按钮', () => {
    renderBar();
    expect(screen.getByText('已选 3 项')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /批量启用/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /批量停用/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /删除选中\s*\(3\)/ })).toBeInTheDocument();
  });

  it('count=0 不渲染批量条', () => {
    const { container } = renderBar({ count: 0 });
    expect(container.querySelector('.cube-batch-bar')).toBeNull();
  });

  it('批量启用调用 enableSelect 并携带 keys', async () => {
    const onDone = vi.fn();
    renderBar({ onDone });
    fireEvent.click(screen.getByRole('button', { name: /批量启用/ }));
    await waitFor(() => {
      expect(post).toHaveBeenCalledWith('/Admin/User/enableSelect', null, { params: { keys: '1,2,3' } });
    });
    await waitFor(() => expect(onDone).toHaveBeenCalled());
  });

  it('批量删除需二次确认', async () => {
    const onDelete = vi.fn();
    renderBar({ onDelete });
    fireEvent.click(screen.getByRole('button', { name: /删除选中\s*\(3\)/ }));
    await waitFor(() => {
      expect(screen.getByText('确定删除选中的 3 条数据吗？')).toBeInTheDocument();
    });
    const ok = screen.getAllByRole('button', { name: /删\s*除/ }).find((el) => el.closest('.ant-popconfirm'));
    expect(ok).toBeTruthy();
    fireEvent.click(ok!);
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
  });

  it('无编辑权限时隐藏启停，无删除权限时隐藏删除', () => {
    renderBar({ canEdit: false, canDelete: false });
    expect(screen.queryByRole('button', { name: /批量启用/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /删除选中/ })).not.toBeInTheDocument();
  });
});
