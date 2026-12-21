/**
 * 列宽区间的实际渲染（SPA-21s）
 *
 * 以真实 `/api/Admin/Log/meta` 的列宽声明为夹具：
 * Remark 320/640、Action 120/220、TraceId 80/160、CreateTime 90/160。
 * 断言「下限真的落到单元格上」，而不是只在纯函数层通过。
 */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { App } from 'antd';
import TableContent from '../TableContent';
import type { FieldMapping } from '@newlifex/cube';

vi.mock('@/api', () => ({ api: { page: { update: vi.fn() } } }));

/** 构造带列宽区间的文本字段（后端可能给 minWidth/maxWidth 或 null） */
function sizedField(name: string, displayName: string, minWidth?: number, maxWidth?: number): FieldMapping {
  return {
    widget: 'text',
    field: { name, typeName: 'String', displayName, ...(minWidth ? { minWidth } : {}), ...(maxWidth ? { maxWidth } : {}) },
  } as FieldMapping;
}

const FIELDS: FieldMapping[] = [
  sizedField('Action', '操作', 120, 220),
  sizedField('Remark', '详细信息', 320, 640),
  sizedField('TraceId', '追踪', 80, 160),
  sizedField('CreateTime', '时间', 90, 160),
  // 未声明区间：保持原定宽
  sizedField('Category', '类别'),
];

const DATA = [
  {
    Action: 'Update',
    Remark: '一段很长很长的详细信息，用于验证上限截断与下限撑开是否真的作用在单元格上',
    TraceId: 'abc',
    CreateTime: '2026-12-08 10:00:00',
    Category: 'Login',
  },
];

/**
 * 按列序号取数据行单元格的内联样式
 *
 * antd 会在 tbody 里插入测量行（padding/height 为 0 且无 ant-table-cell 类），
 * 只取带 `ant-table-cell` 的真实数据单元格。
 */
function cellStyle(container: HTMLElement, index: number): HTMLElement {
  const cells = Array.from(container.querySelectorAll('tbody td.ant-table-cell')) as HTMLElement[];
  const el = cells[index];
  if (!el) throw new Error(`第 ${index} 列不存在（共 ${cells.length} 个单元格）`);
  return el;
}

describe('列宽区间渲染（SPA-21s）', () => {
  it('声明区间的列：下限落到单元格 min-width/width，上限落到 max-width', () => {
    const { container } = render(
      <App>
        <TableContent fields={FIELDS} data={DATA} selectable={false} />
      </App>,
    );

    // Remark 是第 2 列（0 起）
    const remark = cellStyle(container, 1).style;
    expect(remark.minWidth).toBe('320px');
    expect(remark.width).toBe('320px');
    expect(remark.maxWidth).toBe('640px');

    const action = cellStyle(container, 0).style;
    expect(action.minWidth).toBe('120px');
    expect(action.maxWidth).toBe('220px');

    const trace = cellStyle(container, 2).style;
    expect(trace.minWidth).toBe('80px');
    expect(trace.maxWidth).toBe('160px');

    const time = cellStyle(container, 3).style;
    expect(time.minWidth).toBe('90px');
    expect(time.maxWidth).toBe('160px');
    // 省略 + 悬浮看全文
    expect(cellStyle(container, 1).className).toContain('ant-table-cell-ellipsis');
  });

  it('未声明区间的列不设置宽度约束（保持原定宽）', () => {
    const { container } = render(
      <App>
        <TableContent fields={FIELDS} data={DATA} selectable={false} />
      </App>,
    );
    const category = cellStyle(container, 4).style;
    expect(category.width).toBe('');
    expect(category.minWidth).toBe('');
    expect(category.maxWidth).toBe('');
  });

  it('有区间列时切 auto 布局（固定布局会把 auto 布局被无视，上不了下限）', () => {
    const { container } = render(
      <App>
        <TableContent fields={FIELDS} data={DATA} selectable={false} />
      </App>,
    );
    const table = container.querySelector('table')!;
    expect(table.className).not.toContain('ant-table-layout-fixed');
  });

  it('审计日志的详细信息列吸收剩余宽度，避免富余空间落进用户名等非主体列', () => {
    const { container } = render(
      <App>
        <TableContent fields={FIELDS} data={DATA} selectable={false} auditMode />
      </App>,
    );

    const remark = cellStyle(container, 1).style;
    expect(remark.width).toBe('100%');
    expect(remark.minWidth).toBe('320px');
    expect(remark.maxWidth).toBe('640px');
    // 非详情列不跟着改成 100%
    expect(cellStyle(container, 0).style.width).toBe('120px');
    expect(cellStyle(container, 2).style.width).toBe('80px');
  });

  it('审计日志 HTML 正文列按列宽显示全文预览，空间不足时才省略', () => {
    const remarkText = '甲'.repeat(120);
    const fields: FieldMapping[] = [
      {
        widget: 'text',
        field: {
          name: 'Remark',
          typeName: 'String',
          displayName: '详细信息',
          itemType: 'html',
          minWidth: 320,
          maxWidth: 640,
        },
      },
    ];
    const { container } = render(
      <App>
        <TableContent fields={fields} data={[{ Remark: remarkText }]} selectable={false} auditMode />
      </App>,
    );

    const trigger = container.querySelector('.cube-cell-expand') as HTMLElement;
    const preview = container.querySelector('.cube-cell-expand-preview') as HTMLElement;
    expect(preview.textContent).toBe(remarkText);
    expect(trigger.style.width).toBe('100%');
    expect(preview.style.textOverflow).toBe('ellipsis');
    expect(preview.style.maxWidth).toBe('100%');
    expect(trigger.style.contain).toBe('inline-size');
    // 不再被 200px 预览上限或 640px 列上限提前截断
    expect(preview.style.maxWidth).not.toBe('200px');
    expect(cellStyle(container, 0).style.width).toBe('100%');
    expect(cellStyle(container, 0).style.maxWidth).toBe('640px');
  });
});
