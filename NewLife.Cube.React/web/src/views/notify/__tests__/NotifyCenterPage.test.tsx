/**
 * 通知中心页面单测
 *
 * 覆盖：共享消息不显示删除（批量删除同样过滤）、查看先标已读再跳转（失败仍跳转）、
 * 移动推送设备手工令牌 + Android/iOS/Web 平台、空值禁用、成功才存状态、失败保留、
 * 注销成功清空、失败保留、重载恢复已注册令牌与平台。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import type { NotifyItem } from '@/api/notify';

const mocks = vi.hoisted(() => ({
  notifyApi: {
    count: vi.fn(),
    recent: vi.fn(),
    list: vi.fn(),
    incremental: vi.fn(),
    read: vi.fn(),
    readAll: vi.fn(),
    handle: vi.fn(),
    remove: vi.fn(),
    preferences: vi.fn(),
    savePreferences: vi.fn(),
    registerDevice: vi.fn(),
    unregisterDevice: vi.fn(),
    streamTicket: vi.fn(),
  },
  safeNavigate: vi.fn(),
}));

vi.mock('@/api/notify', () => ({
  notifyApi: mocks.notifyApi,
  NOTIFY_CATEGORIES: ['System', 'Business', 'Security', 'Task', 'Marketing'],
  NOTIFY_CHANNELS: ['InApp', 'Mail', 'Sms', 'AppPush'],
}));
vi.mock('@/utils/safeLink', () => ({ safeNavigate: mocks.safeNavigate }));
vi.mock('@/hooks/useNotifyStream', () => ({ useNotifyStream: () => 'off' }));

import NotifyCenterPage from '../NotifyCenterPage';

/** 让列表接口按分页/分类计数调用返回给定消息 */
function setupList(items: NotifyItem[]) {
  mocks.notifyApi.list.mockImplementation((params?: { pageSize?: number; pageIndex?: number }) => {
    if (params?.pageSize === 1) {
      return Promise.resolve({
        code: 0,
        data: { pageIndex: 1, pageSize: 1, totalCount: items.length, items: [] },
      });
    }
    return Promise.resolve({
      code: 0,
      data: { pageIndex: params?.pageIndex ?? 1, pageSize: params?.pageSize ?? 20, totalCount: items.length, items },
    });
  });
}

function buildItem(overrides: Partial<NotifyItem> = {}): NotifyItem {
  return {
    id: 1,
    bizId: 'TEAM-1',
    shared: true,
    title: '团队共享审批',
    category: 'Business',
    read: true,
    readChannel: 'InApp',
    link: '/Admin/Approval?Id=1',
    createTime: '2026-12-21 09:00:00',
    ...overrides,
  };
}

function renderPage() {
  return render(
    <AntApp>
      <MemoryRouter initialEntries={['/notify']}>
        <NotifyCenterPage />
      </MemoryRouter>
    </AntApp>,
  );
}

function clearPushStorage() {
  localStorage.removeItem('cube-push-token');
  localStorage.removeItem('cube-push-platform');
}

beforeEach(() => {
  vi.clearAllMocks();
  clearPushStorage();
  setupList([]);
  mocks.notifyApi.count.mockResolvedValue({ code: 0, data: { count: 0 } });
  mocks.notifyApi.read.mockResolvedValue({ code: 0 });
  mocks.notifyApi.remove.mockResolvedValue({ code: 0, data: { count: 1 } });
  mocks.notifyApi.preferences.mockResolvedValue({ code: 0, data: [] });
  mocks.notifyApi.registerDevice.mockResolvedValue({ code: 0 });
  mocks.notifyApi.unregisterDevice.mockResolvedValue({ code: 0, data: { count: 1 } });
  mocks.safeNavigate.mockReturnValue(true);
});

