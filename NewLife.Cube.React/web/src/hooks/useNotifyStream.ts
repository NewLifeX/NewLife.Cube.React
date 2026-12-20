/**
 * 通知实时流（F-03）
 *
 * 顺序：
 * 1. `POST /Notify/StreamTicket` 取一次性票据（访问令牌不放 URL）；
 * 2. `EventSource` 连接 `/Notify/Stream?ticket=…`，接收 `notification` 新消息与 `count` 未读数；
 * 3. 断线指数退避（1s/2s/4s…上限 30s）；达到上限后转为每 60s 慢速重试，并在页面可见/网络恢复时立即重连；
 * 4. SSE 不可用时切换 60s 轮询兜底：同时刷新未读数与增量消息（`/Notify/Count` + `/Notify/Incremental`），
 *    SSE 恢复后停止轮询；卸载/无订阅者时清理连接、重连定时器与轮询定时器。
 *
 * Bell 与通知中心可能同时挂载：模块级共享一条连接与一套定时器，按订阅者引用计数启停，避免重复连接。
 */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getServiceBaseUrl } from '@newlifex/cube';
import { getApiBaseUrl } from '@/api/serviceUrl';
import { notifyApi, type NotifyItem } from '@/api/notify';

/** 实时通道状态 */
export type NotifyStreamStatus = 'connecting' | 'live' | 'polling' | 'off';

export interface NotifyStreamOptions {
  /** 是否启用（登录后） */
  enabled?: boolean;
  /** 未读数变化 */
  onCount?: (count: number) => void;
  /** 收到新消息（SSE 实时推送，或降级轮询拉到的新消息） */
  onNotification?: (item: NotifyItem) => void;
  /**
   * 降级轮询完成或未读数事件到达时触发（即使没有新消息），用于刷新消息列表/最近未读。
   * 与 onNotification 不同，它不携带具体消息，只表示“现在值得重新拉一次消息”。
   */
  onRefresh?: () => void;
}

/** SSE 流完整地址（同源服务路由，不带 /api 前缀） */
function streamUrl(ticket: string, lastId: number): string {
  const base = getServiceBaseUrl(getApiBaseUrl());
  return `${base}/Notify/Stream?ticket=${encodeURIComponent(ticket)}&lastId=${lastId}`;
}

/** 最大连续快速重连次数，超过后只保留轮询 + 慢速重连 */
const MAX_RETRY = 6;
/** 降级轮询间隔（60s） */
const POLL_INTERVAL = 60_000;
/** 快速重连上限（30s） */
const MAX_RETRY_DELAY = 30_000;
/** 达到快速重连上限后的慢速恢复间隔（60s）；visibility/online 可提前触发 */
const RECOVERY_INTERVAL = 60_000;

/** 订阅者的最新 options 引用（每次渲染更新，避免因回调变化重建连接） */
type OptionsRef = { current: NotifyStreamOptions };
const subscribers = new Set<OptionsRef>();
const statusListeners = new Set<() => void>();

let hubStatus: NotifyStreamStatus = 'off';
/** 每次 start/stop 递增；异步回调必须核对代次，避免卸载后旧票据/旧轮询影响新连接 */
let generation = 0;
let source: EventSource | null = null;
let retryTimer: number | null = null;
let pollTimer: number | null = null;
let retry = 0;
let lastId = 0;
let pollInFlightGen: number | null = null;
let ticketPendingGen: number | null = null;
let visibilityHandler: (() => void) | null = null;
let onlineHandler: (() => void) | null = null;

function isActive(gen: number): boolean {
  return gen === generation && subscribers.size > 0;
}

function setHubStatus(next: NotifyStreamStatus): void {
  if (hubStatus === next) return;
  hubStatus = next;
  for (const listener of Array.from(statusListeners)) {
    try {
      listener();
    } catch {
      // 单个监听器异常不影响其它订阅者
    }
  }
}

function subscribeStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

function getStatusSnapshot(): NotifyStreamStatus {
  return hubStatus;
}

