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

describe('ConfigPage 配置页用户关联', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.put.mockReset();
    mocks.getPage.mockReset();
    mockSearchUsers.mockReset();
    mocks.getPage.mockResolvedValue(META);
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

  it('初值 null 未触碰时不误拦截保存', async () => {
    mocks.get.mockResolvedValue({ data: { data: { userId: null } } });
    mockSearchUsers.mockResolvedValue([]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(mocks.getPage).toHaveBeenCalled());

    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));
    expect(mocks.put.mock.calls[0][1]).toEqual({ UserId: null });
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

  it('初值 0 未触碰时按 0 提交，不转成 null', async () => {
    mocks.get.mockResolvedValue({ data: { data: { userId: 0 } } });
    mockSearchUsers.mockResolvedValue([]);
    render(
      <App>
        <ConfigPage type="/Admin/Cube" />
      </App>,
    );
    await waitFor(() => expect(mocks.getPage).toHaveBeenCalled());

    fireEvent.click(screen.getAllByRole('button', { name: /保存设置/ })[0]);
    await waitFor(() => expect(mocks.put).toHaveBeenCalledTimes(1));

    expect(mocks.put.mock.calls[0][1]).toEqual({ UserId: 0 });
  });
});