describe('NotifyCenterPage 消息操作', () => {
  it('共享消息行不显示删除、个人消息行显示删除；已读渠道可展示', async () => {
    setupList([
      buildItem({ id: 1, shared: true, title: '团队共享审批', read: true, readChannel: 'InApp' }),
      buildItem({
        id: 2,
        bizId: 'PERSONAL-2',
        shared: false,
        title: '个人消息',
        read: true,
        readChannel: 'Mail',
        link: '/Admin/Message?Id=2',
      }),
    ]);
    renderPage();
    await screen.findByText('团队共享审批');

    const sharedRow = screen.getByRole('row', { name: /团队共享审批/ });
    const personalRow = screen.getByRole('row', { name: /个人消息/ });
    expect(within(sharedRow).queryByRole('button', { name: /删\s*除/ })).not.toBeInTheDocument();
    expect(within(personalRow).getByRole('button', { name: /删\s*除/ })).toBeInTheDocument();
    expect(within(sharedRow).getByText('站内通知')).toBeInTheDocument();
    expect(within(personalRow).getByText('邮件通知')).toBeInTheDocument();
  });

  it('勾选共享消息后批量删除不可用，不会向接口发送共享消息删除请求', async () => {
    setupList([buildItem({ id: 1, shared: true, title: '团队共享审批', read: true })]);
    renderPage();
    const title = await screen.findByText('团队共享审批');
    const row = title.closest('tr')!;
    const checkbox = within(row).getByRole('checkbox');
    fireEvent.click(checkbox);
    const batchDelete = await screen.findByRole('button', { name: /批量删除/ });
    expect(batchDelete).toBeDisabled();
    fireEvent.click(batchDelete);
    expect(mocks.notifyApi.remove).not.toHaveBeenCalled();
  });

  it('未读消息点击「查看」先标已读（带 bizId），接口返回后才跳转', async () => {
    let resolveRead!: (value: { code: number }) => void;
    mocks.notifyApi.read.mockReturnValueOnce(new Promise((resolve) => (resolveRead = resolve)));
    setupList([buildItem({ id: 7, bizId: 'TEAM-7', shared: true, title: '待查看共享消息', read: false })]);
    renderPage();
    const title = await screen.findByText('待查看共享消息');
    const row = title.closest('tr')!;
    fireEvent.click(within(row).getByRole('button', { name: /查\s*看/ }));

    await waitFor(() =>
      expect(mocks.notifyApi.read).toHaveBeenCalledWith({ id: 7, bizId: 'TEAM-7', channel: 'InApp' }),
    );
    expect(mocks.safeNavigate).not.toHaveBeenCalled();

    await act(async () => {
      resolveRead({ code: 0 });
      await Promise.resolve();
      await Promise.resolve();
    });
    await waitFor(() => expect(mocks.safeNavigate).toHaveBeenCalledWith('/Admin/Approval?Id=1'));
    expect(mocks.notifyApi.read.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.safeNavigate.mock.invocationCallOrder[0],
    );
  });

  it('「查看」标读失败也继续跳转；已读消息查看时不重复标读', async () => {
    mocks.notifyApi.read.mockResolvedValueOnce({ code: 500, message: '标记失败' });
    setupList([
      buildItem({ id: 8, bizId: 'TEAM-8', title: '标读失败的消息', read: false, link: '/Admin/Approval?Id=8' }),
      buildItem({ id: 9, bizId: 'TEAM-9', title: '已读消息', read: true, link: '/Admin/Approval?Id=9' }),
    ]);
    renderPage();
    const failedTitle = await screen.findByText('标读失败的消息');
    fireEvent.click(within(failedTitle.closest('tr')!).getByRole('button', { name: /查\s*看/ }));
    await waitFor(() => expect(mocks.safeNavigate).toHaveBeenCalledWith('/Admin/Approval?Id=8'));
    expect(mocks.notifyApi.read).toHaveBeenCalledTimes(1);

    mocks.safeNavigate.mockClear();
    const readTitle = screen.getByText('已读消息');
    fireEvent.click(within(readTitle.closest('tr')!).getByRole('button', { name: /查\s*看/ }));
    await waitFor(() => expect(mocks.safeNavigate).toHaveBeenCalledWith('/Admin/Approval?Id=9'));
    // 已读消息不再调用标读接口
    expect(mocks.notifyApi.read).toHaveBeenCalledTimes(1);
  });
});