function emitCount(count: number): void {
  for (const ref of Array.from(subscribers)) {
    try {
      ref.current.onCount?.(count);
    } catch {
      // 单个订阅者回调异常不影响其它订阅者
    }
  }
}

function emitNotification(item: NotifyItem): void {
  for (const ref of Array.from(subscribers)) {
    try {
      ref.current.onNotification?.(item);
    } catch {
      // 同上
    }
  }
}

function emitRefresh(): void {
  for (const ref of Array.from(subscribers)) {
    try {
      ref.current.onRefresh?.();
    } catch {
      // 同上
    }
  }
}

function clearRetryTimer(): void {
  if (retryTimer !== null) {
    window.clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function stopSource(): void {
  if (!source) return;
  const current = source;
  source = null;
  current.onerror = null;
  current.close();
}

function stopFallbackPolling(): void {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

/** 只刷新未读数（启动校准 / SSE 新消息到达后立即校准角标） */
async function refreshCount(gen: number): Promise<void> {
  try {
    const res = await notifyApi.count();
    if (!isActive(gen)) return;
    const count = res?.data?.count;
    if (typeof count === 'number') emitCount(count);
  } catch {
    // 计数失败静默，下一次事件或轮询继续
  }
}

/**
 * 降级轮询：同时拉未读数与 lastId 之后的增量消息。
 * 拉到新消息时逐条通知订阅者，并统一触发一次 onRefresh 让列表/最近未读重新对齐。
 */
async function fallbackPoll(gen: number): Promise<void> {
  if (!isActive(gen) || pollInFlightGen === gen) return;
  pollInFlightGen = gen;
  try {
    const [countResult, incrementalResult] = await Promise.allSettled([notifyApi.count(), notifyApi.incremental(lastId)]);
    if (!isActive(gen)) return;
    let anyOk = false;

    if (countResult.status === 'fulfilled') {
      anyOk = true;
      const count = countResult.value?.data?.count;
      if (typeof count === 'number') emitCount(count);
    }

    if (incrementalResult.status === 'fulfilled') {
      anyOk = true;
      const list = incrementalResult.value?.data;
      if (Array.isArray(list)) {
        const fresh = list
          .filter((item): item is NotifyItem => !!item && typeof item.id === 'number' && item.id > lastId)
          .sort((a, b) => a.id - b.id);
        for (const item of fresh) {
          // 多条乱序/重复时按 id 严格递增推进，避免重复通知同一条消息
          if (item.id <= lastId) continue;
          lastId = item.id;
          emitNotification(item);
        }
      }
    }

    if (anyOk) emitRefresh();
  } finally {
    if (pollInFlightGen === gen) pollInFlightGen = null;
  }
}

function startFallbackPolling(gen: number): void {
  if (!isActive(gen)) return;
  setHubStatus('polling');
  if (pollTimer !== null) return;
  pollTimer = window.setInterval(() => {
    if (isActive(gen)) void fallbackPoll(gen);
  }, POLL_INTERVAL);
  // 断线后立即补拉一次，不必等满第一个 60s
  void fallbackPoll(gen);
}

function handleFailure(gen: number): void {
  if (!isActive(gen)) return;
  stopSource();
  clearRetryTimer();
  retry += 1;
  startFallbackPolling(gen);

  const slowRecovery = retry > MAX_RETRY;
  const delay = slowRecovery ? RECOVERY_INTERVAL : Math.min(MAX_RETRY_DELAY, 1000 * 2 ** (retry - 1));
  retryTimer = window.setTimeout(() => {
    retryTimer = null;
    if (!isActive(gen)) return;
    if (slowRecovery) retry = MAX_RETRY;
    void connect(gen);
  }, delay);
}

async function connect(gen: number): Promise<void> {
  if (!isActive(gen) || source || ticketPendingGen === gen) return;
  ticketPendingGen = gen;
  if (retry === 0) setHubStatus('connecting');
  else if (hubStatus === 'live') setHubStatus('connecting');

  try {
    const ticketRes = await notifyApi.streamTicket();
    if (!isActive(gen)) return;
    const ticket = ticketRes?.data?.ticket;
    if (!ticket) throw new Error('no ticket');

    stopSource();
    const es = new EventSource(streamUrl(ticket, lastId));
    source = es;

    es.addEventListener('open', () => {
      if (!isActive(gen) || source !== es) return;
      retry = 0;
      clearRetryTimer();
      stopFallbackPolling();
      setHubStatus('live');
    });

    es.addEventListener('notification', (ev) => {
      if (!isActive(gen) || source !== es) return;
      try {
        const item = JSON.parse((ev as MessageEvent).data) as NotifyItem;
        if (!item || typeof item.id !== 'number') return;
        if (item.id > lastId) lastId = item.id;
        emitNotification(item);
        // 新消息到达后立刻校准未读数（后端 count 事件另有最多 10s 的延迟）
        void refreshCount(gen);
      } catch {
        // 非法消息体忽略
      }
    });

    es.addEventListener('count', (ev) => {
      if (!isActive(gen) || source !== es) return;
      try {
        const payload = JSON.parse((ev as MessageEvent).data) as { count?: number };
        if (typeof payload?.count !== 'number') return;
        emitCount(payload.count);
        // 其它终端已读/新消息都会改变未读数：让消息列表与最近未读同步刷新
        emitRefresh();
      } catch {
        // 忽略非法计数
      }
    });

    es.onerror = () => {
      if (!isActive(gen) || source !== es) return;
      handleFailure(gen);
    };
  } catch {
    if (isActive(gen)) handleFailure(gen);
  } finally {
    if (ticketPendingGen === gen) ticketPendingGen = null;
  }
}

/** 页面重新可见或网络恢复：立即刷新消息，并在降级状态立即重连（重置快速重试额度） */
function resume(gen: number): void {
  if (!isActive(gen)) return;
  if (source) {
    // SSE 仍连着：补刷一次消息与计数即可
    void fallbackPoll(gen);
    return;
  }
  clearRetryTimer();
  retry = 0;
  void connect(gen);
  if (pollTimer !== null) void fallbackPoll(gen);
}

function startHub(): void {
  generation += 1;
  const gen = generation;
  retry = 0;
  lastId = 0;
  pollInFlightGen = null;
  ticketPendingGen = null;
  source = null;
  retryTimer = null;
  pollTimer = null;

  visibilityHandler = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    resume(gen);
  };
  onlineHandler = () => resume(gen);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibilityHandler);
  if (typeof window !== 'undefined') window.addEventListener('online', onlineHandler);

  void refreshCount(gen);
  void connect(gen);
}

function stopHub(): void {
  // 递增代次，让所有在途请求/回调失效
  generation += 1;
  stopSource();
  clearRetryTimer();
  stopFallbackPolling();
  pollInFlightGen = null;
  ticketPendingGen = null;
  retry = 0;
  lastId = 0;
  if (visibilityHandler && typeof document !== 'undefined') {
    document.removeEventListener('visibilitychange', visibilityHandler);
  }
  if (onlineHandler && typeof window !== 'undefined') window.removeEventListener('online', onlineHandler);
  visibilityHandler = null;
  onlineHandler = null;
  setHubStatus('off');
}

function addSubscriber(ref: OptionsRef): () => void {
  subscribers.add(ref);
  if (subscribers.size === 1) startHub();
  return () => {
    if (!subscribers.delete(ref)) return;
    if (subscribers.size === 0) stopHub();
  };
}

/**
 * 订阅通知实时流（Bell 与通知中心共享同一条连接）
 *
 * @param options 开关与回调
 * @returns 当前通道状态
 */
export function useNotifyStream(options: NotifyStreamOptions = {}): NotifyStreamStatus {
  const { enabled = true } = options;
  const optionsRef = useRef<NotifyStreamOptions>(options);
  optionsRef.current = options;
  const status = useSyncExternalStore(subscribeStatus, getStatusSnapshot, () => 'off' as const);

  useEffect(() => {
    if (!enabled) return;
    return addSubscriber(optionsRef);
  }, [enabled]);

  return enabled ? status : 'off';
}

export default useNotifyStream;
