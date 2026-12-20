/**
 * ConfigPage 配置页测试
 *
 * 覆盖：ObjectController 整对象绑定下，空用户关联省略键（不据 ConfigController 强制
 * nullable=true 生成 null）；初值 0 未触碰保持 0。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { App } from 'antd';
import ConfigPage from '../ConfigPage';
import { searchUsers } from '@/api/userSearch';
import { FORM_SURFACE_KEY, getFormSurface, setFormSurface } from '@/stores/formSurface';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  getPage: vi.fn(),
}));

vi.mock('@/api', () => ({ api: { client: { get: mocks.get, put: mocks.put }, page: { getPage: mocks.getPage } } }));
vi.mock('@/api/userSearch', () => ({ searchUsers: vi.fn() }));

const mockSearchUsers = vi.mocked(searchUsers);

const META = {
  data: {
    editForm: [
      { name: 'UserId', displayName: '用户', typeName: 'Int32', itemType: 'user', nullable: true },
    ],
  },
};

const MAP_FIELD_META = {
  data: {
    editForm: [
      {
        name: 'UserName',
        displayName: '用户',
        typeName: 'String',
        itemType: 'user',
        mapField: 'UserId',
        mapTypeName: 'Int32',
        readOnly: true,
      },
    ],
  },
};

const META_WITH_TITLE = {
  data: {
    editForm: [
      { name: 'UserId', displayName: '用户', typeName: 'Int32', itemType: 'user', nullable: true },
      { name: 'Title', displayName: '标题', typeName: 'String', nullable: true },
    ],
  },
};

const MAP_FIELD_META_WITH_TITLE = {
  data: {
    editForm: [
      {
        name: 'UserName',
        displayName: '用户',
        typeName: 'String',
        itemType: 'user',
        mapField: 'UserId',
        mapTypeName: 'Int32',
        readOnly: true,
      },
      { name: 'Title', displayName: '标题', typeName: 'String', nullable: true },
    ],
  },
};

const TEXT_META = {
  data: {
    editForm: [{ name: 'Title', displayName: '标题', typeName: 'String', nullable: true }],
  },
};

describe('ConfigPage 配置页用户关联', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.put.mockReset();
    mocks.getPage.mockReset();
    mockSearchUsers.mockReset();
    mocks.getPage.mockResolvedValue(META);
    setFormSurface('drawer');
  });

  it('清空用户关联时显式阻止保存，不发 PUT', async () => {
    mocks.get.mockResolvedValue({ data: { data: { userId: 7 } } });
    mockSearchUsers.mockResolvedValue([{ id: 7, name: '张三' }]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());

    fireEvent.click(document.querySelector('.ant-select-clear')!);
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    expect((await screen.findAllByText('暂不支持清空用户关联，请恢复原值')).length).toBeGreaterThan(0);
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it('映射用户字段清空时同样阻止保存，不发 PUT', async () => {
    mocks.getPage.mockResolvedValue(MAP_FIELD_META);
    mocks.get.mockResolvedValue({ data: { data: { userId: 7 } } });
    mockSearchUsers.mockResolvedValue([{ id: 7, name: '张三' }]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());

    fireEvent.click(document.querySelector('.ant-select-clear')!);
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    expect((await screen.findAllByText('暂不支持清空用户关联，请恢复原值')).length).toBeGreaterThan(0);
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it('无改动时保存与恢复均禁用，不发送 PUT', async () => {
    mocks.get.mockResolvedValue({ data: { data: { userId: null } } });
    mockSearchUsers.mockResolvedValue([]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));

    const save = screen.getByRole('button', { name: /保存设置/ });
    const restore = screen.getByRole('button', { name: /^恢复$/ });
    expect(save).toBeDisabled();
    expect(restore).toBeDisabled();
    fireEvent.click(save);
    fireEvent.click(restore);
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it('初值 null 未触碰且只改其他字段时，PUT 原样包含 UserId:null', async () => {
    mocks.getPage.mockResolvedValue(META_WITH_TITLE);
    mocks.get.mockResolvedValue({ data: { data: { userId: null, title: 'old' } } });
    mockSearchUsers.mockResolvedValue([]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByDisplayValue('old')).toBeInTheDocument());

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'new' } });
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));

    expect(mocks.put.mock.calls[0][1]).toEqual({ UserId: null, Title: 'new' });
  });

  it('配置元数据统一标记 virtual=true 时仍提交全部配置键，避免把其它设置恢复默认', async () => {
    mocks.getPage.mockResolvedValue({
      data: {
        editForm: [
          { name: 'Title', displayName: '标题', typeName: 'String', nullable: true, virtual: true },
          { name: 'AISwitch', displayName: 'AI 总开关', typeName: 'Boolean', nullable: true, virtual: true },
        ],
      },
    });
    mocks.get.mockResolvedValue({ data: { data: { title: 'old', aiSwitch: true } } });
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByDisplayValue('old')).toBeInTheDocument());

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'new' } });
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));

    expect(mocks.put.mock.calls[0][1]).toEqual({ Title: 'new', AISwitch: true });
  });

  it('映射键初值 null 未触碰且只改其他字段时，PUT 原样包含 UserId:null', async () => {
    mocks.getPage.mockResolvedValue(MAP_FIELD_META_WITH_TITLE);
    mocks.get.mockResolvedValue({ data: { data: { userId: null, title: 'old' } } });
    mockSearchUsers.mockResolvedValue([]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByDisplayValue('old')).toBeInTheDocument());

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'new' } });
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));

    expect(mocks.put.mock.calls[0][1]).toEqual({ UserId: null, Title: 'new' });
  });

  it('初始用户键缺失且只改其他字段时阻止保存并提示', async () => {
    mocks.getPage.mockResolvedValue(META_WITH_TITLE);
    mocks.get.mockResolvedValue({ data: { data: { title: 'old' } } });
    mockSearchUsers.mockResolvedValue([]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByDisplayValue('old')).toBeInTheDocument());

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'new' } });
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    expect((await screen.findAllByText('无法确认配置用户关联初始值，暂不支持保存')).length).toBeGreaterThan(0);
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it('mapField 用户字段按关联键回填并保存', async () => {
    mocks.getPage.mockResolvedValue(MAP_FIELD_META);
    mocks.get.mockResolvedValue({ data: { data: { userId: 7 } } });
    mockSearchUsers.mockResolvedValue([
      { id: 7, name: '张三' },
      { id: 9, name: '李四' },
    ]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    // 关联键回填：显示字段名 UserName 不携带值，必须按 mapField 读取 UserId
    await waitFor(() => expect(screen.getByText('张三')).toBeInTheDocument());

    fireEvent.mouseDown(document.querySelector('.ant-select-content')!);
    await waitFor(() => expect(screen.getByText('李四')).toBeInTheDocument());
    fireEvent.click(screen.getByText('李四'));
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));

    expect(mocks.put.mock.calls[0][1]).toEqual({ UserId: 9 });
  });

  it('初值 0 未触碰且只改其他字段时按 0 提交，不转成 null', async () => {
    mocks.getPage.mockResolvedValue(META_WITH_TITLE);
    mocks.get.mockResolvedValue({ data: { data: { userId: 0, title: 'old' } } });
    mockSearchUsers.mockResolvedValue([]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByDisplayValue('old')).toBeInTheDocument());

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'new' } });
    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));

    expect(mocks.put.mock.calls[0][1]).toEqual({ UserId: 0, Title: 'new' });
  });
});

describe('ConfigPage 加载隔离、草稿与保存状态', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.put.mockReset();
    mocks.getPage.mockReset();
    mockSearchUsers.mockReset();
    mocks.getPage.mockResolvedValue(TEXT_META);
    mockSearchUsers.mockResolvedValue([]);
    setFormSurface('drawer');
  });

  it('对象 GET 失败时显示原因、禁用保存且不 PUT；重试成功后恢复表单', async () => {
    mocks.get
      .mockRejectedValueOnce(new Error('object down'))
      .mockResolvedValueOnce({ data: { data: { title: '服务端值' } } });
    render(
      <App>
        <ConfigPage type="/Admin/Core" />
      </App>,
    );

    expect(
      await screen.findByText('当前配置读取失败，已禁止提交。请重试，避免用空值覆盖已有配置。'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    const save = screen.getByRole('button', { name: /保存设置/ });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(mocks.put).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    expect(await screen.findByDisplayValue('服务端值')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));
  });

  it('字段元数据失败时显示元数据错误，不渲染空表单也不 PUT', async () => {
    mocks.getPage.mockRejectedValueOnce(new Error('meta down'));
    mocks.get.mockResolvedValue({ data: { data: { title: '已有配置' } } });
    render(
      <App>
        <ConfigPage type="/Admin/Core" />
      </App>,
    );

    expect(await screen.findByText('配置字段读取失败，请重试。')).toBeInTheDocument();
    expect(screen.queryByDisplayValue('已有配置')).toBeNull();
    expect(screen.queryByRole('textbox')).toBeNull();
    const save = screen.getByRole('button', { name: /保存设置/ });
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it('恢复同时回滚字段与打开方式草稿，不发送 PUT', async () => {
    mocks.get.mockResolvedValue({ data: { data: { title: 'old' } } });
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'draft' } });
    fireEvent.click(screen.getByRole('radio', { name: /居中弹窗/ }));
    expect(screen.getByTestId('config-status')).toHaveTextContent('有未保存的修改');
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: /^恢复$/ }));
    expect(screen.getByDisplayValue('old')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /右侧抽屉/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).not.toBeChecked();
    expect(screen.getByTestId('config-status')).toHaveTextContent('已保存');
    expect(screen.getByRole('button', { name: /保存设置/ })).toBeDisabled();
    expect(getFormSurface()).toBe('drawer');
    expect(mocks.put).not.toHaveBeenCalled();
  });

  it('保存失败保留字段与打开方式草稿；重试成功才落盘并更新基线', async () => {
    mocks.put.mockRejectedValueOnce(new Error('保存服务暂不可用'));
    mocks.get.mockResolvedValue({ data: { data: { title: 'old' } } });
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'new' } });
    fireEvent.click(screen.getByRole('radio', { name: /居中弹窗/ }));
    fireEvent.click(screen.getByRole('button', { name: /保存设置/ }));
    expect((await screen.findAllByText('保存服务暂不可用')).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByRole('button', { name: /保存设置/ })).not.toBeDisabled());
    expect(screen.getByTestId('config-status')).toHaveTextContent('有未保存的修改');
    expect(screen.getByDisplayValue('new')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).toBeChecked();
    expect(getFormSurface()).toBe('drawer');
    expect(localStorage.getItem(FORM_SURFACE_KEY)).toBe('drawer');
    expect(mocks.put).toHaveBeenCalledTimes(1);

    mocks.put.mockResolvedValueOnce({});
    fireEvent.click(screen.getByRole('button', { name: /保存设置/ }));
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));
    expect(getFormSurface()).toBe('modal');
    expect(localStorage.getItem(FORM_SURFACE_KEY)).toBe('modal');
    expect(screen.getByTestId('form-surface-status')).toHaveTextContent('当前生效：居中弹窗');
    expect(screen.getByRole('button', { name: /保存设置/ })).toBeDisabled();
    expect(mocks.put.mock.calls[1][1]).toEqual({ Title: 'new' });

    fireEvent.change(screen.getByDisplayValue('new'), { target: { value: 'after-save' } });
    fireEvent.click(screen.getByRole('button', { name: /^恢复$/ }));
    expect(screen.getByDisplayValue('new')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).toBeChecked();
    expect(screen.getByTestId('config-status')).toHaveTextContent('已保存');
  });

  it('保存中禁用恢复、保存与偏好选择，重复点击只发送一次 PUT', async () => {
    let finishPut!: (value: unknown) => void;
    mocks.put.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishPut = resolve;
        }),
    );
    mocks.get.mockResolvedValue({ data: { data: { title: 'old' } } });
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));

    fireEvent.change(screen.getByDisplayValue('old'), { target: { value: 'saving' } });
    fireEvent.click(screen.getByRole('button', { name: /保存设置/ }));
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('保存中…'));
    const save = screen.getByRole('button', { name: /保存设置/ });
    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: /^恢复$/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /右侧抽屉/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).toBeDisabled();
    fireEvent.click(save);
    fireEvent.click(save);
    expect(mocks.put).toHaveBeenCalledTimes(1);

    finishPut({});
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));
    expect(screen.getByRole('button', { name: /保存设置/ })).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue('saving'), { target: { value: 'again' } });
    fireEvent.click(screen.getByRole('button', { name: /^恢复$/ }));
    expect(screen.getByDisplayValue('saving')).toBeInTheDocument();
    expect(mocks.put).toHaveBeenCalledTimes(1);
  });

  it('非 Cube 设置页不显示本地偏好卡，仍可修改并原样保存 React 配置字段', async () => {
    mocks.get.mockResolvedValue({ data: { data: { title: '旧皮肤值' } } });
    render(
      <App>
        <ConfigPage type="/Admin/React" />
      </App>,
    );
    await waitFor(() => expect(screen.getByTestId('config-status')).toHaveTextContent('已保存'));
    expect(screen.queryByTestId('form-surface-preference')).toBeNull();
    expect(screen.queryByRole('radio')).toBeNull();

    fireEvent.change(screen.getByDisplayValue('旧皮肤值'), { target: { value: '新皮肤值' } });
    fireEvent.click(screen.getByRole('button', { name: /保存设置/ }));
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));
    expect(mocks.put).toHaveBeenCalledWith('/Admin/React', { Title: '新皮肤值' });
    expect(getFormSurface()).toBe('drawer');
    expect(localStorage.getItem(FORM_SURFACE_KEY)).toBe('drawer');
  });
});
