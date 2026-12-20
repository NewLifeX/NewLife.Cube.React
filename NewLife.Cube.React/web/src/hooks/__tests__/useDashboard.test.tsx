/**
 * 工作台数据与监控轮询 Hook 单测
 *
 * 覆盖：首次失败不伪造数据/暴露错误、刷新失败保留旧数据、重试成功清错、
 * 监控仅启用时采样、慢请求不叠加、手动采样保留旧点、停用/卸载清理定时器、数值格式化。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { MonitorPoint, WorkbenchData } from '@newlifex/cube';

const page = vi.hoisted(() => ({
  getAction: vi.fn(),
  postAction: vi.fn(),
}));

vi.mock('@/api', () => ({ api: { page } }));

import {
  formatMonitorMemory,
  formatMonitorPercent,
  useDashboard,
  useMonitorPolling,
} from '../useDashboard';

/** 构造工作台聚合数据 */
function dashboard(overrides: Partial<WorkbenchData> = {}): WorkbenchData {
  return {
    user: { name: 'stone', displayName: 'Stone' },
    kpis: [{ name: 'UserCount', label: '用户总数', value: 12, color: 'blue' }],
    widgets: [
      {
        name: 'LoginLog',
        title: '登录日志',
        widgetType: 'Content',
        data: {
          logins: [],
          onlines: [{ name: 'admin', createTime: '2026-12-21 09:00:00', oAuthProvider: 'Password' }],
        },
      },
    ],
    ...overrides,
  };
}

/** 构造监控点 */
function point(cpu: number, memory = 50, label = `t-${cpu}`): MonitorPoint {
  return { label, cpu, memory, memUsed: 4096, memTotal: 16384 };
}

/** 在假定时器下推进微任务 */
async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

afterEach(() => {
  vi.useRealTimers();
});

describe('useDashboard 聚合数据加载', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('首次加载失败：data 保持 null 并暴露错误，不伪造数据；重试成功清错', async () => {
    page.getAction.mockRejectedValueOnce(new Error('网络中断')).mockResolvedValueOnce({ code: 0, data: dashboard() });
    const { result } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe('网络中断');
    expect(result.current.sessions).toEqual([]);

    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(result.current.data?.kpis).toHaveLength(1);
    expect(result.current.sessions).toEqual([
      { key: 'admin-2026-12-21 09:00:00-0', name: 'admin', createTime: '2026-12-21 09:00:00', provider: 'Password' },
    ]);
    // 聚合数据只请求一次（会话从同一份数据派生，不再额外 GET Dashboard）
    expect(page.getAction.mock.calls.filter((call) => call[1] === 'Dashboard')).toHaveLength(2);
  });

  it('业务错误响应（code 非 0）同样写入 error，首次失败不生成任何数据', async () => {
    page.getAction.mockResolvedValueOnce({ code: 500, message: '无权限访问工作台' });
    const { result } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.data).toBeNull();
    expect(result.current.error).toBe('无权限访问工作台');
  });

  it('有旧数据后刷新失败：保留旧数据并给出错误；再次刷新成功更新数据并清错', async () => {
    const first = dashboard({ kpis: [{ name: 'UserCount', label: '用户总数', value: 12 }] });
    const second = dashboard({ kpis: [{ name: 'UserCount', label: '用户总数', value: 99 }] });
    page.getAction
      .mockResolvedValueOnce({ code: 0, data: first })
      .mockResolvedValueOnce({ code: 500, message: '服务暂不可用' })
      .mockResolvedValueOnce({ code: 0, data: second });
    const { result } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.data).toEqual(first));

    await act(async () => {
      await result.current.reload();
    });
    // 旧数据仍在，错误可见
    expect(result.current.data).toEqual(first);
    expect(result.current.error).toBe('服务暂不可用');
    expect(result.current.loading).toBe(false);

    await act(async () => {
      await result.current.reload();
    });
    expect(result.current.data).toEqual(second);
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('空数组数据原样保留（不会替换成假 KPI）', async () => {
    const empty = dashboard({ kpis: [], hiddenKpis: [], widgets: [], hiddenWidgets: [] });
    page.getAction.mockResolvedValueOnce({ code: 0, data: empty });
    const { result } = renderHook(() => useDashboard());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.data?.kpis).toEqual([]);
    expect(result.current.data?.widgets).toEqual([]);
  });
});

