/**
 * ECharts 画布（React 版）
 *
 * 默认渲染器。后端不写 `renderer` 时用它。与 Vue 侧 ChartCanvas 职责相同：
 * 收一份 option，管实例生命周期，跟随主题重绘。
 */
import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';

export interface EchartsCanvasProps {
  option: Record<string, unknown>;
}

/** 从 CSS 变量读主题色，避免硬编码 */
function themeOf(): Record<string, unknown> {
  const style = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  return {
    color: [
      pick('--el-color-primary', '#409eff'),
      '#67C23A',
      '#E6A23C',
      '#F56C6C',
      '#909399',
      '#9B59B6',
      '#16A085',
      '#2C3E50',
    ],
    textStyle: { color: pick('--el-text-color-regular', '#606266') },
    backgroundColor: 'transparent',
  };
}

export default function EchartsCanvas({ option }: EchartsCanvasProps) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;

    chart.current = echarts.init(el, themeOf() as never);
    const onResize = () => chart.current?.resize();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chart.current) return;
    // notMerge=true：换图时清掉上一次的系列，避免残留
    chart.current.setOption(option as never, true);
  }, [option]);

  return <div ref={box} style={{ width: '100%', height: '100%', minHeight: 200 }} />;
}
