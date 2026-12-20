/**
 * 工作台数据 Hook（命名与 MVC 版工作台统一为 Dashboard，视图 Index/Dashboard）
 *
 * 数据加载与监控采样统一走共享包 `createWorkbenchLoader`（@newlifex/cube），
 * 皮肤只保留状态与渲染：
 * - 聚合数据失败时暴露 `error`，并保留已成功加载的旧数据（不伪造 KPI）；
 * - 监控采样按调用方传入的 `enabled` 启停，仅工作台存在且可见 Monitor 卡时轮询。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  appendMonitorPoint,
  createWorkbenchLoader,
  MONITOR_POLL_INTERVAL,
  type MonitorPoint,
  type WorkbenchData,
  type WorkbenchKpi,
  type WorkbenchQuickLink,
  type WorkbenchWidget,
} from '@newlifex/cube';
import { api } from '@/api';

/** 工作台 KPI 卡（共享契约 `WorkbenchKpi`） */
export type DashboardKpi = WorkbenchKpi;

/** 快捷入口（共享契约 `WorkbenchQuickLink`） */
export type DashboardQuickLink = WorkbenchQuickLink;

/** 个人资料（共享契约 `WorkbenchData` 的 profile 节点） */
export type DashboardProfile = NonNullable<WorkbenchData['profile']>;

/** 登录与在线（LoginLog 部件数据） */
export interface DashboardLoginLog {
  logins?: {
    createTime?: string;
    userName?: string;
    action?: string;
    createIP?: string;
  }[];
  onlines?: {
    name?: string;
    createTime?: string;
    oAuthProvider?: string;
  }[];
}

/** 快捷入口部件数据（QuickLink） */
export interface DashboardQuickLinkData {
  links?: DashboardQuickLink[];
}

/**
 * 内容部件（共享契约 `WorkbenchWidget`，对齐 MVC WidgetAttribute）
 * data 按 widgetType 解释：Content=业务数据 / Kv=键值字典 / Chart=null（前端独立轮询 MonitorData）
 */
export type DashboardWidget = WorkbenchWidget;

/** 工作台聚合数据（共享契约 `WorkbenchData`） */
export type DashboardData = WorkbenchData;

/** 当前在线会话（LoginLog 部件 onlines 节点，服务器信息页「会话」区块使用） */
export interface DashboardSession {
  /** 行键 */
  key: string;
  /** 用户账号 */
  name?: string;
  /** 上线时间 */
  createTime?: string;
  /** 登录方式 */
  provider?: string;
}

export interface UseDashboardResult {
  /** 最近一次成功加载的聚合数据；首次失败或加载中为 null，刷新失败时保留旧数据 */
  data: DashboardData | null;
  /** 是否正在加载（含首次加载与刷新） */
  loading: boolean;
  /** 最近一次加载失败的原因；成功后清空 */
  error: string | null;
  /** 重新加载聚合数据（失败保留旧数据） */
  reload: () => Promise<void>;
  /** 拉取一次监控快照（共享 loader，已解析为 `MonitorPoint`） */
  pollMonitor: () => Promise<MonitorPoint | null>;
  /** 当前在线会话 */
  sessions: DashboardSession[];
}

/** 工作台聚合数据加载失败兜底文案（本地消息，不改词表） */
const DASHBOARD_LOAD_FAILED = '工作台数据加载失败，请稍后重试';
/** 监控单次采样失败兜底文案（本地消息，不改词表） */
const MONITOR_SAMPLE_FAILED = '监控采样失败，请稍后重试';

/** 从异常或业务错误中提取可展示文本 */
function errorText(err: unknown, fallback: string): string {
  if (typeof err === 'string' && err.trim()) return err.trim();
  if (err && typeof err === 'object' && 'message' in err) {
    const message = (err as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) return message.trim();
  }
  return fallback;
}

/**
 * 加载工作台聚合数据
 *
 * 首次失败时 `data` 保持 null 且 `error` 有值；已有旧数据后刷新失败只写 `error`，
 * 旧数据继续保留供页面展示并给出警告。并发刷新以最后一次请求为准。
 *
 * @returns 工作台数据 / 加载状态 / 错误文本 / 刷新函数 / 监控采样函数 / 在线会话
 */
