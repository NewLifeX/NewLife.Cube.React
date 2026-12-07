/**
 * 系统信息读取 Hook（服务器信息页 K-05 / SPA-65 的数据源）
 *
 * 服务器信息页需要「服务器 / 程序集 / 进程模块 / 服务器变量」多块数据，
 * 后端 `/Admin/Index/*` 已提供全部端点；本 Hook 负责并发拉取、逐块容错与统一重载，
 * 单个接口失败不阻塞其它区块（页面仍可展示其余信息，不白屏）。
 */
import { useCallback, useEffect, useState } from 'react';
import {
  fetchAssemblies,
  fetchProcessModules,
  fetchServerVars,
  type AssemblyItem,
  type ProcessModuleItem,
  type ServerVarResult,
} from '@/api/admin';
import { api } from '@/api';

/** 服务器基本信息（对应后端 `BuildServerInfo` 返回字段） */
export interface ServerInfo {
  /** 应用系统（当前 URL） */
  system?: string;
  /** 内容根目录 */
  path?: string;
  /** 主机头 */
  host?: string;
  /** 本地地址 */
  local?: string;
  /** 远程地址 */
  remote?: string;
  /** 应用程序（进程名） */
  application?: string;
  /** 应用命令行 */
  applicationTitle?: string;
  /** .Net 框架版本 */
  version?: string;
  /** 操作系统名称 */
  os?: string;
  /** 操作系统版本 */
  osVersion?: string;
  /** 机器标识 */
  machineId?: string;
  /** 机器型号 */
  machineProduct?: string;
  /** CPU 信息 */
  cpu?: string;
  /** 运行时间 */
  openTime?: string;
  /** 服务器时间 */
  serverTime?: string;
  /** 内存信息 */
  memory?: string;
  /** 进程时间 */
  processTime?: string;
  /** GC 设置 */
  gc?: string;
}

/** 各区块加载状态 */
export interface ServerInfoState {
  /** 服务器基本信息 */
  info: ServerInfo | null;
  /** 服务器变量 */
  vars: ServerVarResult | null;
  /** 程序集列表 */
  assemblies: AssemblyItem[];
  /** 进程模块列表 */
  processes: ProcessModuleItem[];
  /** 是否加载中 */
  loading: boolean;
  /** 基本信息错误 */
  error: string;
  /** 程序集与进程模块是否包含全部模块（true=含 Microsoft 模块） */
  includeAll: boolean;
  /** 设置「全部/仅用户模块」并重新加载程序集与进程模块 */
  setIncludeAll: (all: boolean) => void;
  /** 重新加载全部数据 */
  reload: () => void;
}

/** 从后端信封中取出业务数据（兼容 axios 包装与直接返回） */
function payload<T>(res: { data?: unknown }): T | null {
  const body = res?.data as { data?: T } | T | undefined;
  if (body && typeof body === 'object' && 'data' in (body as Record<string, unknown>))
    return ((body as { data?: T }).data ?? null) as T | null;
  return (body as T) ?? null;
}

/**
 * 读取服务器信息各区块
 *
 * @returns 各区块数据、加载状态与重载函数
 */
export function useServerInfo(): ServerInfoState {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [vars, setVars] = useState<ServerVarResult | null>(null);
  const [assemblies, setAssemblies] = useState<AssemblyItem[]>([]);
  const [processes, setProcesses] = useState<ProcessModuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [includeAll, setIncludeAll] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    // 基本信息决定整页是否可用，失败展示错误与重试；其余区块失败只留空
    const infoTask = api.client
      .get('/Admin/Index/Main')
      .then((res) => {
        if (!cancelled) {
          setInfo(payload<ServerInfo>(res) ?? null);
          setError('');
        }
      })
      .catch(() => {
        if (!cancelled) setError('failed');
      });

    const varsTask = fetchServerVars()
      .then((res) => {
        if (!cancelled) setVars(res);
      })
      .catch(() => undefined);

    const model = includeAll ? ('All' as const) : undefined;
    const asmTask = fetchAssemblies(model)
      .then((list) => {
        if (!cancelled) setAssemblies(list);
      })
      .catch(() => undefined);

    const procTask = fetchProcessModules(model)
      .then((list) => {
        if (!cancelled) setProcesses(list);
      })
      .catch(() => undefined);

    void Promise.allSettled([infoTask, varsTask, asmTask, procTask]).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [includeAll, tick]);

  const reload = useCallback(() => setTick((v) => v + 1), []);

  return { info, vars, assemblies, processes, loading, error, includeAll, setIncludeAll, reload };
}

export default useServerInfo;
