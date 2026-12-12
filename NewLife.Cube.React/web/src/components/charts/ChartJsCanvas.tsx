/**
 * Chart.js 画布
 *
 * 后端 `renderer: "chartjs"` 的图表走这里。Chart.js 与 ECharts 的配置结构不同，
 * 因此后端为 chartjs 声明的图需返回：
 *
 * ```jsonc
 * { "type": "line" | "bar" | "doughnut" | "matrix", "data": {...}, "options": {...} }
 * ```
 *
 * 按需注册控制器与元素，未用到的图型不会打进产物。
 */
import { useEffect, useRef } from 'react';
import {
  Chart,
  LineController,
  BarController,
  DoughnutController,
  LineElement,
  PointElement,
  BarElement,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
// 热力矩阵由独立插件提供，控制器/元素从中注册
import { MatrixController, MatrixElement } from 'chartjs-chart-matrix';

Chart.register(
  LineController,
  BarController,
  DoughnutController,
  LineElement,
  PointElement,
  BarElement,
  ArcElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
  Filler,
  MatrixController,
  MatrixElement,
);

export interface ChartJsCanvasProps {
  option: Record<string, unknown>;
}

/** 从 CSS 变量读主题色，跟随魔方深色/浅色主题，不硬编码 */
function themeColors() {
  const style = getComputedStyle(document.documentElement);
  return {
    text: pick('--el-text-color-regular', '#606266'),
    grid: pick('--el-border-color-lighter', 'rgba(128,128,128,0.18)'),
    primary: pick('--el-color-primary', '#409eff'),
  };
  function pick(name: string, fallback: string) {
    return style.getPropertyValue(name).trim() || fallback;
  }
}

export default function ChartJsCanvas({ option }: ChartJsCanvasProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<Chart | null>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !option) return;

    const colors = themeColors();
    const type = (option.type as string) ?? 'line';
    const data = (option.data as Record<string, unknown>) ?? {};
    const options = (option.options as Record<string, unknown>) ?? {};

    // 后端只给数据，不管配色：环形/饼图需要一组颜色，矩阵的点色已由后端算好
    const palette = [
      colors.primary,
      '#67C23A',
      '#E6A23C',
      '#F56C6C',
      '#909399',
      '#9B59B6',
      '#16A085',
      '#2C3E50',
    ];
    const datasets = (data.datasets as Record<string, unknown>[] | undefined)?.map((ds) => {
      if (type === 'matrix') return ds;
      // 环形/饼/柱：每个数据点一个颜色；折线：单色描边
      if (type === 'doughnut' || type === 'pie' || type === 'bar') {
        return { ...ds, backgroundColor: palette, borderColor: palette };
      }
      return { ...ds, borderColor: palette[0], backgroundColor: 'rgba(64,158,255,0.18)' };
    });

    // 统一注入主题：深色主题下不设颜色会白底白字
    const themed = {
      ...options,
      color: colors.text,
      scales: {
        x: { ticks: { color: colors.text }, grid: { color: colors.grid } },
        y: { ticks: { color: colors.text }, grid: { color: colors.grid } },
        ...((options.scales as Record<string, unknown>) ?? {}),
      },
    };

    chart.current?.destroy();
    chart.current = new Chart(el, {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      type: type as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      data: { ...data, datasets: datasets ?? data.datasets } as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      options: themed as any,
    });

    return () => {
      chart.current?.destroy();
      chart.current = null;
    };
  }, [option]);

  return <canvas ref={canvas} style={{ width: '100%', height: '100%', display: 'block' }} />;
}
