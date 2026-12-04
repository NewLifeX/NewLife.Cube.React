/**
 * 通知实时流（F-03）
 *
 * 顺序：
 * 1. `POST /Notify/StreamTicket` 取一次性票据（访问令牌不放 URL）；
 * 2. `EventSource` 连接 `/Notify/Stream?ticket=…`，接收 `notification` 新消息与 `count` 未读数；
 * 3. 断线指数退避（1s/2s/4s…上限 30s）；
 * 4. SSE 不可用或多次失败时切换 60s 轮询 `/Notify/Count` 兜底（轮询始终保留作为安全网）。
 */
import { useEffect, useState } from 'react';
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
  /** 收到新消息 */
  onNotification?: (item: NotifyItem) => void;
}

/** SSE 流完整地址（同源服务路由，不带 /api 前缀） */
function streamUrl(ticket: string, lastId: number): string {
  const base = getServiceBaseUrl(getApiBaseUrl());
  return `${base}/Notify/Stream?ticket=${encodeURIComponent(ticket)}&lastId=${lastId}`;
}

/** 最大重连次数，超过后只保留轮询 */
const MAX_RETRY = 6;
/** 轮询间隔（60s） */
const POLL_INTERVAL = 60_000;

/**
 * 订阅通知实时流
 *
 * @param options 开关与回调
 * @returns 当前通道状态
 */
export function useNotifyStream({ enabled = true, onCount, onNotification }: NotifyStreamOptions = {}): NotifyStreamStatus {
  const [status, setStatus] = useState<NotifyStreamStatus>('off');

  useEffect(() => {
    if (!enabled) {
      setStatus('off');
      return;
    }

    let disposed = false;
    let source: EventSource | null = null;
    let retry = 0;
    let timer: number | undefined;
    let lastId = 0;

    const stopSource = () => {
      source?.close();
      source = null;
    };

    const poll = async () => {
      try {
        const res = await notifyApi.count();
        if (!disposed && typeof res?.data?.count === 'number') onCount?.(res.data.count);
      } catch {
        // 轮询失败静默，下一次继续
      }
    };

    const connect = async () => {
      if (disposed) return;
      setStatus(retry === 0 ? 'connecting' : status === 'live' ? 'connecting' : 'polling');
      try {
        const ticketRes = await notifyApi.streamTicket();
        const ticket = ticketRes?.data?.ticket;
        if (!ticket) throw new Error('no ticket');
        if (disposed) return;

        stopSource();
        source = new EventSource(streamUrl(ticket, lastId));
        source.addEventListener('open', () => {
          retry = 0;
          if (!disposed) setStatus('live');
        });
        source.addEventListener('notification', (ev) => {
          if (disposed) return;
          try {
            const item = JSON.parse((ev as MessageEvent).data) as NotifyItem;
            if (item?.id && item.id > lastId) lastId = item.id;
            onNotification?.(item);
          } catch {
            // 非法消息体忽略
          }
        });
        source.addEventListener('count', (ev) => {
          if (disposed) return;
          try {
            const data = JSON.parse((ev as MessageEvent).data) as { count?: number };
            if (typeof data?.count === 'number') onCount?.(data.count);
          } catch {
            // 忽略
          }
        });
        source.onerror = () => {
          if (disposed) return;
          stopSource();
          retry += 1;
          if (retry > MAX_RETRY) {
            // 多次失败：只保留轮询兜底，避免无休止重连刷屏
            setStatus('polling');
            return;
          }
          const delay = Math.min(30_000, 1000 * 2 ** (retry - 1));
          timer = window.setTimeout(() => void connect(), delay);
        };
      } catch {
        if (disposed) return;
        retry += 1;
        if (retry > MAX_RETRY) {
          setStatus('polling');
          return;
        }
        const delay = Math.min(30_000, 1000 * 2 ** (retry - 1));
        timer = window.setTimeout(() => void connect(), delay);
      }
    };

    // 轮询兜底始终开启（SSE 可用时也每 60s 校准一次未读数，成本可控）
    void poll();
    const countTimer = window.setInterval(() => void poll(), POLL_INTERVAL);
    void connect();

    return () => {
      disposed = true;
      stopSource();
      if (timer) window.clearTimeout(timer);
      if (countTimer) window.clearInterval(countTimer);
      setStatus('off');
    };
    // 回调按引用变化重建连接代价高：仅依赖 enabled，回调由调用方保持稳定引用
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled]);

  return status;
}

export default useNotifyStream;
