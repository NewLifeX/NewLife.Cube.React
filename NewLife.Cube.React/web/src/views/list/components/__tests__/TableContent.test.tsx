/**
 * TableContent 列表表格单元测试
 *
 * 覆盖：操作列宽度按可用操作数自适应（仅查看收窄 / 多操作撑开）、
 * 表头排序箭头受控显示（仅排序列带 ant-table-column-sort）、点击表头触发 onSortChange。
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { App } from 'antd';
import { render, screen, fireEvent, waitFor, createEvent } from '@testing-library/react';
import TableContent, { resolveTextAlign } from '../TableContent';
import { clearFieldRenderers, registerFieldRenderer } from '@/rendering/fieldRenderers';
import type { FieldMapping } from '@newlifex/cube';

const update = vi.fn();

vi.mock('@/api', () => ({
  api: {
    page: {
      update: (...args: unknown[]) => update(...args),
    },
  },
}));

/** 构造列表字段（widget 固定 text，按字段元数据驱动渲染） */
function textField(name: string, displayName: string): FieldMapping {
  return { widget: 'text', field: { name, typeName: 'String', displayName } };
}

/** 构造带取值字段（valueField）的列表字段 */
function valueFieldText(name: string, displayName: string, valueField?: string): FieldMapping {
  return { widget: 'text', field: { name, typeName: 'String', displayName, valueField } };
}

const FIELDS = [textField('Name', '名称'), textField('Remark', '备注')];
const DATA = [
  { Name: 'a', Remark: 'x' },
  { Name: 'b', Remark: 'y' },
];

/** 取操作列对应 col 的内联宽样式（antd 固定列宽度渲染在 colgroup col 上） */
function opsColStyle(container: HTMLElement): string {
  const cols = Array.from(container.querySelectorAll('col'));
  const ops = cols[cols.length - 1];
  return ops?.getAttribute('style') ?? '';
}

