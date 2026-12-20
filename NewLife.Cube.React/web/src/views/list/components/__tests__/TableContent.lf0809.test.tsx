/**
 * LF-08 表格行操作超过 3 个收进「更多」；LF-09 长 JSON/HTML 点击展开与 HTML 净化
 */
import { describe, expect, it, vi, afterEach } from 'vitest';
import { App } from 'antd';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FieldMapping } from '@newlifex/cube';
import TableContent, { resolveOpsColumnWidth, splitRowActions } from '../TableContent';
import { formatJsonText } from '@/utils/json';

vi.mock('@/api', () => ({ api: { page: { update: vi.fn() } } }));

afterEach(() => cleanup());

function textField(name: string, displayName: string, extra: Record<string, unknown> = {}): FieldMapping {
  return { widget: 'text', field: { name, typeName: 'String', displayName, ...extra } } as FieldMapping;
}

const FIELDS: FieldMapping[] = [textField('Name', '名称'), textField('Remark', '备注')];

/** 取操作列对应 col 的内联宽样式（antd 固定列宽度渲染在 colgroup col 上） */
function opsColStyle(container: HTMLElement): string {
  const cols = Array.from(container.querySelectorAll('col'));
  return cols[cols.length - 1]?.getAttribute('style') ?? '';
}

describe('LF-08 行操作超过 3 个收进更多', () => {
  it('纯函数：不超过 3 个全直显；超过 3 个只直显前 3 个并封顶列宽', () => {
    expect(splitRowActions([1, 2, 3])).toEqual({ direct: [1, 2, 3], overflow: [] });
    expect(splitRowActions([1, 2, 3, 4, 5])).toEqual({ direct: [1, 2, 3], overflow: [4, 5] });
    expect(resolveOpsColumnWidth(1)).toBe(76);
    expect(resolveOpsColumnWidth(3)).toBe(196);
    expect(resolveOpsColumnWidth(4)).toBe(256);
    expect(resolveOpsColumnWidth(9)).toBe(256);
  });

  it('4 个动作只直显前 3 个，「更多」里可执行剩余动作', async () => {
    const onAction = vi.fn();
    const onEdit = vi.fn();
    render(
      <TableContent
        fields={FIELDS}
        data={[{ Name: 'a' }]}
        selectable={false}
        canView={false}
        canEdit
        canDelete={false}
        onEdit={onEdit}
        rowActions={[
          { key: 'r1', label: '动作一', onClick: onAction },
          { key: 'r2', label: '动作二', onClick: onAction },
          { key: 'r3', label: '动作三', onClick: onAction },
        ]}
      />,
    );
    expect(screen.getByRole('button', { name: /动作一/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /动作二/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /动作三/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /编\s*辑/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    fireEvent.click(await screen.findByText('编辑'));
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ Name: 'a' }));
    expect(onAction).not.toHaveBeenCalled();
  });

  it('按行判定收起；列宽取各行动作最大值并封顶在 4 格', () => {
    const onAction = vi.fn();
    const rowActions = (row: Record<string, unknown>) =>
      row.Name === 'a'
        ? Array.from({ length: 5 }, (_, i) => ({
            key: `a${i}`,
            label: `操作${'一二三四五'[i]}`,
            onClick: onAction,
          }))
        : [{ key: 'b1', label: '唯一操作', onClick: onAction }];

    const { container, rerender } = render(
      <TableContent
        fields={FIELDS}
        data={[{ Name: 'a' }, { Name: 'b' }]}
        selectable={false}
        canView={false}
        canEdit={false}
        canDelete={false}
        rowActions={rowActions}
      />,
    );
    expect(opsColStyle(container)).toContain('width: 256px');
    expect(screen.getByRole('button', { name: /操作一/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /操作二/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /操作三/ })).toBeInTheDocument();
    expect(screen.queryByText('操作四')).toBeNull();
    expect(screen.queryByText('操作五')).toBeNull();
    expect(screen.getByRole('button', { name: /唯一操作/ })).toBeInTheDocument();
    // 只有动作较多的一行出现「更多」，动作少的一行不硬塞
    expect(screen.getAllByRole('button', { name: '更多' })).toHaveLength(1);

    // 动作再多也不继续撑宽
    const many = (row: Record<string, unknown>) =>
      row.Name === 'a'
        ? Array.from({ length: 9 }, (_, i) => ({ key: `a${i}`, label: `操作${i}`, onClick: onAction }))
        : [{ key: 'b1', label: '唯一操作', onClick: onAction }];
    rerender(
      <TableContent
        fields={FIELDS}
        data={[{ Name: 'a' }, { Name: 'b' }]}
        selectable={false}
        canView={false}
        canEdit={false}
        canDelete={false}
        rowActions={many}
      />,
    );
    expect(opsColStyle(container)).toContain('width: 256px');
  });

  it('visible=false 的动作不显示也不计数；disabled 动作保留但不可点（直显与更多）', async () => {
    const onHidden = vi.fn();
    const onDirect = vi.fn();
    const onDisabled = vi.fn();
    const onTail = vi.fn();
    render(
      <App>
        <TableContent
          fields={FIELDS}
          data={[{ Name: 'a' }]}
          selectable={false}
          canView={false}
          canEdit={false}
          canDelete={false}
          rowActions={[
            { key: 'd0', label: '禁用首项', disabled: () => true, onClick: onDisabled },
            { key: 'v0', label: '直显项一', onClick: onDirect },
            { key: 'v1', label: '直显项二', onClick: onDirect },
            { key: 'hidden', label: '隐藏动作', visible: () => false, onClick: onHidden },
            { key: 'd1', label: '禁用尾项', disabled: () => true, onClick: onDisabled },
            { key: 'tail', label: '更多项', onClick: onTail },
          ]}
        />
      </App>,
    );
    expect(screen.queryByText('隐藏动作')).toBeNull();
    const disabledDirect = screen.getByRole('button', { name: /禁用首项/ }) as HTMLButtonElement;
    expect(disabledDirect.disabled).toBe(true);
    fireEvent.click(disabledDirect);
    expect(onDisabled).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /直显项一/ }));
    expect(onDirect).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '更多' }));
    const disabledItem = await screen.findByText('禁用尾项');
    expect(disabledItem.closest('li')).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(disabledItem);
    expect(onDisabled).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('更多项'));
    expect(onTail).toHaveBeenCalledWith(expect.objectContaining({ Name: 'a' }));
    expect(onHidden).not.toHaveBeenCalled();
  });

  it('树形上移/下移与软删恢复参与计数；权限逻辑与回调保持原样', async () => {
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();
    const onRestore = vi.fn();
    const data = [
      { Id: 1, Name: 'a', Remark: '', ParentId: null, Deleted: false },
      { Id: 2, Name: 'b', Remark: '', ParentId: null, Deleted: true },
    ];
    const { container } = render(
      <App>
        <TableContent
          fields={FIELDS}
          data={data}
          pkField="Id"
          selectable={false}
          canView={false}
          canEdit
          canDelete
          confirmDelete={false}
          treeField="ParentId"
          softDeleteField="Deleted"
          onMoveUp={onMoveUp}
          onMoveDown={onMoveDown}
          onEdit={onEdit}
          onDelete={onDelete}
          onRestore={onRestore}
        />
      </App>,
    );
    // 上移 + 下移 + 编辑 + 删除/恢复 = 4 个，按「3 直显 + 更多」封顶
    expect(opsColStyle(container)).toContain('width: 256px');
    expect(screen.getAllByRole('button', { name: /上\s*移/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /下\s*移/ })).toHaveLength(2);
    expect(screen.getAllByRole('button', { name: /编\s*辑/ })).toHaveLength(2);
    expect(screen.queryByRole('button', { name: /删\s*除/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /恢\s*复/ })).toBeNull();

    fireEvent.click(screen.getAllByRole('button', { name: /上\s*移/ })[0]);
    expect(onMoveUp).toHaveBeenCalledWith(expect.objectContaining({ Name: 'a' }));
    fireEvent.click(screen.getAllByRole('button', { name: /下\s*移/ })[0]);
    expect(onMoveDown).toHaveBeenCalledWith(expect.objectContaining({ Name: 'a' }));

    const moreButtons = screen.getAllByRole('button', { name: '更多' });
    expect(moreButtons).toHaveLength(2);
    // 未删除行：更多里是「删除」
    fireEvent.click(moreButtons[0]);
    fireEvent.click(await screen.findByText('删除'));
    expect(onDelete).toHaveBeenCalledWith(expect.objectContaining({ Name: 'a' }));
    // 已删除行：更多里是「恢复」
    fireEvent.click(moreButtons[1]);
    fireEvent.click(await screen.findByText('恢复'));
    expect(onRestore).toHaveBeenCalledWith(expect.objectContaining({ Name: 'b' }));
    expect(onEdit).not.toHaveBeenCalled();
  });
});