describe('useMonitorPolling 监控轮询生命周期', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  it('未启用时完全不采样、不创建定时器', async () => {
    const poll = vi.fn().mockResolvedValue(point(10));
    const { result } = renderHook(() => useMonitorPolling(poll, false));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(poll).not.toHaveBeenCalled();
    expect(result.current.points).toEqual([]);
    expect(result.current.latest).toBeNull();
  });

  it('启用后立即采样并按 5 秒轮询累计，latest 始终为最新读数', async () => {
    const poll = vi
      .fn()
      .mockResolvedValueOnce(point(10, 40, '09:00'))
      .mockResolvedValueOnce(point(20, 45, '09:01'))
      .mockResolvedValueOnce(point(30, 50, '09:02'));
    const { result } = renderHook(() => useMonitorPolling(poll, true));
    await flush();
    expect(poll).toHaveBeenCalledTimes(1);
    expect(result.current.points).toHaveLength(1);
    expect(result.current.latest).toEqual(point(10, 40, '09:00'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(poll).toHaveBeenCalledTimes(2);
    expect(result.current.points.map((p) => p.cpu)).toEqual([10, 20]);
    expect(result.current.latest).toEqual(point(20, 45, '09:01'));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(poll).toHaveBeenCalledTimes(3);
    expect(result.current.latest).toEqual(point(30, 50, '09:02'));
  });

  it('慢请求在途时跳过后续轮询 tick，请求完成后下一轮继续（不叠加）', async () => {
    let resolveFirst!: (value: MonitorPoint | null) => void;
    const poll = vi
      .fn()
      .mockImplementationOnce(() => new Promise<MonitorPoint | null>((resolve) => (resolveFirst = resolve)))
      .mockResolvedValueOnce(point(30));
    renderHook(() => useMonitorPolling(poll, true));
    await flush();
    expect(poll).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(poll).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveFirst(point(20));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(poll).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it('手动采样独立触发一次且保留旧点，与自动轮询共用去重', async () => {
    const poll = vi.fn().mockResolvedValueOnce(point(10)).mockResolvedValueOnce(point(30)).mockResolvedValueOnce(point(40));
    const { result } = renderHook(() => useMonitorPolling(poll, true));
    await flush();
    expect(result.current.points.map((p) => p.cpu)).toEqual([10]);

    let ok = false;
    await act(async () => {
      ok = await result.current.refresh();
    });
    expect(ok).toBe(true);
    expect(poll).toHaveBeenCalledTimes(2);
    expect(result.current.points.map((p) => p.cpu)).toEqual([10, 30]);
    expect(result.current.latest?.cpu).toBe(30);
    expect(result.current.refreshing).toBe(false);
  });

  it('隐藏/停用清理定时器且不再采样；重新启用保留旧点并立即补采', async () => {
    const poll = vi.fn().mockResolvedValueOnce(point(10)).mockResolvedValueOnce(point(20));
    const { result, rerender, unmount } = renderHook(({ enabled }) => useMonitorPolling(poll, enabled), {
      initialProps: { enabled: true },
    });
    await flush();
    expect(poll).toHaveBeenCalledTimes(1);
    expect(result.current.points.map((p) => p.cpu)).toEqual([10]);

    rerender({ enabled: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(poll).toHaveBeenCalledTimes(1);
    expect(result.current.points.map((p) => p.cpu)).toEqual([10]);

    rerender({ enabled: true });
    await flush();
    expect(poll).toHaveBeenCalledTimes(2);
    expect(result.current.points.map((p) => p.cpu)).toEqual([10, 20]);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(poll).toHaveBeenCalledTimes(2);
  });

  it('采样返回 null 或抛错时暴露错误且不追加点，后续成功后清错', async () => {
    const poll = vi
      .fn()
      .mockRejectedValueOnce(new Error('boom'))
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(point(55, 66));
    const { result } = renderHook(() => useMonitorPolling(poll, true));
    await flush();
    expect(result.current.error).toBe('监控采样失败，请稍后重试');
    expect(result.current.points).toEqual([]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.error).toBe('监控采样失败，请稍后重试');
    expect(result.current.points).toEqual([]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(result.current.error).toBeNull();
    expect(result.current.points.map((p) => p.cpu)).toEqual([55]);
  });
});

describe('监控数值格式化', () => {
  it('百分比限制 0-100、保留一位小数并去掉 .0；缺失值显示 —', () => {
    expect(formatMonitorPercent(42.56)).toBe('42.6%');
    expect(formatMonitorPercent(100)).toBe('100%');
    expect(formatMonitorPercent(0)).toBe('0%');
    expect(formatMonitorPercent(-5)).toBe('0%');
    expect(formatMonitorPercent(150)).toBe('100%');
    expect(formatMonitorPercent(undefined)).toBe('—');
    expect(formatMonitorPercent(Number.NaN)).toBe('—');
  });

  it('绝对内存由 MB 换算为 GB（已用 / 总量），无数据或总量非法显示 —', () => {
    expect(formatMonitorMemory(4096, 16384)).toBe('4.0 / 16.0 GB');
    expect(formatMonitorMemory(3276.8, 16384)).toBe('3.2 / 16.0 GB');
    expect(formatMonitorMemory(undefined, 16384)).toBe('—');
    expect(formatMonitorMemory(4096, 0)).toBe('—');
    expect(formatMonitorMemory(Number.NaN, 16384)).toBe('—');
  });
});
