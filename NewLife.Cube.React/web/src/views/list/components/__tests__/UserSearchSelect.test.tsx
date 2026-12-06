/**
 * UserSearchSelect 远程用户选择交互测试
 *
 * 覆盖：搜索失败明确提示、失败时保留已选用户、重试成功清除错误、乱序响应不覆盖新查询。
 */
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react';
import UserSearchSelect from '../UserSearchSelect';
import { searchUsers, type UserSearchItem } from '@/api/userSearch';

vi.mock('@/api/userSearch', () => ({ searchUsers: vi.fn() }));

const mockSearchUsers = vi.mocked(searchUsers);

/** 可手动控制完成时机的 Promise */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 打开下拉并输入关键字（触发 onSearch 防抖） */
function typeKeyword(container: HTMLElement, keyword: string) {
  fireEvent.mouseDown(container.querySelector('.ant-select-content')!);
  const input = container.querySelector('input.ant-select-input') as HTMLInputElement;
  fireEvent.change(input, { target: { value: keyword } });
}

describe('UserSearchSelect 远程搜索交互', () => {
  it('搜索失败时显示本地化错误，并保留已选用户名称', async () => {
    mockSearchUsers.mockReset();
    mockSearchUsers.mockResolvedValueOnce([{ id: 7, name: '张三' }]);
    mockSearchUsers.mockRejectedValueOnce(new Error('network down'));
    const { container } = render(<UserSearchSelect value={7} />);
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());

    typeKeyword(container, 'x');
    await waitFor(() => expect(screen.getByText('用户搜索失败，请重试')).toBeInTheDocument(), { timeout: 2000 });
    expect(container.querySelector('.ant-select-content')).toHaveTextContent('张三');
  });

  it('重试成功后清除错误并展示新结果', async () => {
    mockSearchUsers.mockReset();
    mockSearchUsers.mockResolvedValueOnce([{ id: 7, name: '张三' }]);
    mockSearchUsers.mockRejectedValueOnce(new Error('network down'));
    const { container } = render(<UserSearchSelect value={7} />);
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());

    typeKeyword(container, 'x');
    await waitFor(() => expect(screen.getByText('用户搜索失败，请重试')).toBeInTheDocument(), { timeout: 2000 });

    mockSearchUsers.mockResolvedValueOnce([{ id: 7, name: '张三' }, { id: 8, name: '李四' }]);
    const input = container.querySelector('input.ant-select-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'y' } });
    await waitFor(() => expect(screen.queryByText('用户搜索失败，请重试')).not.toBeInTheDocument(), { timeout: 2000 });
    await waitFor(() => expect(screen.getByText('李四')).toBeInTheDocument(), { timeout: 2000 });
  });

  it('输入新搜索词后旧建议立即可见性消失，新结果返回前不可再选', async () => {
    mockSearchUsers.mockReset();
    const next = deferred<UserSearchItem[]>();
    mockSearchUsers
      .mockResolvedValueOnce([{ id: 7, name: '张三' }, { id: 8, name: '李四' }])
      .mockImplementationOnce(() => next.promise);
    const { container } = render(<UserSearchSelect value={7} />);
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());

    fireEvent.mouseDown(container.querySelector('.ant-select-content')!);
    await waitFor(() => expect(screen.getByText('李四')).toBeInTheDocument());

    const input = container.querySelector('input.ant-select-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'new' } });
    // 防抖窗口内立即移除旧建议，避免新结果返回前仍可选中旧词条
    await waitFor(() => expect(screen.queryByText('李四')).not.toBeInTheDocument());

    await waitFor(() => expect(mockSearchUsers).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(screen.queryByText('李四')).not.toBeInTheDocument();

    await act(async () => {
      next.resolve([{ id: 9, name: '王五' }]);
    });
    await waitFor(() => expect(screen.getByText('王五')).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.queryByText('李四')).not.toBeInTheDocument();
  });

  it('防抖窗口内旧请求返回时不覆盖新查询', async () => {
    mockSearchUsers.mockReset();
    const stale = deferred<UserSearchItem[]>();
    const latest = deferred<UserSearchItem[]>();
    mockSearchUsers
      .mockResolvedValueOnce([{ id: 7, name: '张三' }])
      .mockImplementationOnce(() => stale.promise)
      .mockImplementationOnce(() => latest.promise);
    const { container } = render(<UserSearchSelect value={7} />);
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());

    // 第一次搜索请求发出后，在 300ms 防抖窗口内输入新关键字
    typeKeyword(container, 'old');
    await waitFor(() => expect(mockSearchUsers).toHaveBeenCalledTimes(2), { timeout: 2000 });
    const input = container.querySelector('input.ant-select-input') as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'new' } });
    // 保持下拉打开，确保选项变化可见
    fireEvent.mouseDown(container.querySelector('.ant-select-content')!);

    // 旧请求在新请求尚未发出时返回，不能覆盖界面
    await act(async () => {
      stale.resolve([{ id: 1, name: '旧结果' }]);
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText('旧结果')).not.toBeInTheDocument();

    await waitFor(() => expect(mockSearchUsers).toHaveBeenCalledTimes(3), { timeout: 2000 });
    await act(async () => {
      latest.resolve([{ id: 2, name: '新结果' }]);
    });
    await waitFor(() => expect(screen.getByText('新结果')).toBeInTheDocument(), { timeout: 2000 });
    expect(screen.queryByText('旧结果')).not.toBeInTheDocument();
  });
});