describe('LF-09 长 JSON / HTML 可点击展开与净化', () => {
  it('JSON 摘要点击展开格式化全文；空值不渲染展开按钮；title 仍可看全文', async () => {
    const raw = JSON.stringify({ alpha: 1, beta: 'x'.repeat(80) });
    const fields = [textField('Payload', '载荷', { itemType: 'json' })];
    render(
      <TableContent
        fields={fields}
        data={[{ Payload: raw }, { Payload: '' }]}
        selectable={false}
        canView={false}
        canEdit={false}
        canDelete={false}
      />,
    );
    const triggers = screen.getAllByRole('button', { name: /^展开/ });
    expect(triggers).toHaveLength(1);
    const trigger = triggers[0];
    expect(trigger.textContent).toContain('…');
    expect(trigger.getAttribute('title')).toBe(formatJsonText(raw));
    expect(trigger.getAttribute('title')).toContain('"alpha": 1');

    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: '展开' });
    expect(dialog.querySelector('pre')?.textContent).toBe(formatJsonText(raw));
    fireEvent.keyDown(trigger, { key: 'Escape' });
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
  });

  it('HTML 只展示净化后的全文（无脚本/事件属性），键盘 Enter/Space 打开、Esc 关闭', async () => {
    const user = userEvent.setup();
    const raw =
      '<p>Hello <b>world</b></p><img src="x" onerror="window.__lf20xss=1"><script>window.__lf20xss=2</script><a href="javascript:alert(1)">bad</a>';
    const fields = [textField('Content', '富文本', { itemType: 'html' })];
    const { container } = render(
      <TableContent
        fields={fields}
        data={[{ Content: raw }]}
        selectable={false}
        canView={false}
        canEdit={false}
        canDelete={false}
      />,
    );
    // 表格摘要只显示去标签纯文本，不渲染原始 HTML
    expect(container.querySelector('.ant-table-tbody b')).toBeNull();
    const trigger = screen.getByRole('button', { name: /^展开/ });
    trigger.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: '展开' });
    expect(dialog.querySelector('.cube-cell-expand-rich b')?.textContent).toBe('world');
    expect(dialog.querySelector('script')).toBeNull();
    expect(dialog.querySelector('[onerror]')).toBeNull();
    expect(dialog.querySelector('a')?.getAttribute('href') ?? '').not.toContain('javascript:');
    expect((window as unknown as Record<string, unknown>).__lf20xss).toBeUndefined();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));

    // Space 同样可打开
    await user.keyboard(' ');
    expect(await screen.findByRole('dialog', { name: '展开' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
  });
});
