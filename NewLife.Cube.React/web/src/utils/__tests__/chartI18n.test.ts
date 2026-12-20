/**
 * 图表本地化纯函数（LF-20）
 */
import { describe, expect, it } from 'vitest';
import {
  localizeChartData,
  localizeChartOption,
  translateChartDeclaration,
} from '@/utils/chartI18n';

const dict: Record<string, string> = {
  'New users trend': '新增用户趋势',
  'Growth & activity': '增长与活跃',
  'New users': '新用户',
  Active: '活跃',
  Users: '用户数',
  Total: '总数',
  Month: '月份',
  'User growth by month': '月度用户增长',
};

const translate = (key: string) => dict[key] ?? key;

describe('chartI18n 图表本地化', () => {
  it('翻译声明标题与分组，未命中的用户文本保留原文且不修改入参', () => {
    const source = { key: 'news', title: 'New users trend', group: 'Growth & activity' };
    const localized = translateChartDeclaration(source, translate);
    expect(localized).toEqual({
      key: 'news',
      title: '新增用户趋势',
      group: '增长与活跃',
    });
    expect(source.title).toBe('New users trend');
    expect(source.group).toBe('Growth & activity');

    const custom = { key: 'custom', title: '自定义标题' };
    expect(translateChartDeclaration(custom, translate).title).toBe('自定义标题');
    // 没有任何变化时保持原引用
    expect(translateChartDeclaration(custom, translate)).toBe(custom);
  });

  it('本地化 ECharts option 的 title/坐标轴/图例/系列名，未命中保留且不改数据与视觉配置', () => {
    const original = {
      tooltip: { trigger: 'axis' },
      title: { text: 'New users trend', left: 10 },
      legend: { top: 0, data: ['New users', 'Active', '自定义图例'] },
      xAxis: { name: 'Month', type: 'category', data: ['一月', '二月'] },
      yAxis: [
        { name: 'Users', type: 'value' },
        { name: 'Total', type: 'value' },
      ],
      series: [
        {
          name: 'New users',
          type: 'line',
          data: [1, 2],
          markLine: { name: 'Active' },
          lineStyle: { color: 'red' },
        },
        { name: '自定义系列', type: 'bar', data: [3] },
      ],
    };
    const localized = localizeChartOption(original, translate);

    expect(localized).toMatchObject({
      tooltip: { trigger: 'axis' },
      title: { text: '新增用户趋势', left: 10 },
      legend: { top: 0, data: ['新用户', '活跃', '自定义图例'] },
      xAxis: { name: '月份', type: 'category', data: ['一月', '二月'] },
      yAxis: [
        { name: '用户数', type: 'value' },
        { name: '总数', type: 'value' },
      ],
      series: [
        {
          name: '新用户',
          data: [1, 2],
          // markLine.name 不是展示系列名，不翻译
          markLine: { name: 'Active' },
          lineStyle: { color: 'red' },
        },
        { name: '自定义系列', type: 'bar', data: [3] },
      ],
    });
    // 入参保持原样
    expect(original.series[0].name).toBe('New users');
    expect(original.title.text).toBe('New users trend');
    expect(original.yAxis[0].name).toBe('Users');
    expect(original.legend.data[0]).toBe('New users');
  });

  it('本地化 AntV 数据结构 options.xAxis/yAxis.title.text 与系列名，非对象返回 null', () => {
    const option = {
      type: 'Column',
      title: { text: 'User growth by month' },
      options: {
        data: [{ month: '2026-01', label: '2026-01', count: 2 }],
        label: { position: 'top', style: { fontSize: 11 } },
        xAxis: { title: { text: 'Month' }, label: { autoRotate: false } },
        yAxis: { title: { text: 'Users' } },
        series: [{ name: 'New users', data: [2] }],
        legend: false,
      },
    };
    const localized = localizeChartData(option, translate);
    expect(localized).toEqual({
      ...option,
      title: { text: '月度用户增长' },
      options: {
        ...option.options,
        xAxis: { title: { text: '月份' }, label: { autoRotate: false } },
        yAxis: { title: { text: '用户数' } },
        series: [{ name: '新用户', data: [2] }],
      },
    });
    expect(option.options.yAxis.title.text).toBe('Users');
    expect(option.title.text).toBe('User growth by month');
    expect(() => JSON.stringify(localized)).not.toThrow();

    expect(localizeChartData(null, translate)).toBeNull();
    expect(localizeChartData('not-an-option', translate)).toBeNull();
  });
});