describe('NotifyCenterPage 移动推送设备', () => {
  it('空令牌时注册/注销均禁用且不发请求；选择平台并手工输入后按请求体注册，成功才写入本地状态', async () => {
    renderPage();
    const input = await screen.findByLabelText('推送设备令牌');
    const registerBtn = screen.getByRole('button', { name: /注册推送设备/ });
    const unregisterBtn = screen.getByRole('button', { name: /注销推送设备/ });
    expect(registerBtn).toBeDisabled();
    expect(unregisterBtn).toBeDisabled();
    fireEvent.click(registerBtn);
    fireEvent.click(unregisterBtn);
    expect(mocks.notifyApi.registerDevice).not.toHaveBeenCalled();
    expect(mocks.notifyApi.unregisterDevice).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '  fcm-token-001  ' } });
    expect(registerBtn).toBeEnabled();
    expect(unregisterBtn).toBeEnabled();
    fireEvent.click(screen.getByText('iOS'));
    fireEvent.click(registerBtn);

    await waitFor(() => expect(mocks.notifyApi.registerDevice).toHaveBeenCalledWith('fcm-token-001', 'iOS'));
    await waitFor(() => expect(localStorage.getItem('cube-push-token')).toBe('fcm-token-001'));
    expect(localStorage.getItem('cube-push-platform')).toBe('iOS');
    expect(input).toHaveValue('fcm-token-001');
    expect(screen.getByText(/当前设备已注册/)).toBeInTheDocument();
  });

  it('注册失败保留输入与未注册状态，不写入本地存储', async () => {
    mocks.notifyApi.registerDevice.mockResolvedValueOnce({ code: 500, message: '令牌无效' });
    renderPage();
    const input = await screen.findByLabelText('推送设备令牌');
    fireEvent.change(input, { target: { value: 'bad-token' } });
    fireEvent.click(screen.getByRole('button', { name: /注册推送设备/ }));

    await waitFor(() => expect(mocks.notifyApi.registerDevice).toHaveBeenCalledWith('bad-token', expect.any(String)));
    expect(input).toHaveValue('bad-token');
    expect(localStorage.getItem('cube-push-token')).toBeNull();
    expect(localStorage.getItem('cube-push-platform')).toBeNull();
    expect(screen.getByText('当前设备尚未注册推送')).toBeInTheDocument();
  });

  it('重载恢复已注册令牌与平台；注销成功后清空输入、状态与本地存储', async () => {
    localStorage.setItem('cube-push-token', 'apns-stored-1');
    localStorage.setItem('cube-push-platform', 'iOS');
    renderPage();
    const input = await screen.findByLabelText('推送设备令牌');
    expect(input).toHaveValue('apns-stored-1');
    expect(screen.getByText(/当前设备已注册/)).toBeInTheDocument();

    // 不改平台直接注册：请求应沿用重载恢复的 iOS
    fireEvent.click(screen.getByRole('button', { name: /注册推送设备/ }));
    await waitFor(() => expect(mocks.notifyApi.registerDevice).toHaveBeenCalledWith('apns-stored-1', 'iOS'));
    await waitFor(() => expect(screen.getByRole('button', { name: /注册推送设备/ })).toBeEnabled());

    fireEvent.click(screen.getByRole('button', { name: /注销推送设备/ }));
    await waitFor(() => expect(mocks.notifyApi.unregisterDevice).toHaveBeenCalledWith('apns-stored-1'));
    await waitFor(() => expect(input).toHaveValue(''));
    expect(localStorage.getItem('cube-push-token')).toBeNull();
    expect(localStorage.getItem('cube-push-platform')).toBeNull();
    expect(screen.getByText('当前设备尚未注册推送')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /注册推送设备/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /注销推送设备/ })).toBeDisabled();
  });

  it('注销失败保留输入、已注册状态与本地存储', async () => {
    localStorage.setItem('cube-push-token', 'keep-token-1');
    localStorage.setItem('cube-push-platform', 'Android');
    mocks.notifyApi.unregisterDevice.mockResolvedValueOnce({ code: 500, message: '注销失败' });
    renderPage();
    const input = await screen.findByLabelText('推送设备令牌');
    fireEvent.click(screen.getByRole('button', { name: /注销推送设备/ }));

    await waitFor(() => expect(mocks.notifyApi.unregisterDevice).toHaveBeenCalledWith('keep-token-1'));
    expect(input).toHaveValue('keep-token-1');
    expect(localStorage.getItem('cube-push-token')).toBe('keep-token-1');
    expect(localStorage.getItem('cube-push-platform')).toBe('Android');
    expect(screen.getByText(/当前设备已注册/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /注销推送设备/ })).toBeEnabled());
  });
});
