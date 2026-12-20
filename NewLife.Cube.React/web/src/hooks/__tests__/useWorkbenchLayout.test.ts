/**
 * 工作台布局草稿 Hook 单测
 *
 * 覆盖：读取进入快照、草稿只改不发请求、保存成功清脏、保存失败保留草稿可重试、
 * 取消回滚不发请求、恢复默认始终可用且失败保留/重试、迟到的读取响应不覆盖草稿。
 */
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { WidgetLayoutMap } from '@newlifex/cube';
import { useWorkbenchLayout, type WorkbenchLayoutLoader } from '../useWorkbenchLayout';

/** 构造可控布局 loader */
function createLoader(initial: WidgetLayoutMap = {}) {
  return {
    load: vi.fn().mockResolvedValue(initial),
    save: vi.fn().mockResolvedValue(true),
    reset: vi.fn().mockResolvedValue(true),
  } satisfies WorkbenchLayoutLoader;
}

describe('useWorkbenchLayout 布局草稿与保存', () => {
  it('初次读取写入草稿与已保存快照；拖拽/隐藏只改草稿，保存成功才清脏并更新快照', async () => {
    const loader = createLoader({ monitor: { sort: 0, hide: false } });
    const { result } = renderHook(() => useWorkbenchLayout(loader));
    await waitFor(() => expect(result.current.ready).toBe(true));
    expect(result.current.layout).toEqual({ monitor: { sort: 0, hide: false } });
    expect(result.current.savedLayout).toEqual(result.current.layout);
    expect(result.current.dirty).toBe(false);

    const next: WidgetLayoutMap = { monitor: { sort: 0, hide: false }, quickLink: { sort: 1, hide: true } };
    act(() => result.current.setLayout(next));
    expect(result.current.layout).toEqual(next);
    expect(result.current.savedLayout).toEqual({ monitor: { sort: 0, hide: false } });
    expect(result.current.dirty).toBe(true);
    // 草稿阶段不发保存请求（显式点击保存才持久化）
    expect(loader.save).not.toHaveBeenCalled();

    let ok = false;
    await act(async () => {
      ok = await result.current.save();
    });
    expect(ok).toBe(true);
    expect(loader.save).toHaveBeenCalledTimes(1);
    expect(loader.save).toHaveBeenCalledWith(next);
    expect(result.current.dirty).toBe(false);
    expect(result.current.savedLayout).toEqual(next);
    expect(result.current.error).toBeNull();

    // 没有新改动时再次保存不会重复提交
    await act(async () => {
      await result.current.save();
    });
    expect(loader.save).toHaveBeenCalledTimes(1);
  });

  it('保存失败（返回 false）保留草稿与脏状态并暴露错误；重试成功后清错', async () => {
    const loader = createLoader();
    loader.save.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result } = renderHook(() => useWorkbenchLayout(loader));
    await waitFor(() => expect(result.current.ready).toBe(true));

    const draft: WidgetLayoutMap = { monitor: { hide: true } };
    act(() => result.current.setLayout(draft));
    let ok = true;
    await act(async () => {
      ok = await result.current.save();
    });
    expect(ok).toBe(false);
    // 失败不假装成功：草稿仍在、仍然是脏的、错误可见
    expect(result.current.layout).toEqual(draft);
    expect(result.current.savedLayout).toEqual({});
    expect(result.current.dirty).toBe(true);
    expect(result.current.error?.action).toBe('save');
    expect(result.current.saving).toBe(false);

    await act(async () => {
      ok = await result.current.retry();
    });
    expect(ok).toBe(true);
    expect(loader.save).toHaveBeenCalledTimes(2);
    expect(result.current.error).toBeNull();
    expect(result.current.dirty).toBe(false);
    expect(result.current.savedLayout).toEqual(draft);
  });

  it('保存抛出异常同样保留草稿并暴露错误（不误清脏）', async () => {
    const loader = createLoader();
    loader.save.mockRejectedValueOnce(new Error('network down'));
    const { result } = renderHook(() => useWorkbenchLayout(loader));
    await waitFor(() => expect(result.current.ready).toBe(true));

    act(() => result.current.setLayout({ sysInfo: { sort: 0 } }));
    let ok = true;
    await act(async () => {
      ok = await result.current.save();
    });
    expect(ok).toBe(false);
    expect(result.current.dirty).toBe(true);
    expect(result.current.layout).toEqual({ sysInfo: { sort: 0 } });
    expect(result.current.error?.action).toBe('save');
  });

  it('取消修改回滚到已保存快照、清掉失败提示且不调用 save/reset', async () => {
    const saved: WidgetLayoutMap = { monitor: { sort: 0, hide: false } };
    const loader = createLoader(saved);
    loader.save.mockResolvedValueOnce(false);
    const { result } = renderHook(() => useWorkbenchLayout(loader));
    await waitFor(() => expect(result.current.ready).toBe(true));

    act(() => result.current.setLayout({ monitor: { sort: 1, hide: true } }));
    await act(async () => {
      await result.current.save();
    });
    expect(result.current.error?.action).toBe('save');
    expect(result.current.dirty).toBe(true);

    act(() => result.current.cancel());
    expect(result.current.layout).toEqual(saved);
    expect(result.current.savedLayout).toEqual(saved);
    expect(result.current.dirty).toBe(false);
    expect(result.current.error).toBeNull();
    expect(loader.save).toHaveBeenCalledTimes(1);
    expect(loader.reset).not.toHaveBeenCalled();
  });
});

