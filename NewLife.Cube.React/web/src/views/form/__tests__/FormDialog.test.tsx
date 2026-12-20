/**
 * FormDialog 表单弹窗单元测试
 *
 * 覆盖：按字段 Category 决定是否分组——有分类渲染 Tabs 标签页，
 * 全部无分类保持平铺；编辑模式行数据回填不受分组影响。
 *
 * 注：FieldControl 不透传 id，Form.Item 标签无法用 getByLabelText 关联定位，
 * 因此用 role/displayValue 等不依赖 label-for 关联的查询。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from 'antd';
import FormDialog from '../FormDialog';
import type { DataField, FieldMapping } from '@newlifex/cube';
import { searchUsers } from '@/api/userSearch';

vi.mock('@/api/userSearch', () => ({ searchUsers: vi.fn() }));

const mockSearchUsers = vi.mocked(searchUsers);

/** 构造字段映射（widget 固定 text，按字段元数据驱动渲染） */
function mapping(name: string, partial: Partial<DataField> = {}): FieldMapping {
  return { widget: 'text', field: { name, typeName: 'String', ...partial } };
}

describe('FormDialog 表单弹窗', () => {
  beforeEach(() => {
    mockSearchUsers.mockReset();
  });

  it('字段带 Category → auto 模式渲染分区区块（不强制 Tabs）', () => {
    render(
      <FormDialog
        open
        mode="add"
        fields={[
          mapping('Name', { category: '基本信息' }),
          mapping('Secret', { category: '扩展' }),
          mapping('Remark'),
        ]}
      />,
    );
    // 2~3 个分类 → 分区区块；分类标题直接可见，无 tab 角色
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByText('基本信息')).toBeInTheDocument();
    expect(screen.getByText('扩展')).toBeInTheDocument();
    expect(screen.getByText('常规设置')).toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
  });

  it('preset.form.groupBy=tabs 时按分类渲染 Tabs 标签页', () => {
    render(
      <FormDialog
        open
        mode="add"
        fields={[
          mapping('Name', { category: '基本信息' }),
          mapping('Secret', { category: '扩展' }),
          mapping('Remark'),
        ]}
        formPreset={{ groupBy: 'tabs' }}
      />,
    );
    expect(screen.getByRole('tab', { name: '基本信息' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '扩展' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '常规设置' })).toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
  });

  it('自定义页脚提交时只校验当前可见字段，并保留原有输入', async () => {
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <App>
        <FormDialog
          open
          mode="add"
          fields={[mapping('Name', { required: true }), mapping('Remark', { required: true })]}
          formPreset={{ patch: { Remark: { visibleWhen: (values) => values.Name === '显示' } } }}
          onSubmit={async (data) => {
            submitted = data;
          }}
          renderFooter={({ submitForm, okText }) => <button type="submit" form={submitForm}>{okText}</button>}
        />
      </App>,
    );
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '显示' } });
    await waitFor(() => expect(screen.getAllByRole('textbox')).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect((await screen.findAllByText('请输入Remark')).length).toBeGreaterThan(0);
    expect(submitted).toBeNull();
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '隐藏' } });
    await waitFor(() => expect(screen.getAllByRole('textbox')).toHaveLength(1));
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(submitted).toEqual({ Name: '隐藏' }));
    unmount();
  });

  it('编辑表单保存字段后仍出现主键之外的输入', () => {
    render(<FormDialog open mode="edit" row={{ id: 7, name: '原始值' }} fields={[mapping('Id', { primaryKey: true }), mapping('Name')]} />);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.getByDisplayValue('原始值')).toBeInTheDocument();
  });

  it('字段全部无 Category → 平铺渲染，无 Tabs', () => {
    render(
      <FormDialog
        open
        mode="add"
        fields={[mapping('Name'), mapping('Mail', { itemType: 'mail' })]}
      />,
    );
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByText('Name')).toBeInTheDocument();
    expect(screen.getByText('Mail')).toBeInTheDocument();
    expect(screen.getAllByRole('textbox')).toHaveLength(2);
  });

  it('编辑模式回填行数据，分组不影响取值', () => {
    render(
      <FormDialog
        open
        mode="edit"
        fields={[mapping('Name', { category: '基本信息' }), mapping('Enable', { category: '基本信息', typeName: 'Boolean' })]}
        row={{ Name: '张三', Enable: 'true' }}
      />,
    );
    expect(screen.getByDisplayValue('张三')).toBeInTheDocument();
  });

  it('编辑模式回填 camelCase 行数据（后端实体 JSON 大小写）', () => {
    // 回归：后端列表/详情接口返回 camelCase（{id,name,displayName,...}），
    // 而字段名为 PascalCase，直接 setFieldsValue 会全部落空（旧版编辑看不到数据）
    const { unmount } = render(
      <FormDialog
        open
        mode="edit"
        fields={[
          mapping('Name', { category: '基本信息' }),
          mapping('DisplayName', { category: '基本信息' }),
          mapping('Enable', { category: '基本信息', typeName: 'Boolean' }),
        ]}
        row={{ id: 2, name: 'Stone', displayName: '石头', enable: 'true' }}
      />,
    );
    expect(screen.getByDisplayValue('Stone')).toBeInTheDocument();
    expect(screen.getByDisplayValue('石头')).toBeInTheDocument();
    // 布尔串归一为开关开启
    expect(screen.getByRole('switch')).toBeChecked();
    // 显式卸载，清理 Modal 内部延迟计时器（避免全量跑时 unhandled error）
    unmount();
  });

  it('编辑模式提交模型携带主键', async () => {
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <FormDialog
        open
        mode="edit"
        fields={[mapping('Id', { primaryKey: true }), mapping('Name')]}
        row={{ id: 7, name: 'Stone' }}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '新名' } });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => {
      expect(submitted).toEqual({ Name: '新名', Id: 7 });
    });
    // 显式卸载，清理 Modal 内部延迟计时器（避免全量跑时 unhandled error）
    unmount();
  });

  it('保存触发 onSubmit 并携带表单值', async () => {
    let submitted: Record<string, unknown> | null = null;
    render(
      <FormDialog
        open
        mode="add"
        fields={[mapping('Name', { category: '基本信息' }), mapping('Secret', { category: '扩展' })]}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '李四' } });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    // onSubmit 为异步，等待完成后再断言
    await waitFor(() => {
      expect(submitted).toEqual({ Name: '李四' });
    });
  });

  it('显式 required 的数值/枚举同样拦截提交（必填统一口径）', async () => {
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <FormDialog
        open
        mode="add"
        fields={[
          mapping('Name', { required: true, displayName: '名称' }),
          mapping('Logins', { required: true, typeName: 'Int32', displayName: '登录数' }),
          mapping('Sex', { required: true, typeName: 'SexKinds', displayName: '性别', dataSource: { 0: '未知', 1: '男' } }),
        ]}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'u1' } });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect((await screen.findAllByText('请输入登录数')).length).toBeGreaterThan(0);
    expect((await screen.findAllByText('请输入性别')).length).toBeGreaterThan(0);
    expect(submitted).toBeNull();
    unmount();
  });

  it('字符串必填字段为空时拦截提交', async () => {
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <App>
        <FormDialog
          open
          mode="add"
          fields={[mapping('Name', { required: true, displayName: '名称' })]}
          onSubmit={async (data) => {
            submitted = data;
          }}
        />
      </App>,
    );
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect((await screen.findAllByText('请输入名称')).length).toBeGreaterThan(0);
    expect(submitted).toBeNull();
    unmount();
  });

  it('用户关联必填且未选择时拦截提交', async () => {
    mockSearchUsers.mockResolvedValue([]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <App>
        <FormDialog
          open
          mode="add"
          fields={[mapping('UserId', { typeName: 'Int32', itemType: 'user', required: true, displayName: '用户' })]}
          onSubmit={async (data) => {
            submitted = data;
          }}
        />
      </App>,
    );
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect((await screen.findAllByText('请输入用户')).length).toBeGreaterThan(0);
    expect(submitted).toBeNull();
    unmount();
  });

  it('选择用户后保存提交用户编号', async () => {
    mockSearchUsers.mockResolvedValue([{ id: 9, name: '李四' }]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <FormDialog
        open
        mode="add"
        fields={[mapping('UserId', { typeName: 'Int32', itemType: 'user', displayName: '用户' })]}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    fireEvent.mouseDown(document.querySelector('.ant-select-content')!);
    await waitFor(() => expect(screen.getByText('李四')).toBeInTheDocument());
    fireEvent.click(screen.getByText('李四'));
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(submitted).toEqual({ UserId: 9 }));
    unmount();
  });

  it('必填用户字段初值为 0 时拦截提交', async () => {
    mockSearchUsers.mockResolvedValue([]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <App>
        <FormDialog
          open
          mode="edit"
          fields={[
            mapping('Id', { typeName: 'Int32', primaryKey: true }),
            mapping('UserId', { typeName: 'Int32', itemType: 'user', required: true, displayName: '用户' }),
          ]}
          row={{ id: 1, userId: 0 }}
          onSubmit={async (data) => {
            submitted = data;
          }}
        />
      </App>,
    );
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect((await screen.findAllByText('请输入用户')).length).toBeGreaterThan(0);
    expect(submitted).toBeNull();
    unmount();
  });

  it('mapField 用户字段选择后保存关联键', async () => {
    mockSearchUsers.mockResolvedValue([{ id: 9, name: '李四' }]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <FormDialog
        open
        mode="add"
        fields={[
          mapping('UserName', {
            mapField: 'UserId',
            mapTypeName: 'Int32',
            typeName: 'String',
            itemType: 'user',
            readOnly: true,
          } as Partial<DataField>),
        ]}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    fireEvent.mouseDown(document.querySelector('.ant-select-content')!);
    await waitFor(() => expect(screen.getByText('李四')).toBeInTheDocument());
    fireEvent.click(screen.getByText('李四'));
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(submitted).toEqual({ UserId: 9 }));
    unmount();
  });

  it('可空用户字段初值 0 未触碰时保持原值，不提交 null', async () => {
    mockSearchUsers.mockResolvedValue([]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <FormDialog
        open
        mode="edit"
        fields={[
          mapping('Id', { typeName: 'Int32', primaryKey: true }),
          mapping('UserId', { typeName: 'Int32', itemType: 'user', nullable: true, displayName: '用户' }),
        ]}
        row={{ id: 1, userId: 0 }}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(submitted).toEqual({ Id: 1 }));
    expect(submitted).not.toHaveProperty('UserId');
    unmount();
  });

  it('映射用户字段初始 null 未触碰时不误拦截保存', async () => {
    mockSearchUsers.mockResolvedValue([]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <FormDialog
        open
        mode="edit"
        fields={[
          mapping('Id', { typeName: 'Int32', primaryKey: true }),
          mapping('UserName', {
            mapField: 'UserId',
            mapTypeName: 'Int32',
            typeName: 'String',
            itemType: 'user',
            readOnly: true,
          } as Partial<DataField>),
        ]}
        row={{ id: 1, userId: null, userName: '' }}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(submitted).toEqual({ Id: 1 }));
    unmount();
  });

  it('编辑态清空普通用户字段时按真实 PUT 契约提交关联键 0', async () => {
    mockSearchUsers.mockResolvedValue([{ id: 7, name: '张三' }]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <FormDialog
        open
        mode="edit"
        fields={[
          mapping('Id', { typeName: 'Int32', primaryKey: true }),
          mapping('UserId', { typeName: 'Int32', itemType: 'user', displayName: '用户' }),
        ]}
        row={{ id: 1, userId: 7 }}
        onSubmit={async (data) => {
          submitted = data;
        }}
      />,
    );
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());
    fireEvent.click(document.querySelector('.ant-select-clear')!);
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(submitted).toEqual({ UserId: 0, Id: 1 }));
    unmount();
  });

  it('映射用户字段编辑态清空时阻止保存并提示原因', async () => {
    mockSearchUsers.mockResolvedValue([{ id: 7, name: '张三' }]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <App>
        <FormDialog
          open
          mode="edit"
          fields={[
            mapping('Id', { typeName: 'Int32', primaryKey: true }),
            mapping('UserName', {
              mapField: 'UserId',
              mapTypeName: 'Int32',
              typeName: 'String',
              itemType: 'user',
              readOnly: true,
            } as Partial<DataField>),
          ]}
          row={{ id: 1, userId: 7, userName: '张三' }}
          onSubmit={async (data) => {
            submitted = data;
          }}
        />
      </App>,
    );
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());
    fireEvent.click(document.querySelector('.ant-select-clear')!);
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect((await screen.findAllByText('暂不支持清空映射用户关联')).length).toBeGreaterThan(0);
    expect(submitted).toBeNull();
    unmount();
  });

  it('mapField 必填用户字段初值 0 时拦截提交', async () => {
    mockSearchUsers.mockResolvedValue([]);
    let submitted: Record<string, unknown> | null = null;
    const { unmount } = render(
      <App>
        <FormDialog
          open
          mode="edit"
          fields={[
            mapping('Id', { typeName: 'Int32', primaryKey: true }),
            mapping('UserName', {
              mapField: 'UserId',
              mapTypeName: 'Int32',
              typeName: 'String',
              itemType: 'user',
              readOnly: true,
              required: true,
              displayName: '用户',
            } as Partial<DataField>),
          ]}
          row={{ id: 1, userId: 0, userName: '' }}
          onSubmit={async (data) => {
            submitted = data;
          }}
        />
      </App>,
    );
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect((await screen.findAllByText('请输入用户')).length).toBeGreaterThan(0);
    expect(submitted).toBeNull();
    unmount();
  });

  it('只读用户字段不渲染可编辑选择器', () => {
    mockSearchUsers.mockResolvedValue([]);
    const { container, unmount } = render(
      <FormDialog
        open
        mode="add"
        fields={[mapping('UserId', { typeName: 'Int32', itemType: 'user', readOnly: true, displayName: '用户' })]}
      />,
    );
    expect(container.querySelector('.ant-select')).toBeNull();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
    unmount();
  });

  it('字段带 Description → 同排展示裁剪后的描述', () => {
    render(
      <FormDialog
        open
        mode="add"
        fields={[mapping('Name', { displayName: '名称', description: '名称。实体名称' })]}
      />,
    );
    // 标签与裁剪后的描述同排展示（描述带 title 悬浮完整）
    expect(screen.getByText('名称')).toBeInTheDocument();
    expect(screen.getByText('实体名称')).toBeInTheDocument();
    expect(screen.getByTitle('实体名称')).toBeInTheDocument();
  });

  it('Description 与 DisplayName 相同 → 不渲染描述列', () => {
    render(
      <FormDialog
        open
        mode="add"
        fields={[mapping('Name', { displayName: '名称', description: '名称' })]}
      />,
    );
    // 仅标签一个「名称」，裁剪后为空串的描述不展示
    expect(screen.getAllByText('名称')).toHaveLength(1);
  });
});
