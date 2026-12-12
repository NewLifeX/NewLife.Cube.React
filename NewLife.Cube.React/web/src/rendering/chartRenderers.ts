/**
 * 图表渲染器注册表
 *
 * 后端 `meta.charts[].renderer` 决定用哪个库画。**缺省（不写）用默认渲染器**，
 * 因为后端不知道前端装了什么，写死会缩小接口适用范围。
 *
 * 与 Vue 皮肤共用同一套契约（`@newlifex/cube` 的 `chart/visual`），只是渲染组件各写一份。
 */
import { lazy, type ComponentType } from 'react';

/** 默认渲染器。不写 renderer 时用它 */
export const DEFAULT_RENDERER = 'echarts';

export interface ChartRendererProps {
  option: Record<string, unknown>;
}

/**
 * 渲染器表。key 与后端 `renderer` 字段值一致（小写）。
 * 用 React.lazy 延迟加载：Chart.js 与 ECharts 都不该进首屏包。
 */
const registry: Record<string, ComponentType<ChartRendererProps>> = {};

/** 登记渲染器。皮肤初始化时调用，便于宿主按需扩展 */
export function registerRenderer(name: string, component: ComponentType<ChartRendererProps>): void {
  registry[name.trim().toLowerCase()] = component;
}

/**
 * 内置渲染器在模块加载时登记。
 * ECharts 是默认渲染器（不写 renderer 时的兜底）；Chart.js 用于轻量图；
 * AntV 用于统计对比类图（横向柱、分组柱）。
 */
registerRenderer(DEFAULT_RENDERER, lazy(() => import('@/components/charts/EchartsCanvas')));
registerRenderer('chartjs', lazy(() => import('@/components/charts/ChartJsCanvas')));
registerRenderer('antv', lazy(() => import('@/components/charts/AntvCanvas')));

/** 已登记的渲染器名 */
export function supportedRenderers(): string[] {
  return Object.keys(registry);
}

/** 按声明解析渲染器组件；返回 null 表示本端不支持，由调用方显示「不支持的渲染器」 */
export function resolveRenderer(name: string | undefined): ComponentType<ChartRendererProps> | null {
  const key = (name ?? '').trim().toLowerCase() || DEFAULT_RENDERER;
  return registry[key] ?? null;
}
