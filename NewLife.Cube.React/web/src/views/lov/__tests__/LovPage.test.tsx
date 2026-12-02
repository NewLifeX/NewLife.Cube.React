/**
 * LovPage 值集管理页单元测试
 *
 * 覆盖：列表加载与请求参数、行操作「枚举值」打开配置弹窗并加载 GetConfig。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from 'antd';
import LovPage from '../LovPage';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}));

vi.mock('@/api', () => ({ api: { client: mocks } }));

const LIST_RESPONSE = {
  data: {
    code: 0,
    data: [
      {
        id: 'Enum.OrderStatus',
        lovCode: 'Enum.OrderStatus',
        name: '订单状态',
        type: 'ENUM',
        source: 'MANUAL',
        enabled: true,
        remark: 'demo',
        updateTime: '2026-12-02 10:00:00',
      },
    ],
    page: { pageIndex: 1, pageSize: 20, totalCount: 1 },
  },
};

const CONFIG_RESPONSE = {
  data: {
    code: 0,
    data: {
      id: 'Enum.OrderStatus',
      lovCode: 'Enum.OrderStatus',
      type: 'ENUM',
      enumItems: [{ value: '1', label: '待处理', sort: 1, enabled: true }],
    },
  },
};

describe('LovPage 值集管理页', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.post.mockReset();
    mocks.put.mockReset();
    mocks.delete.mockReset();
  });

  it('加载列表并渲染编码/名称/来源', async () => {
    mocks.get.mockResolvedValue(LIST_RESPONSE);
    render(
      <App>
        <LovPage type="/Admin/Lov" />
      </App>,
    );

    expect(await screen.findByText('Enum.OrderStatus')).toBeInTheDocument();
    expect(screen.getByText('订单状态')).toBeInTheDocument();
    expect(screen.getByText('手工定义')).toBeInTheDocument();
    expect(mocks.get).toHaveBeenCalledWith(
      '/Admin/Lov',
      expect.objectContaining({
        params: expect.objectContaining({ pageIndex: 1, pageSize: 20 }),
      }),
    );
  });

  it('点击「枚举值」加载配置并展示枚举明细', async () => {
    mocks.get.mockImplementation((url: string) =>
      Promise.resolve(url.endsWith('/GetConfig') ? CONFIG_RESPONSE : LIST_RESPONSE),
    );
    const user = userEvent.setup();
    render(
      <App>
        <LovPage type="/Admin/Lov" />
      </App>,
    );

    await screen.findByText('Enum.OrderStatus');
    await user.click(screen.getByRole('button', { name: '枚举值' }));

    await waitFor(() =>
      expect(mocks.get).toHaveBeenCalledWith('/Admin/Lov/GetConfig', {
        params: { id: 'Enum.OrderStatus' },
      }),
    );
    expect(await screen.findByDisplayValue('待处理')).toBeInTheDocument();
  });
});
