/**
 * 默认通知数据源单测：共享消息字段映射与已读请求体（id + bizId + channel）。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  recent: vi.fn(),
  read: vi.fn(),
  readAll: vi.fn(),
}));

vi.mock('@/api/notify', () => ({ notifyApi: mocks }));

import { defaultNoticeProvider } from '../noticeProvider';

describe('defaultNoticeProvider', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('unread 映射 bizId/shared/readChannel/level/category/url 等完整字段', async () => {
    mocks.count.mockResolvedValue({ code: 0, data: { count: 3 } });
    mocks.recent.mockResolvedValue({
      code: 0,
      data: [
        {
          id: 9,
          bizId: 'TEAM-1',
          shared: true,
          title: '团队审批',
          content: '待处理采购单',
          createTime: '2026-12-21 09:30:00',
          link: '/Admin/Approval?Id=9',
          read: false,
          readChannel: 'InApp',
          level: 'Warning',
          category: 'Business',
        },
      ],
    });

    const summary = await defaultNoticeProvider.unread();
    expect(mocks.recent).toHaveBeenCalledWith(10);
    expect(summary).toEqual({
      count: 3,
      items: [
        {
          id: 9,
          title: '团队审批',
          content: '待处理采购单',
          time: '2026-12-21 09:30:00',
          url: '/Admin/Approval?Id=9',
          read: false,
          bizId: 'TEAM-1',
          shared: true,
          readChannel: 'InApp',
          level: 'Warning',
          category: 'Business',
        },
      ],
    });
  });

  it('read 对团队共享消息同时回传 id、bizId 与 channel=InApp', async () => {
    mocks.read.mockResolvedValue({ code: 0 });
    await defaultNoticeProvider.read(9, {
      id: 9,
      bizId: 'TEAM-1',
      shared: true,
      title: '团队审批',
      readChannel: 'Mail',
    });
    expect(mocks.read).toHaveBeenCalledTimes(1);
    expect(mocks.read).toHaveBeenCalledWith({ id: 9, bizId: 'TEAM-1', channel: 'InApp' });
  });

  it('read 对普通消息与只有 id 的自定义条目兼容：不带空 bizId，仍带 id 与 channel', async () => {
    mocks.read.mockResolvedValue({ code: 0 });
    await defaultNoticeProvider.read(10, { id: 10, title: '个人消息' });
    expect(mocks.read).toHaveBeenLastCalledWith({ id: 10, channel: 'InApp' });

    // 自定义 provider 可能只调用 read(id)，不传条目
    await defaultNoticeProvider.read(11);
    expect(mocks.read).toHaveBeenLastCalledWith({ id: 11, channel: 'InApp' });
  });
});
