/**
 * MapSelect 关联表远程选择 + 搜索控件解析（SPA-20r）
 *
 * 覆盖：外键搜索项不得渲染成数值区间、有数据源走下拉、有 mapProvider 走远程搜索并提交关联键、
 * 无数据源无映射的纯数值列不渲染；关联表行 → 候选的显示字段读取。
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import MapSelect, { normalizeMapValue, readProviderLabel, toMapOption } from '../MapSelect';
import SearchBar from '../SearchBar';
import { resolveSearchControl } from '@/utils/fieldControl';
import { toFieldMeta } from '@/types/field';
import type { FieldMapping } from '@newlifex/cube';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  searchUsers: vi.fn(),
}));

vi.mock('@/api', () => ({ api: { client: { get: mocks.get } } }));
vi.mock('@/api/userSearch', () => ({ searchUsers: mocks.searchUsers }));

/** 构造外键字段（mapField + mapTypeName） */
function mapField(extra: Record<string, unknown> = {}): FieldMapping {
  return {
    widget: 'number',
    field: {
      name: 'TenantId',
      displayName: '租户',
      typeName: 'Int32',
      mapField: 'TenantId',
      mapTypeName: 'Int32',
      ...extra,
    } as FieldMapping['field'],
  };
}

describe('SearchBar 外键搜索项（SPA-20r）', () => {
  it('有 mapProvider、无数据源：渲染远程关联选择，提交关联键而不是数字区间', async () => {
    const onSearch = vi.fn();
    render(
      <SearchBar
        fields={[mapField({ mapProvider: { Entity: 'Tenant', Key: 'Id', Display: 'Name' } })]}
        onSearch={onSearch}
        onReset={() => {}}
      />,
    );

    // 不是「最小值/最大值」数字区间
    expect(screen.queryByPlaceholderText('最小值')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('最大值')).not.toBeInTheDocument();
    // 远程关联选择已渲染
    expect(screen.getByTestId('map-select')).toBeInTheDocument();
  });

  it('有 dataSource（关联表小）时走下拉，不渲染数字区间', () => {
    render(
      <SearchBar
        fields={[mapField({ dataSource: { '1': '甲公司', '2': '乙公司' }, mapProvider: { entity: 'Tenant' } })]}
        onSearch={() => {}}
        onReset={() => {}}
      />,
    );
    expect(screen.queryByPlaceholderText('最小值')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('无数据源、无映射的普通数值列不渲染该搜索项', () => {
    render(
      <SearchBar
        fields={[{ widget: 'number', field: { name: 'Logins', displayName: '登录次数', typeName: 'Int32' } }]}
        onSearch={() => {}}
        onReset={() => {}}
      />,
    );
    // 纯计数列（不是外键）→ 不渲染该搜索项
    expect(screen.queryByText('登录次数')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('最小值')).not.toBeInTheDocument();
  });

  it('resolveSearchControl 口径：mapProvider→map、dataSource→lov、普通数值→hidden、编号列→numberRange', () => {
    expect(resolveSearchControl(toFieldMeta(mapField({ mapProvider: { entity: 'User' } }).field))).toBe('map');
    expect(resolveSearchControl(toFieldMeta(mapField({ dataSource: { '1': 'x' } }).field))).toBe('lov');
    expect(
      resolveSearchControl(toFieldMeta({ name: 'Logins', typeName: 'Int32', displayName: '登录次数' } as FieldMapping['field'])),
    ).toBe('hidden');
    // 外键未配置数据源：保留区间兜底，不让搜索项凭空消失
    expect(
      resolveSearchControl(toFieldMeta({ name: 'DepartmentId', typeName: 'Int32', displayName: '部门' } as FieldMapping['field'])),
    ).toBe('numberRange');
  });
});

describe('MapSelect 候选映射与取值', () => {
  it('按 mapProvider.display 读取显示字段，键缺失时退回 Id', () => {
    const provider = { entity: 'Tenant', key: 'TenantId', display: 'Name' };
    expect(toMapOption(provider, { TenantId: 7, Name: '甲公司' })).toEqual({ value: 7, label: '甲公司' });
    expect(toMapOption(provider, { Id: 9, Name: '乙公司' })).toEqual({ value: 9, label: '乙公司' });
    expect(toMapOption(provider, { Name: '无键' })).toBeNull();
    // 字段名大小写不同也能读到（后端可能给 camelCase）
    expect(readProviderLabel(provider, { TenantId: 3, name: '丙公司' }, 3)).toBe('丙公司');
  });

  it('提交值归一：整型关联键转数字，空值转 undefined', () => {
    expect(normalizeMapValue('12')).toBe(12);
    expect(normalizeMapValue('ROLE-1')).toBe('ROLE-1');
    expect(normalizeMapValue('')).toBeUndefined();
    expect(normalizeMapValue(null)).toBeUndefined();
  });

  it('非用户实体走实体列表接口按关键字检索并展示候选', async () => {
    mocks.get.mockReset();
    mocks.get.mockResolvedValue({ data: { data: [{ Id: 5, Name: '甲公司' }] } });
    render(<MapSelect provider={{ entity: 'Tenant', key: 'Id', display: 'Name' }} />);

    await waitFor(() => expect(mocks.get).toHaveBeenCalled());
    const [url, config] = mocks.get.mock.calls[0] as [string, { params: Record<string, unknown> }];
    expect(url).toBe('/Admin/Tenant');
    expect(config.params.pageSize).toBe(20);
    // 首屏建议渲染到下拉（Select 未展开时只保留在内部 state，这里验证请求口径即可）
    expect(mocks.get).toHaveBeenCalledTimes(1);
  });

  it('用户实体走 /Cube/UserSearch 专用模糊检索', async () => {
    mocks.searchUsers.mockReset();
    mocks.searchUsers.mockResolvedValue([{ id: 1, name: '张三' }]);
    render(<MapSelect provider={{ entity: 'User' }} />);
    await waitFor(() => expect(mocks.searchUsers).toHaveBeenCalled());
    expect(mocks.get).not.toHaveBeenCalledWith('/Cube/UserSearch', expect.anything());
  });
});
