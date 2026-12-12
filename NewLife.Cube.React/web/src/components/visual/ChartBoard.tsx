/**
 * 图表看板（React 版）
 *
 * 把 `meta.charts` 中 `mode: 'card'` 的声明按 24 栅格排成卡片区。
 * 每张卡独立取数与刷新（ChartCard 负责），本组件只管布局。
 */
import { useMemo } from 'react';
import ChartCard from './ChartCard';
import type { CubeChartItem } from '@newlifex/cube';

export interface ChartBoardProps {
  items?: CubeChartItem[];
  api?: string;
  query?: Record<string, unknown>;
}

export default function ChartBoard({ items = [], api = '', query }: ChartBoardProps) {
  const cards = useMemo(() => items.filter((e) => e.mode === 'card'), [items]);
  if (cards.length === 0) return null;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(24, minmax(0, 1fr))',
        gap: 12,
        marginBottom: 16,
      }}
    >
      {cards.map((item) => (
        <ChartCard key={item.key} item={item} api={api} query={query} />
      ))}
    </div>
  );
}
