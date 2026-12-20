/**
 * 通知实时流 Hook 单测
 *
 * 覆盖：Bell/通知中心共享一条 SSE 连接、事件广播与引用计数清理、
 * SSE 断线后轮询同时刷新计数与增量消息、SSE 恢复停止轮询、
 * 连续失败达上限后的慢速恢复与 visibility/online 立即恢复、卸载清理 socket/定时器/迟到票据。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { NotifyItem } from '@/api/notify';

const mocks = vi.hoisted(() => ({
  count: vi.fn(),
  incremental: vi.fn(),
  streamTicket: vi.fn(),
}));

vi.mock('@/api/notify', () => ({ notifyApi: mocks }));

import { useNotifyStream } from '../useNotifyStream';

/** 可手工触发事件的 EventSource 替身 */
class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly url: string;
  onerror: ((event: Event) => void) | null = null;
  closed = false;
  private listeners = new Map<string, Array<(ev: MessageEvent) => void>>();

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  addEventListener(type: string, listener: (ev: MessageEvent) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, listener: (ev: MessageEvent) => void): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((item) => item !== listener),
    );
  }

  close(): void {
    this.closed = true;
  }

  emit(type: string, payload?: unknown): void {
    const ev = { data: payload === undefined ? undefined : JSON.stringify(payload), type } as unknown as MessageEvent;
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener(ev);
  }

  fail(): void {
    this.onerror?.(new Event('error'));
  }
}

/** 冲刷已就绪的 Promise 与 0ms 定时器 */
async function flush(): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}

/** 推进假定时器并冲刷微任务 */
async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function latestSource(): FakeEventSource {
  return FakeEventSource.instances[FakeEventSource.instances.length - 1];
}

beforeEach(() => {
  vi.clearAllMocks();
  FakeEventSource.instances = [];
  vi.useFakeTimers();
  vi.stubGlobal('EventSource', FakeEventSource);
  mocks.count.mockResolvedValue({ code: 0, data: { count: 2 } });
  mocks.incremental.mockResolvedValue({ code: 0, data: [] });
  mocks.streamTicket.mockResolvedValue({ code: 0, data: { ticket: 'ticket-1', expiresIn: 60 } });
});

describe('useNotifyStream 共享连接', () => {
  it('Bell 与通知中心同时订阅时只建立一条 EventSource，事件广播给双方；最后一个订阅者卸载才关闭', async () => {
    const c1 = vi.fn();
    const n1 = vi.fn();
    const r1 = vi.fn();
    const c2 = vi.fn();
    const n2 = vi.fn();
    const r2 = vi.fn();
    const h1 = renderHook(() => useNotifyStream({ onCount: c1, onNotification: n1, onRefresh: r1 }));
    const h2 = renderHook(() => useNotifyStream({ onCount: c2, onNotification: n2, onRefresh: r2 }));
    await flush();

    expect(FakeEventSource.instances).toHaveLength(1);
    expect(mocks.streamTicket).toHaveBeenCalledTimes(1);
    expect(h1.result.current).toBe('connecting');
    expect(h2.result.current).toBe('connecting');
    const es = FakeEventSource.instances[0];
    expect(es.url).toContain('/Notify/Stream?ticket=ticket-1&lastId=0');

    act(() => es.emit('open'));
    expect(h1.result.current).toBe('live');
    expect(h2.result.current).toBe('live');

    const item: NotifyItem = { id: 101, bizId: 'TEAM-1', shared: true, title: '新审批' };
    act(() => es.emit('notification', item));
    expect(n1).toHaveBeenCalledWith(item);
    expect(n2).toHaveBeenCalledWith(item);
    await flush();
    // 新消息到达后立刻校准未读角标
    expect(c1).toHaveBeenLastCalledWith(2);
    expect(c2).toHaveBeenLastCalledWith(2);

    r1.mockClear();
    r2.mockClear();
    act(() => es.emit('count', { count: 5 }));
    expect(c1).toHaveBeenLastCalledWith(5);
    expect(c2).toHaveBeenLastCalledWith(5);
    expect(r1).toHaveBeenCalledTimes(1);
    expect(r2).toHaveBeenCalledTimes(1);

    h1.unmount();
    expect(es.closed).toBe(false);
    h2.unmount();
    expect(es.closed).toBe(true);

    const ticketCalls = mocks.streamTicket.mock.calls.length;
    await advance(120_000);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(mocks.streamTicket).toHaveBeenCalledTimes(ticketCalls);
  });
});

