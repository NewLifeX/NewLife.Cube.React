import { describe, expect, it } from 'vitest';
import { resolveVisualSlots } from '../visualSlots';

describe('可视化区插槽', () => {
  it('保持在原区域，只有显式关闭 toolbar 的项离开工具栏', () => {
    const cards = [
      { key: 'inline', layout: { toolbar: true } },
      { key: 'legacy' },
      { key: 'board', layout: { toolbar: false } },
      { key: 'bottom', zone: 'bottom' },
    ];
    const charts = [
      { key: 'dialog', mode: 'dialog', layout: { toolbar: true } },
      { key: 'board-chart', mode: 'card', layout: { toolbar: false } },
      { key: 'dialog-board', mode: 'dialog', layout: { toolbar: false } },
    ];
    const slots = resolveVisualSlots(cards as never, charts as never);
    expect(slots.toolbarCards.map((e) => e.key)).toEqual(['inline', 'legacy']);
    expect(slots.boardCards.map((e) => e.key)).toEqual(['board']);
    expect(slots.toolbarCharts.map((e) => e.key)).toEqual(['dialog']);
    expect(slots.boardCharts).toEqual([]);
    expect(slots.chartsByZone.top.map((e) => e.key)).toEqual(['board-chart']);
    expect(slots.bottomCards.map((e) => e.key)).toEqual(['bottom']);
  });
});
