/**
 * AntV G2Plot 画布（React 版）
 *
 * 后端 `renderer: "antv"` 的图表走这里。G2Plot 是「图型 + 数据 + 配置」模型，
 * 后端为 antv 声明的图需返回 `{ type, options }`。
 *
 * 只按需引入用到的图型，未用到的类型不会打进产物。
 */
import { useEffect, useRef } from 'react';
import { Area, Bar, Column, Line } from '@antv/g2plot';

export interface AntvCanvasProps {
  option: Record<string, unknown>;
}

interface AntvConfig {
  type?: string;
  options?: Record<string, unknown>;
}

interface PlotInstance {
  destroy: () => void;
  render?: () => void;
}

/** 图型名 → 构造器。各图型 options 类型互不相同，这里按结构存储后转型调用 */
const PLOTS: Record<string, new (el: HTMLElement, options: never) => PlotInstance> = {
  area: Area,
  bar: Bar,
  column: Column,
  line: Line,
};

export default function AntvCanvas({ option }: AntvCanvasProps) {
  const root = useRef<HTMLDivElement>(null);
  const plot = useRef<PlotInstance | null>(null);

  useEffect(() => {
    const el = root.current;
    if (!el) return;

    const { type, options } = (option ?? {}) as AntvConfig;
    const Plot = PLOTS[(type ?? '').toLowerCase()];
    if (!Plot) return;

    // G2Plot 不认零尺寸容器：卡片栅格布局后高度可能还没算出来，显式量一次
    const width = el.clientWidth;
    const height = el.clientHeight;
    const size = width > 0 && height > 0 ? { width, height } : { autoFit: true };

    plot.current?.destroy();
    plot.current = new Plot(el, { ...size, ...(options ?? {}) } as never);
    const timer = window.setTimeout(() => plot.current?.render?.(), 0);

    return () => {
      window.clearTimeout(timer);
      plot.current?.destroy();
      plot.current = null;
    };
  }, [option]);

  return <div ref={root} style={{ width: '100%', height: '100%', minHeight: 200 }} />;
}
