/**
 * 工作台数据 Hook（命名与 MVC 版工作台统一为 Dashboard，视图 Index/Dashboard）
 *
 * 数据加载与监控轮询统一走共享包 `createWorkbenchLoader`（@newlifex/cube），
 * 皮肤只保留状态与渲染；接口不可用时自动降级为空数据（页面继续用菜单/用户信息渲染，不白屏）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createWorkbenchLoader,
  WORKBENCH_DASHBOARD_ACTION,
  WORKBENCH_TYPE,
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
  data: DashboardData | null;
  loading: boolean;
  reload: () => Promise<void>;
  /** 拉取一次监控快照（共享 loader，已解析为 `MonitorPoint`） */
  pollMonitor: () => Promise<MonitorPoint | null>;
  /** 当前在线会话 */
  sessions: DashboardSession[];
}

/**
 * 加载工作台聚合数据
 *
 * @returns 工作台数据 / 加载状态 / 刷新函数 / 监控轮询函数
 */
export function useDashboard(): UseDashboardResult {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const loader = useMemo(() => createWorkbenchLoader(api), []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loader.load();
      if (res.data) setData(res.data);
    } catch {
      // 接口不可用（旧版后端）：降级为空数据
    } finally {
      setLoading(false);
    }
  }, [loader]);

  useEffect(() => {
    void load();
  }, [load]);

  // 当前在线会话（K-05 服务器信息页「会话」区块）。后端工作台聚合 `Admin/Index/Dashboard`
  // 的 LoginLog 部件同时下发最近登录与在线列表；共享 loader 未暴露该节点，这里按同一端点补充读取，
  // 失败时保持空数组（会话区块显示「暂无数据」），不影响工作台与服务器信息其余区块。
  const [sessions, setSessions] = useState<DashboardSession[]>([]);
  useEffect(() => {
    let cancelled = false;
    api.client
      .get(`${WORKBENCH_TYPE}/${WORKBENCH_DASHBOARD_ACTION}`)
      .then((res) => {
        if (cancelled) return;
        const body = res?.data as { data?: DashboardData } | DashboardData | undefined;
        const dashboard = (body && 'data' in body ? body.data : body) as DashboardData | undefined;
        const loginLog = (dashboard?.widgets ?? []).find((w) => w.name === 'LoginLog');
        const onlines = (loginLog?.data as DashboardLoginLog | null | undefined)?.onlines ?? [];
        setSessions(
          onlines.map((o, i) => ({
            key: `${o.name ?? ''}-${o.createTime ?? ''}-${i}`,
            name: o.name,
            createTime: o.createTime,
            provider: o.oAuthProvider,
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  return { data, loading, reload: load, pollMonitor: loader.pollMonitor, sessions };
}

export default useDashboard;
