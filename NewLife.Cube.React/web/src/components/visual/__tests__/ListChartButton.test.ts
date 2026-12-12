/**
 * 图表按 group 拆按钮的纯逻辑（与 Vue 侧 listChart.logic 对齐）
 */
import { describe, expect, it } from 'vitest';
import type { CubeChartItem } from '@newlifex/cube';
import { buildChartEntries, dialogCharts, groupDialogCharts } from '../ListChartButton';

const item = (patch: Partial<CubeChartItem> & { key: string }): CubeChartItem => patch as CubeChartItem;

describe('groupDialogCharts', () => {
  it('只挑出弹窗类图表，卡片模式不参与按钮分组', () => {
    const charts = [item({ key: 'logins', mode: 'card' }), item({ key: 'roles' })];
    expect(dialogCharts(charts).map((e) => e.key)).toEqual(['roles']);
    expect(groupDialogCharts(charts, '图表')).toHaveLength(1);
  });

  it('同组多图合成一个按钮，按钮文案取组名', () => {
    const groups = groupDialogCharts(
      [item({ key: 'roles', group: 'Structure' }), item({ key: 'growth', group: 'Structure' })],
      '图表',
    );
    expect(groups).toHaveLength(1);
    expect(groups[0].label).toBe('Structure');
    expect(groups[0].charts.map((e) => e.key)).toEqual(['roles', 'growth']);
  });

  it('单图按钮用图名，未分组多图用默认文案', () => {
    expect(groupDialogCharts([item({ key: 'logins', title: '登录趋势' })], '图表')[0].label).toBe('登录趋势');
    expect(
      groupDialogCharts([item({ key: 'a', title: 'A' }), item({ key: 'b', title: 'B' })], '图表')[0].label,
    ).toBe('图表');
  });

  it('拼装弹窗条目时按顺序跳过无数据的图', () => {
    const entries = buildChartEntries([item({ key: 'trend', title: '趋势' }), item({ key: 'roles' })], [
      { series: [] },
      null,
    ]);
    expect(entries).toEqual([{ key: 'trend', title: '趋势', option: { series: [] } }]);
  });
});