describe('useNotifyStream SSE 降级轮询', () => {
  it('断线立即降级且每 60s 同时拉计数与增量消息，新消息触发通知/刷新；SSE 恢复后停止轮询', async () => {
    const onCount = vi.fn();
    const onNotification = vi.fn();
    const onRefresh = vi.fn();
    const { result, unmount } = renderHook(() => useNotifyStream({ onCount, onNotification, onRefresh }));
    await flush();
    const first = FakeEventSource.instances[0];
    act(() => first.emit('open'));
    expect(result.current).toBe('live');

    mocks.count.mockClear();
    mocks.incremental.mockClear();
    onCount.mockClear();
    onNotification.mockClear();
    onRefresh.mockClear();
    mocks.count.mockResolvedValue({ code: 0, data: { count: 4 } });
    mocks.incremental.mockResolvedValue({ code: 0, data: [{ id: 201, bizId: 'B2', shared: true, title: '轮询新消息' }] });

    act(() => first.fail());
    await flush();

    expect(result.current).toBe('polling');
    expect(first.closed).toBe(true);
    expect(mocks.count).toHaveBeenCalledTimes(1);
    expect(mocks.incremental).toHaveBeenCalledWith(0);
    expect(onCount).toHaveBeenLastCalledWith(4);
    expect(onNotification).toHaveBeenCalledWith(expect.objectContaining({ id: 201, bizId: 'B2' }));
    expect(onRefresh).toHaveBeenCalled();

    // 下一轮轮询从 lastId=201 增量拉取，并同时拉计数
    onNotification.mockClear();
    onRefresh.mockClear();
    mocks.incremental.mockResolvedValueOnce({ code: 0, data: [{ id: 202, title: '第二条轮询消息' }] });
    await advance(60_000);
    expect(mocks.count).toHaveBeenCalledTimes(2);
    expect(mocks.incremental).toHaveBeenLastCalledWith(201);
    expect(onNotification).toHaveBeenCalledWith(expect.objectContaining({ id: 202 }));
    expect(onRefresh).toHaveBeenCalled();

    // 退避重连已建立新的 SSE；恢复 open 后停止轮询
    const recovered = latestSource();
    expect(recovered).not.toBe(first);
    act(() => recovered.emit('open'));
    expect(result.current).toBe('live');
    mocks.count.mockClear();
    mocks.incremental.mockClear();
    await advance(180_000);
    expect(mocks.count).not.toHaveBeenCalled();
    expect(mocks.incremental).not.toHaveBeenCalled();

    unmount();
    expect(recovered.closed).toBe(true);
  });

  it('连续失败超过快速重连上限后转慢速定时恢复；visibility 与 online 可提前立即重连并刷新消息', async () => {
    const onRefresh = vi.fn();
    const { result, unmount } = renderHook(() => useNotifyStream({ onRefresh }));
    await flush();
    expect(result.current).toBe('connecting');

    // 六次快速指数退避：1s/2s/4s/8s/16s/30s
    const delays = [1000, 2000, 4000, 8000, 16000, 30000];
    for (let i = 0; i < delays.length; i++) {
      const before = FakeEventSource.instances.length;
      await act(async () => {
        latestSource().fail();
      });
      expect(result.current).toBe('polling');
      expect(FakeEventSource.instances).toHaveLength(before);
      await advance(delays[i]);
      expect(FakeEventSource.instances).toHaveLength(before + 1);
    }
    expect(FakeEventSource.instances).toHaveLength(7);

    // 第七次失败（超过 MAX_RETRY=6）：不再按快速间隔重连，而是 60s 慢速恢复
    await act(async () => {
      latestSource().fail();
    });
    expect(result.current).toBe('polling');
    await advance(59_000);
    expect(FakeEventSource.instances).toHaveLength(7);
    await advance(1000);
    expect(FakeEventSource.instances).toHaveLength(8);

    // 慢速阶段再次失败后，visibilitychange(visible) 立即重连并补拉消息
    onRefresh.mockClear();
    await act(async () => {
      latestSource().fail();
    });
    await flush();
    expect(FakeEventSource.instances).toHaveLength(8);
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    try {
      await act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await flush();
      expect(FakeEventSource.instances).toHaveLength(9);
      expect(onRefresh).toHaveBeenCalled();
    } finally {
      if (originalVisibility) Object.defineProperty(document, 'visibilityState', originalVisibility);
      else delete (document as unknown as Record<string, unknown>).visibilityState;
    }

    // 再次失败后，online 事件也立即重连
    onRefresh.mockClear();
    await act(async () => {
      latestSource().fail();
    });
    await flush();
    expect(FakeEventSource.instances).toHaveLength(9);
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    await flush();
    expect(FakeEventSource.instances).toHaveLength(10);
    expect(onRefresh).toHaveBeenCalled();

    unmount();
    expect(FakeEventSource.instances.every((es) => es.closed)).toBe(true);
  });
});

describe('useNotifyStream 清理', () => {
  it('卸载关闭 SSE 并清理重连/轮询定时器，之后推进时间不再请求或建连', async () => {
    const { unmount } = renderHook(() => useNotifyStream({}));
    await flush();
    const es = FakeEventSource.instances[0];
    act(() => es.emit('open'));

    unmount();
    expect(es.closed).toBe(true);
    const ticketCalls = mocks.streamTicket.mock.calls.length;
    const countCalls = mocks.count.mock.calls.length;
    const incrementalCalls = mocks.incremental.mock.calls.length;
    await advance(300_000);
    expect(FakeEventSource.instances).toHaveLength(1);
    expect(mocks.streamTicket).toHaveBeenCalledTimes(ticketCalls);
    expect(mocks.count).toHaveBeenCalledTimes(countCalls);
    expect(mocks.incremental).toHaveBeenCalledTimes(incrementalCalls);
  });

  it('卸载后迟到的 StreamTicket 响应不会创建 EventSource 或残留定时器', async () => {
    let resolveTicket!: (value: { code: number; data: { ticket: string; expiresIn: number } }) => void;
    mocks.streamTicket.mockReturnValueOnce(new Promise((resolve) => (resolveTicket = resolve)));
    const { unmount } = renderHook(() => useNotifyStream({}));
    await flush();
    expect(FakeEventSource.instances).toHaveLength(0);

    unmount();
    await act(async () => {
      resolveTicket({ code: 0, data: { ticket: 'late-ticket', expiresIn: 60 } });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(FakeEventSource.instances).toHaveLength(0);
    const ticketCalls = mocks.streamTicket.mock.calls.length;
    const countCalls = mocks.count.mock.calls.length;
    await advance(180_000);
    expect(FakeEventSource.instances).toHaveLength(0);
    expect(mocks.streamTicket).toHaveBeenCalledTimes(ticketCalls);
    expect(mocks.count).toHaveBeenCalledTimes(countCalls);
  });
});
