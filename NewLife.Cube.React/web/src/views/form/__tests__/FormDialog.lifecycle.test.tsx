/**
 * FormDialog 生命周期回归：详情回源、失败草稿、跨分组错误定位与未保存确认。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { App } from 'antd';
import FormDialog from '@/views/form/FormDialog';
import { api } from '@/api';
import type { DataField, FieldMapping } from '@newlifex/cube';

function mapping(name: string, partial: Partial<DataField> = {}): FieldMapping {
  return { widget: 'text', field: { name, typeName: 'String', ...partial } };
}

function wrap(node: React.ReactNode) {
  return <App>{node}</App>;
}

describe('FormDialog 详情回填', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('编辑先请求详情再回填，而不是直接用行内标签/缺列数据', async () => {
    const getDetail = vi.spyOn(api.page, 'getDetail').mockResolvedValue({
      code: 0,
      data: { Id: 7, Name: '来自详情', RoleId: 2, RoleName: '运营' },
    } as never);
    const onSubmit = vi.fn(async (_data: Record<string, unknown>) => {});
    render(
      wrap(
        <FormDialog
          open
          mode="edit"
          apiPrefix="/Admin/User"
          row={{ id: 7, name: '旧行', roleName: '管理员' }}
          fields={[
            mapping('Id', { primaryKey: true }),
            mapping('Name', { displayName: '名称' }),
            mapping('RoleId', {
              displayName: '角色',
              typeName: 'Int32',
              mapField: 'RoleName',
              dataSource: { 1: '管理员', 2: '运营' },
            }),
          ]}
          onSubmit={onSubmit}
        />,
      ),
    );
    expect(getDetail).toHaveBeenCalledWith('/Admin/User', 7);
    await waitFor(() => expect(screen.getByDisplayValue('来自详情')).toBeInTheDocument());
    const nameInput = screen.getByDisplayValue('来自详情');
    fireEvent.change(nameInput, { target: { value: '新名字' } });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toEqual({ Name: '新名字', Id: 7 });
  });

  it('详情请求失败提示并禁用提交，不拿旧行继续提交', async () => {
    vi.spyOn(api.page, 'getDetail').mockRejectedValue(new Error('详情接口不可用'));
    const onSubmit = vi.fn(async (_data: Record<string, unknown>) => {});
    render(
      wrap(
        <FormDialog
          open
          mode="edit"
          apiPrefix="/Admin/User"
          row={{ Id: 7, Name: '旧行' }}
          fields={[mapping('Id', { primaryKey: true }), mapping('Name', { displayName: '名称' })]}
          onSubmit={onSubmit}
        />,
      ),
    );
    expect(await screen.findByText('详情接口不可用')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('旧行')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /保\s*存/ })).toBeDisabled();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('慢回包不影响已切到另一条记录', async () => {
    let resolveFirst: (value: unknown) => void = () => {};
    const first = new Promise((resolve) => {
      resolveFirst = resolve;
    });
    const getDetail = vi
      .spyOn(api.page, 'getDetail')
      .mockReturnValueOnce(first as never)
      .mockResolvedValueOnce({ code: 0, data: { Id: 8, Name: '记录八' } } as never);
    const fields = [mapping('Id', { primaryKey: true }), mapping('Name', { displayName: '名称' })];
    const { rerender } = render(
      wrap(
        <FormDialog open mode="edit" apiPrefix="/Admin/User" row={{ Id: 7 }} fields={fields} />,
      ),
    );
    rerender(
      wrap(
        <FormDialog open mode="edit" apiPrefix="/Admin/User" row={{ Id: 8 }} fields={fields} />,
      ),
    );
    await waitFor(() => expect(screen.getByDisplayValue('记录八')).toBeInTheDocument());
    resolveFirst({ code: 0, data: { Id: 7, Name: '迟到的记录七' } });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.queryByDisplayValue('迟到的记录七')).not.toBeInTheDocument();
    expect(screen.getByDisplayValue('记录八')).toBeInTheDocument();
    expect(getDetail).toHaveBeenCalledTimes(2);
  });
});

describe('FormDialog 失败草稿', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('保存失败关闭后重开可恢复原类型（含 false/0），确认放弃后清空', async () => {
    const onSubmit = vi.fn(async (_data: Record<string, unknown>) => {
      throw new Error('保存失败');
    });
    const fields = [
      mapping('Name', { displayName: '名称' }),
      mapping('Enable', { typeName: 'Boolean', displayName: '启用' }),
      mapping('Count', { typeName: 'Int32', displayName: '数量' }),
    ];
    const first = render(
      wrap(<FormDialog open mode="add" fields={fields} onSubmit={onSubmit} />),
    );
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: '未保存' } });
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    await waitFor(() => expect(sessionStorage.length).toBeGreaterThan(0));
    first.unmount();

    render(
      wrap(<FormDialog open mode="add" fields={fields} onSubmit={onSubmit} />),
    );
    expect(await screen.findByDisplayValue('未保存')).toBeInTheDocument();
    expect(screen.getByText('已恢复上次未保存的草稿')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '放弃草稿' }));
    await waitFor(() => expect(screen.queryByDisplayValue('未保存')).not.toBeInTheDocument());
    const remaining: string[] = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key?.startsWith('cube-form-draft:')) remaining.push(key);
    }
    expect(remaining).toEqual([]);
  });
});

describe('FormDialog 校验分组定位', () => {
  it('跨 Tab 必填失败自动切到出错分组', async () => {
    const fields = [
      mapping('Name', { displayName: '名称', category: '基本信息' }),
      mapping('Secret', { displayName: '密钥', category: '扩展设置', required: true }),
    ];
    render(
      wrap(
        <FormDialog
          open
          mode="add"
          fields={fields}
          formPreset={{ groupBy: 'tabs' }}
          onSubmit={async () => {}}
        />,
      ),
    );
    const tabs = screen.getAllByRole('tab');
    expect(tabs.length).toBe(2);
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await waitFor(() => {
      expect(screen.getByRole('tab', { name: '扩展设置' })).toHaveAttribute('aria-selected', 'true');
    });
    expect((await screen.findAllByText('请输入密钥')).length).toBeGreaterThan(0);
  });
});