export function useDashboard(): UseDashboardResult {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loader = useMemo(() => createWorkbenchLoader(api), []);
  const requestSeq = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // 卸载后让在途响应失效，避免回到页面时旧响应覆盖新状态
      requestSeq.current += 1;
    };
  }, []);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const res = await loader.load();
      if (!mounted.current || seq !== requestSeq.current) return;
      if (res?.data) {
        setData(res.data);
        setError(null);
      } else {
        // 失败时不动 data：首次失败保持 null，刷新失败保留旧数据
        setError(res?.error ? String(res.error) : DASHBOARD_LOAD_FAILED);
      }
    } catch (err) {
      if (!mounted.current || seq !== requestSeq.current) return;
      setError(errorText(err, DASHBOARD_LOAD_FAILED));
    } finally {
      if (mounted.current && seq === requestSeq.current) setLoading(false);
    }
  }, [loader]);

  useEffect(() => {
    void load();
  }, [load]);

  // 当前在线会话（K-05 服务器信息页「会话」区块）。直接复用最近一次成功加载的聚合数据，
  // 不再重复请求 Dashboard；聚合加载失败时保持空数组，不影响服务器信息其余区块。
  const sessions = useMemo<DashboardSession[]>(() => {
    const loginLog = (data?.widgets ?? []).find((w) => w.name === 'LoginLog');
    const onlines = (loginLog?.data as DashboardLoginLog | null | undefined)?.onlines ?? [];
    return onlines.map((o, i) => ({
      key: `${o.name ?? ''}-${o.createTime ?? ''}-${i}`,
      name: o.name,
      createTime: o.createTime,
      provider: o.oAuthProvider,
    }));
  }, [data]);

  return { data, loading, error, reload: load, pollMonitor: loader.pollMonitor, sessions };
}

/** 监控轮询 Hook 返回值 */
export interface UseMonitorPollingResult {
  /** 累计的监控点（最多由共享 appendMonitorPoint 限制） */
  points: MonitorPoint[];
  /** 最新一个监控点 */
  latest: MonitorPoint | null;
  /** 是否正在手动采样（自动轮询不闪按钮 loading） */
  refreshing: boolean;
  /** 最近一次采样错误（成功后清空） */
  error: string | null;
  /** 手动采样一次；与自动轮询共享在途去重 */
  refresh: () => Promise<boolean>;
}

/**
 * 监控百分比文本：限制在 0-100，保留一位小数并去掉无意义的 `.0`
 *
 * @param value 百分比数值
 * @returns 形如 `42.5%`；无有效数值返回 `—`
 */
export function formatMonitorPercent(value?: number | null): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const clamped = Math.min(100, Math.max(0, value));
  const fixed = clamped.toFixed(1);
  return `${fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed}%`;
}

/**
 * 监控内存绝对读数：由 MB 换算为 GB，保留一位小数
 *
 * @param used 已用内存（MB）
 * @param total 总内存（MB）
 * @returns 形如 `3.2 / 15.9 GB`；数据不完整返回 `—`
 */
export function formatMonitorMemory(used?: number | null, total?: number | null): string {
  if (
    used === null ||
    used === undefined ||
    total === null ||
    total === undefined ||
    !Number.isFinite(used) ||
    !Number.isFinite(total) ||
    total <= 0
  ) {
    return '—';
  }
  const gb = (value: number) => (Math.max(0, value) / 1024).toFixed(1);
  return `${gb(used)} / ${gb(total)} GB`;
}

/**
 * 监控轮询：仅在 `enabled` 为 true 时立即采样并按间隔轮询；隐藏/卸载清理定时器。
 *
 * - 在途请求未返回时跳过本轮，避免慢接口堆积请求；
 * - 手动 `refresh` 与自动轮询共用同一在途请求；
 * - 停用期间保留已累计的点，重新启用后继续追加。
 *
 * @param pollMonitor 单次采样函数
 * @param enabled 是否启用轮询（存在且可见 Monitor 卡）
 * @param interval 轮询间隔（毫秒）
 * @returns 监控点 / 最新读数 / 手动采样状态 / 采样错误 / 手动采样函数
 */
export function useMonitorPolling(
  pollMonitor: () => Promise<MonitorPoint | null>,
  enabled: boolean,
  interval = MONITOR_POLL_INTERVAL,
): UseMonitorPollingResult {
  const [points, setPoints] = useState<MonitorPoint[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef(pollMonitor);
  pollRef.current = pollMonitor;
  const mountedRef = useRef(true);
  const inFlightRef = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const sample = useCallback((): Promise<boolean> => {
    if (inFlightRef.current) return inFlightRef.current;
    const run = (async (): Promise<boolean> => {
      try {
        const point = await pollRef.current();
        if (!mountedRef.current) return false;
        if (!point) {
          setError(MONITOR_SAMPLE_FAILED);
          return false;
        }
        setError(null);
        setPoints((prev) => appendMonitorPoint(prev, point));
        return true;
      } catch {
        if (mountedRef.current) setError(MONITOR_SAMPLE_FAILED);
        return false;
      } finally {
        inFlightRef.current = null;
      }
    })();
    inFlightRef.current = run;
    return run;
  }, []);

  const refresh = useCallback(async (): Promise<boolean> => {
    if (!mountedRef.current) return false;
    setRefreshing(true);
    try {
      return await sample();
    } finally {
      if (mountedRef.current) setRefreshing(false);
    }
  }, [sample]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    const tick = () => {
      if (!disposed) void sample();
    };
    tick();
    const timer = window.setInterval(tick, interval);
    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }, [enabled, interval, sample]);

  const latest = points.length ? points[points.length - 1] : null;
  return { points, latest, refreshing, error, refresh };
}

export default useDashboard;