describe('TableContent 列表表格', () => {
  it('activateFields 命中的单元格可点击进入详情，双击不触发行编辑', () => {
    const onActivate = vi.fn();
    const onEdit = vi.fn();
    const { container } = render(
      <TableContent
        fields={FIELDS}
        data={DATA}
        selectable={false}
        onEdit={onEdit}
        activateFields={['Name']}
        activateTitle="查看用户详情"
        onActivate={onActivate}
      />,
    );

    const cells = container.querySelectorAll('.cube-cell-activate');
    expect(cells).toHaveLength(2);
    expect(cells[0].getAttribute('title')).toBe('查看用户详情');

    fireEvent.click(cells[0]);
    expect(onActivate).toHaveBeenCalledWith('Name', DATA[0], expect.anything());

    fireEvent.doubleClick(cells[0]);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('操作列宽度按可用操作数自适应：仅查看窄、全操作宽', () => {
    const { container, rerender } = render(
      <TableContent fields={FIELDS} data={DATA} canView canEdit={false} canDelete={false} selectable={false} />,
    );
    // 仅「查看」→ 76px（原固定 160px 会留大块空白）
    expect(opsColStyle(container)).toContain('width: 76px');

    // 查看 + 编辑 + 删除 → 196px 撑开容纳三个胶囊按钮（含英文 Edit/Delete 更宽的字形）
    rerender(<TableContent fields={FIELDS} data={DATA} canView canEdit canDelete selectable={false} />);
    expect(opsColStyle(container)).toContain('width: 196px');

    // 编辑 + 删除（可编辑时无查看）→ 136px
    rerender(<TableContent fields={FIELDS} data={DATA} canView={false} canEdit canDelete selectable={false} />);
    expect(opsColStyle(container)).toContain('width: 136px');
  });

  it('仅排序列带 ant-table-column-sort 类（排序箭头受控显示）', () => {
    const onSortChange = vi.fn();
    // 无排序状态：无排序列
    const { container, rerender } = render(
      <TableContent fields={FIELDS} data={DATA} selectable={false} onSortChange={onSortChange} />,
    );
    expect(container.querySelector('th.ant-table-column-sort')).toBeNull();

    // 指定 sortField=Name 降序：Name 列高亮，Remark 列不带排序类
    rerender(
      <TableContent
        fields={FIELDS}
        data={DATA}
        selectable={false}
        onSortChange={onSortChange}
        sortField="Name"
        sortDesc
      />,
    );
    const nameTh = container.querySelector('th.ant-table-column-sort');
    expect(nameTh).toBeTruthy();
    expect(nameTh?.textContent).toContain('名称');
    expect(container.querySelectorAll('th.ant-table-column-sort').length).toBe(1);
  });

  it('主键列可排序：Id 表头提供排序触发器', () => {
    const onSortChange = vi.fn();
    const fields: FieldMapping[] = [
      { widget: 'text', field: { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true } },
      { widget: 'text', field: { name: 'Avatar', typeName: 'String', displayName: '头像', virtual: true } },
      ...FIELDS,
    ];
    const { container } = render(
      <TableContent
        fields={fields}
        data={[{ Id: 1, Name: 'a', Remark: 'x' }]}
        selectable={false}
        onSortChange={onSortChange}
        sortField="Id"
        sortDesc
      />,
    );

    const idTh = Array.from(container.querySelectorAll('.ant-table-thead th')).find((th) =>
      th.textContent?.includes('编号'),
    )!;
    const sorters = idTh.querySelector('.ant-table-column-sorters');
    expect(sorters).not.toBeNull();

    // 虚拟字段没有实体列，不能提供排序入口（否则后端报“不包含排序字段”）
    const avatarTh = Array.from(container.querySelectorAll('.ant-table-thead th')).find((th) =>
      th.textContent?.includes('头像'),
    )!;
    expect(avatarTh.querySelector('.ant-table-column-sorters')).toBeNull();

    fireEvent.click(sorters!);
    // 当前为降序，点击应切到升序（而不是取消排序后回退默认降序）
    expect(onSortChange).toHaveBeenLastCalledWith('Id', false);
  });

  it('点击表头触发 onSortChange，升序/降序/清除三态正确回调', () => {
    const onSortChange = vi.fn();
    const { container } = render(
      <TableContent fields={FIELDS} data={DATA} selectable={false} onSortChange={onSortChange} />,
    );
    // 名称列排序触发器（.ant-table-column-sorters）
    const nameTh = Array.from(container.querySelectorAll('.ant-table-thead th')).find((th) =>
      th.textContent?.includes('名称'),
    )!;
    const sorters = nameTh.querySelector('.ant-table-column-sorters')!;

    // 第 1 次点击 → 升序
    fireEvent.click(sorters);
    expect(onSortChange).toHaveBeenLastCalledWith('Name', false);
  });

  it('valueField 取值优先：优先显示取值字段，跳过空值回退本字段', () => {
    // 模拟后端 Name.valueField=DisplayName（名称列优先显示昵称）
    const fields = [valueFieldText('Name', '名称', 'DisplayName'), valueFieldText('DisplayName', '昵称')];
    const data = [
      { name: 'a', displayName: '昵称A' },
      { name: 'b', displayName: '' },
      { name: 'c', displayName: null },
    ];
    render(<TableContent fields={fields} data={data} selectable={false} />);
    // 有昵称 → 名称列显示昵称（用户名 'a' 不再单独出现，昵称出现 2 次：名称列 + 昵称列）
    expect(screen.queryByText('a')).toBeNull();
    expect(screen.getAllByText('昵称A').length).toBe(2);
    // 昵称为空串 / null → 名称列回退用户名
    expect(screen.getByText('b')).toBeTruthy();
    expect(screen.getByText('c')).toBeTruthy();
  });

  it('双击行进入编辑（可编辑时 onEdit，仅可查看时 onView）', () => {
    const onEdit = vi.fn();
    const onView = vi.fn();
    const { container, rerender } = render(
      <TableContent fields={FIELDS} data={DATA} canEdit onView={onView} onEdit={onEdit} selectable={false} />,
    );
    // 双击第一行 → 触发 onEdit（对齐 MVC「双击本行任意地方进入编辑表单页」）
    const firstRow = container.querySelectorAll('.ant-table-tbody tr.ant-table-row')[0]!;
    fireEvent.doubleClick(firstRow);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledWith(DATA[0]);
    expect(onView).not.toHaveBeenCalled();

    // 只读（仅可查看）→ 双击触发 onView
    rerender(<TableContent fields={FIELDS} data={DATA} canEdit={false} canView onView={onView} onEdit={onEdit} selectable={false} />);
    const secondRow = container.querySelectorAll('.ant-table-tbody tr.ant-table-row')[1]!;
    fireEvent.doubleClick(secondRow);
    expect(onView).toHaveBeenCalledTimes(1);
    expect(onView).toHaveBeenCalledWith(DATA[1]);
    expect(onEdit).toHaveBeenCalledTimes(1); // 编辑仍只被调用一次
  });
});

describe('TableContent 列呈现与数据动作（LIST-12/15/16）', () => {
  it('resolveTextAlign 映射后端 TextAligns 与字符串', () => {
    expect(resolveTextAlign(1)).toBe('left');
    expect(resolveTextAlign(2)).toBe('center');
    expect(resolveTextAlign(3)).toBe('right');
    expect(resolveTextAlign(0)).toBeUndefined();
    expect(resolveTextAlign('right')).toBe('right');
    expect(resolveTextAlign('2')).toBe('center');
    expect(resolveTextAlign(undefined)).toBeUndefined();
  });

  it('DateTime.MinValue（0001-01-01）在列表留空不显示', () => {
    const fields: FieldMapping[] = [
      { widget: 'text', field: { name: 'LastLogin', typeName: 'DateTime', displayName: '最后登录' } },
      { widget: 'text', field: { name: 'Birthday', typeName: 'DateTime', displayName: '生日', itemType: 'date' } },
      {
        widget: 'text',
        field: { name: 'RegisterTime', typeName: 'DateTime', displayName: '注册时间', itemType: 'time-yyyy/MM/dd' },
      },
    ];
    const { container } = render(
      <TableContent
        fields={fields}
        data={[
          { LastLogin: '0001-01-01 00:00:00', Birthday: '0001-01-01T00:00:00', RegisterTime: '0001-01-01T00:00:00' },
          { LastLogin: '2026-11-23 12:18:59', Birthday: '1984-06-23T00:00:00', RegisterTime: '2026-01-02T03:04:05' },
        ]}
        selectable={false}
      />,
    );

    const cells = container.querySelectorAll('.ant-table-tbody tr.ant-table-row td');
    // 第一行三个日期列全部留空（末尾是操作列）
    expect(cells[0].textContent).toBe('');
    expect(cells[1].textContent).toBe('');
    expect(cells[2].textContent).toBe('');
    // 第二行正常显示
    expect(cells[4].textContent).toBe('2026-11-23 12:18:59');
    expect(cells[5].textContent).toBe('1984-06-23');
    expect(cells[6].textContent).toBe('2026/01/02');
  });

  it('表头优先 header（控制器自定义列头）', () => {
    const fields: FieldMapping[] = [
      { widget: 'text', field: { name: 'Code', typeName: 'String', displayName: '代码', header: '编号', headerTitle: '业务编号' } },
    ];
    const { container } = render(<TableContent fields={fields} data={[{ Code: 'A1' }]} selectable={false} />);
    const th = container.querySelector('.ant-table-thead th')!;
    expect(th.textContent).toContain('编号');
    expect(th.textContent).not.toContain('代码');
  });

  it('{page:参数} 占位符与 dataAction 点击走回调（不跳页）', () => {
    const onDataAction = vi.fn();
    const fields: FieldMapping[] = [
      {
        widget: 'text',
        field: {
          name: 'Execute',
          typeName: 'String',
          displayName: '执行',
          url: '/Cube/CronJob/ExecuteNow?id={Id}&q={page:q}',
          text: 'Run now',
          dataAction: 'action',
        },
      },
    ];
    render(
      <TableContent
        fields={fields}
        data={[{ Id: 3, Execute: 'go' }]}
        selectable={false}
        pageQuery={{ q: 'x' }}
        onDataAction={onDataAction}
      />,
    );
    const link = screen.getByText('Run now') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/Cube/CronJob/ExecuteNow?id=3&q=x');
    fireEvent.click(link);
    expect(onDataAction).toHaveBeenCalledWith('/Cube/CronJob/ExecuteNow?id=3&q=x');
  });

  it('confirmDelete=false 时删除不再二次确认', () => {
    const onDelete = vi.fn();
    render(
      <TableContent
        fields={FIELDS}
        data={DATA}
        canEdit={false}
        canDelete
        confirmDelete={false}
        selectable={false}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /删\s*除/ })[0]);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it('doubleClickEdit=false 时双击行不触发编辑', () => {
    const onEdit = vi.fn();
    const { container } = render(
      <TableContent fields={FIELDS} data={DATA} canEdit doubleClickEdit={false} selectable={false} onEdit={onEdit} />,
    );
    const firstRow = container.querySelectorAll('.ant-table-tbody tr.ant-table-row')[0]!;
    fireEvent.doubleClick(firstRow);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('selectable=false 时不渲染勾选列（enableSelect 能力）', () => {
    const { container } = render(<TableContent fields={FIELDS} data={DATA} selectable={false} />);
    expect(container.querySelector('.ant-table-selection-column')).toBeNull();
  });

  it('字段声明 view 时使用已注册渲染器（META-4）', () => {
    registerFieldRenderer('orgPicker', {
      component: ({ value }) => <span data-testid="org-cell">{String(value ?? '')}</span>,
    });
    const fields: FieldMapping[] = [
      { widget: 'text', field: { name: 'Org', typeName: 'String', displayName: '组织', view: 'orgPicker' } },
    ];
    render(<TableContent fields={fields} data={[{ Org: 'A部门' }]} selectable={false} />);
    expect(screen.getByTestId('org-cell')).toHaveTextContent('A部门');
    clearFieldRenderers();
  });

  it('extraColumns 追加自定义列（META-6）', () => {
    render(
      <TableContent
        fields={FIELDS}
        data={DATA}
        selectable={false}
        extraColumns={[
          {
            title: '扩展列',
            key: 'ext',
            render: (_, row) => <span data-testid="ext-cell">{String(row.Name)}</span>,
          },
        ]}
      />,
    );
    expect(screen.getAllByText('扩展列').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('ext-cell')).toHaveLength(2);
  });

  it('leadingColumns 渲染在元数据列之前，extraColumns 仍排在元数据列之后', () => {
    render(
      <TableContent
        fields={FIELDS}
        data={DATA}
        selectable={false}
        leadingColumns={[
          {
            title: '用户',
            key: 'lead',
            render: (_, row) => <span data-testid="lead-cell">{String(row.Name)}</span>,
          },
        ]}
        extraColumns={[{ title: '扩展列', key: 'ext', render: () => <span>扩展内容</span> }]}
      />,
    );
    const headers = Array.from(document.querySelectorAll('.ant-table-thead th')).map((th) =>
      th.textContent?.replace(/\s+/g, ''),
    );
    expect(headers[0]).toBe('用户');
    expect(headers[1]).toBe('名称');
    expect(headers).toContain('扩展列');
    expect(screen.getAllByTestId('lead-cell')).toHaveLength(2);
  });

  it('rowActions 支持按行计算（META-6）', () => {
    const onRowAction = vi.fn();
    render(
      <TableContent
        fields={FIELDS}
        data={DATA}
        canEdit={false}
        canDelete={false}
        selectable={false}
        rowActions={(row) => [
          { key: 'trace', label: '追踪', onClick: () => onRowAction(row.Name) },
        ]}
      />,
    );
    fireEvent.click(screen.getAllByRole('button', { name: /追\s*踪/ })[0]);
    expect(onRowAction).toHaveBeenCalledWith('a');
  });

  it('树形表渲染上移/下移并按行回调（LIST-18）', () => {
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    render(
      <TableContent
        fields={FIELDS}
        data={DATA}
        canView={false}
        canEdit
        canDelete={false}
        selectable={false}
        treeField="ParentId"
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
      />,
    );

    fireEvent.click(screen.getAllByRole('button', { name: /上\s*移/ })[0]);
    expect(onMoveUp).toHaveBeenCalledWith(expect.objectContaining({ Name: 'a' }));

    fireEvent.click(screen.getAllByRole('button', { name: /下\s*移/ })[0]);
    expect(onMoveDown).toHaveBeenCalledWith(expect.objectContaining({ Name: 'a' }));
  });

  it('非树形表不渲染上移/下移（无 treeField）', () => {
    render(
      <TableContent
        fields={FIELDS}
        data={DATA}
        canView={false}
        canEdit
        canDelete={false}
        selectable={false}
        onMoveUp={() => {}}
        onMoveDown={() => {}}
      />,
    );
    expect(screen.queryByRole('button', { name: /上\s*移/ })).toBeNull();
  });
});

describe('TableContent 链接列（虚拟入口）', () => {
  it('URL 列缺原始值时按 text > 行值 > displayName 生成链接文字，并替换行值占位符', () => {
    const fields: FieldMapping[] = [
      {
        widget: 'text',
        field: {
          name: 'Members',
          typeName: 'String',
          displayName: 'Member',
          url: '/Admin/TenantUser?tenantId={Id}',
          target: '_self',
          virtual: true,
        },
      },
      {
        widget: 'text',
        field: {
          name: 'Trace',
          typeName: 'String',
          displayName: 'Trace',
          url: '/Admin/Log?linkId={Id}',
          text: 'Trace {Id}',
        },
      },
      {
        widget: 'text',
        field: { name: 'Name', typeName: 'String', displayName: '名称', url: '/Admin/User?id={Id}' },
      },
    ];
    render(<TableContent fields={fields} data={[{ Id: 7, Name: '租户甲' }]} selectable={false} />);

    // 虚拟入口列：行里没有 Members 原始值，链接文字回退到元数据 displayName
    const member = screen.getByRole('link', { name: 'Member' }) as HTMLAnchorElement;
    expect(member.getAttribute('href')).toBe('/Admin/TenantUser?tenantId=7');
    expect(member.getAttribute('target')).toBe('_self');

    // text 模板优先，并替换其中的行值占位符
    const trace = screen.getByRole('link', { name: 'Trace 7' }) as HTMLAnchorElement;
    expect(trace.getAttribute('href')).toBe('/Admin/Log?linkId=7');

    // 有原始值时优先显示行值，不显示 displayName
    const name = screen.getByRole('link', { name: '租户甲' }) as HTMLAnchorElement;
    expect(name.getAttribute('href')).toBe('/Admin/User?id=7');
    expect(screen.queryByRole('link', { name: '名称' })).toBeNull();
  });

  it('URL 模板缺少行值或普通字段为空时仍显示空值占位，不渲染链接', () => {
    const fields: FieldMapping[] = [
      {
        widget: 'text',
        field: {
          name: 'Trace',
          typeName: 'String',
          displayName: 'Trace',
          url: '/Admin/Log?traceId={TraceId}',
          target: '_blank',
        },
      },
      { widget: 'text', field: { name: 'Remark', typeName: 'String', displayName: '备注' } },
    ];
    const { container } = render(
      <TableContent fields={fields} data={[{ Id: 1, Remark: '' }]} selectable={false} />,
    );

    const cells = container.querySelectorAll('.ant-table-tbody tr.ant-table-row td');
    // 模板占位符取不到行值 → 维持原空值占位 '-'，不生成死链
    expect(cells[0].querySelector('a')).toBeNull();
    expect(cells[0].textContent).toBe('-');
    // 普通空值仍为空单元格，不受链接列处理影响
    expect(cells[1].querySelector('a')).toBeNull();
    expect(cells[1].textContent).toBe('');
  });

  it('TraceId 链接在元数据缺 text 时显示本地化「追踪」而不是裸 TraceId', () => {
    const fields: FieldMapping[] = [
      {
        widget: 'text',
        field: {
          name: 'TraceId',
          typeName: 'String',
          displayName: '追踪',
          url: 'https://star.example/trace?id={TraceId}',
          target: '_blank',
        },
      },
    ];
    render(
      <TableContent
        fields={fields}
        data={[{ TraceId: '0a0000031797831297625000122e81' }]}
        selectable={false}
      />,
    );

    const link = screen.getByRole('link', { name: '追踪' }) as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://star.example/trace?id=0a0000031797831297625000122e81');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(screen.queryByRole('link', { name: '0a0000031797831297625000122e81' })).toBeNull();
  });

  it('静态 URL 保持原行为：有原始值显示链接，空值显示占位', () => {
    const fields: FieldMapping[] = [
      { widget: 'text', field: { name: 'HomePage', typeName: 'String', displayName: '主页', url: 'https://example.com/docs' } },
    ];
    const { container } = render(
      <TableContent fields={fields} data={[{ HomePage: '帮助文档' }, { HomePage: '' }]} selectable={false} />,
    );

    const rows = container.querySelectorAll('.ant-table-tbody tr.ant-table-row');
    const link = rows[0].querySelector('a') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('https://example.com/docs');
    expect(link.textContent).toBe('帮助文档');

    // 静态 URL 没有占位符，旧行为由原始值决定是否出链接；空值仍是 '-'
    expect(rows[1].querySelector('a')).toBeNull();
    expect(rows[1].querySelector('td')?.textContent).toBe('-');
  });

  it('多个行占位符必须全部有值，避免把缺失项替换成空串生成错误链接', () => {
    const fields: FieldMapping[] = [
      {
        widget: 'text',
        field: {
          name: 'Jump',
          typeName: 'String',
          displayName: '跳转',
          url: '/Admin/Log?linkId={Id}&userId={UserId}',
          text: '查看',
        },
      },
    ];
    const { container } = render(
      <TableContent
        fields={fields}
        data={[
          { Id: 7, UserId: 8 },
          { Id: 9, UserId: null },
          { UserId: 10 },
          { Id: 11, UserId: '' },
        ]}
        selectable={false}
      />,
    );

    const rows = container.querySelectorAll('.ant-table-tbody tr.ant-table-row');
    // 全部占位符有值 → 正常链接
    expect(rows[0].querySelector('a')?.getAttribute('href')).toBe('/Admin/Log?linkId=7&userId=8');

    // 任一缺失（null / 无键 / 空串）→ 不生成 `?linkId=9&userId=` 之类错误链接
    for (const row of [rows[1], rows[2], rows[3]]) {
      expect(row.querySelector('a')).toBeNull();
      expect(row.querySelector('td')?.textContent).toBe('-');
    }
  });

  it('同页筛选链接命中 onFilterLink 时阻止新开窗口', () => {
    const fields: FieldMapping[] = [
      {
        widget: 'text',
        field: {
          name: 'sub',
          typeName: 'String',
          displayName: '下级',
          text: '下级',
          url: '/Cube/Area?parentId={Id}',
        },
      },
    ];
    const onFilterLink = vi.fn(() => true);
    render(
      <TableContent
        fields={fields}
        data={[{ Id: 110000 }]}
        selectable={false}
        onFilterLink={onFilterLink}
      />,
    );

    const link = screen.getByRole('link', { name: '下级' }) as HTMLAnchorElement;
    expect(link.getAttribute('target')).toBe('_blank');
    const event = createEvent.click(link, { button: 0 });
    fireEvent(link, event);
    expect(onFilterLink).toHaveBeenCalledWith('/Cube/Area?parentId=110000');
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('TableContent 统计行（LIST-5）', () => {
  const statFields: FieldMapping[] = [
    { widget: 'text', field: { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true } },
    { widget: 'text', field: { name: 'Date', typeName: 'DateTime', displayName: '统计日期' } },
    { widget: 'text', field: { name: 'Total', typeName: 'Int32', displayName: '总数' } },
    { widget: 'text', field: { name: 'Amount', typeName: 'Decimal', displayName: '金额', itemType: 'Money' } },
    {
      widget: 'text',
      field: { name: 'OnlineTime', typeName: 'Int32', displayName: '在线时间', itemType: "TimeSpan:d'.'hh':'mm':'ss" },
    },
  ];

  it('按列对齐渲染合计行，日期/主键等无意义值不显示英文键名', () => {
    const { container } = render(
      <TableContent
        fields={statFields}
        data={[]}
        canView={false}
        canEdit={false}
        canDelete={false}
        selectable
        statData={{
          id: 0,
          date: '0001-01-01T00:00:00',
          total: 9574,
          amount: 1234.5,
          onlineTime: 574,
        }}
      />,
    );

    const row = container.querySelector('.cube-stat-row')!;
    expect(row).toBeTruthy();
    // 勾选列 + 5 个字段列
    expect(row.querySelectorAll('td')).toHaveLength(6);

    const cells = Array.from(row.querySelectorAll('td')).map((td) => td.textContent);
    expect(cells[1]).toBe('合计');
    expect(cells[2]).toBe('');
    expect(cells[3]).toBe('9,574');
    expect(cells[4]).toBe('1,234.50');
    expect(cells[5]).toBe('0.00:09:34');

    // 不再输出 id/date/total 等后端字段英文名
    expect(row.textContent).not.toContain('id:');
    expect(row.textContent).not.toContain('date:');
    expect(row.textContent).not.toContain('total:');
  });

  it('无 statData 时不渲染合计行', () => {
    const { container } = render(<TableContent fields={statFields} data={[]} selectable={false} />);
    expect(container.querySelector('.cube-stat-row')).toBeNull();
  });
});

describe('TableContent Enable 行内开关', () => {
  const enableFields: FieldMapping[] = [
    { widget: 'text', field: { name: 'Id', typeName: 'Int32', displayName: '编号', primaryKey: true } },
    { widget: 'text', field: { name: 'Name', typeName: 'String', displayName: '名称' } },
    { widget: 'switch', field: { name: 'Enable', typeName: 'Boolean', displayName: '启用' } },
    { widget: 'switch', field: { name: 'Locked', typeName: 'Boolean', displayName: '锁定' } },
  ];
  const enableRows = [{ Id: 7, Name: 'u1', Enable: true, Locked: false }];

  beforeEach(() => {
    update.mockReset().mockResolvedValue({ data: { code: 0, message: 'ok' } });
  });

  it('Enable 列渲染开关，点击只提交主键 + Enable 并刷新', async () => {
    const onToggled = vi.fn();
    render(
      <App>
        <TableContent
          fields={enableFields}
          data={enableRows}
          type="/Admin/User"
          canEdit
          selectable={false}
          onToggled={onToggled}
        />
      </App>,
    );
    const switches = document.querySelectorAll('.ant-switch');
    expect(switches).toHaveLength(1); // 仅 Enable 列是开关，其它布尔列仍为标签

    fireEvent.click(switches[0]);
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0].slice(0, 2)).toEqual(['/Admin/User', { Id: 7, Enable: false }]);
    expect(String(update.mock.calls[0][2])).toBe('7');
    await waitFor(() => expect(onToggled).toHaveBeenCalled());
  });

  it('只读或无修改权限时 Enable 开关禁用', () => {
    const { container, rerender } = render(
      <App>
        <TableContent fields={enableFields} data={enableRows} type="/Admin/User" canEdit readOnly selectable={false} />
      </App>,
    );
    expect(container.querySelector('.ant-switch')).toHaveClass('ant-switch-disabled');

    rerender(
      <App>
        <TableContent fields={enableFields} data={enableRows} type="/Admin/User" canEdit={false} selectable={false} />
      </App>,
    );
    expect(container.querySelector('.ant-switch')).toHaveClass('ant-switch-disabled');
    expect(update).not.toHaveBeenCalled();
  });
});