describe('useWorkbenchLayout 恢复默认与迟到响应', () => {
  it('恢复默认失败保留草稿并记录 error，重试成功清空；无隐藏卡/无草稿时仍可再次恢复', async () => {
    const initial: WidgetLayoutMap = { monitor: { sort: 2 } };
    const loader = createLoader(initial);
    loader.reset.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const { result } = renderHook(() => useWorkbenchLayout(loader));
    await waitFor(() => expect(result.current.ready).toBe(true));

    const draft: WidgetLayoutMap = { monitor: { hide: true } };
    act(() => result.current.setLayout(draft));
    let ok = true;
    await act(async () => {
      ok = await result.current.reset();
    });
    expect(ok).toBe(false);
    expect(result.current.error?.action).toBe('reset');
    // 失败保留草稿与已保存快照
    expect(result.current.layout).toEqual(draft);
    expect(result.current.savedLayout).toEqual(initial);
    expect(result.current.dirty).toBe(true);

    await act(async () => {
      ok = await result.current.retry();
    });
    expect(ok).toBe(true);
    expect(loader.reset).toHaveBeenCalledTimes(2);
    expect(result.current.layout).toEqual({});
    expect(result.current.savedLayout).toEqual({});
    expect(result.current.error).toBeNull();
    expect(result.current.dirty).toBe(false);

    // 没有任何隐藏卡，也没有未保存草稿时，恢复默认动作依然有效
    await act(async () => {
      ok = await result.current.reset();
    });
    expect(ok).toBe(true);
    expect(loader.reset).toHaveBeenCalledTimes(3);
  });

  it('迟到的布局读取响应不覆盖用户已经修改的草稿', async () => {
    let resolveLoad!: (layout: WidgetLayoutMap) => void;
    const loader = createLoader();
    loader.load.mockReturnValueOnce(new Promise<WidgetLayoutMap>((resolve) => (resolveLoad = resolve)));
    const { result } = renderHook(() => useWorkbenchLayout(loader));
    expect(result.current.ready).toBe(false);

    const draft: WidgetLayoutMap = { monitor: { hide: true } };
    act(() => result.current.setLayout(draft));
    await act(async () => {
      resolveLoad({ sysInfo: { sort: 1 } });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(result.current.ready).toBe(true);
    expect(result.current.layout).toEqual(draft);
    expect(result.current.savedLayout).toEqual({});
    expect(result.current.dirty).toBe(true);
  });
});
