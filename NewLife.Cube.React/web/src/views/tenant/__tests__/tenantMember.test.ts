/**
 * 租户成员管理工具函数单元测试（K-03/SPA-63）
 *
 * 覆盖：后端 RoleIds 逗号串解析、meta 角色数据源（字典 / 数组）解析、缺少数据源时返回 null。
 */
import { describe, expect, it, vi } from 'vitest';
import { extractDataSource, filterTenantRoles, parseRoleIds, readMetaFields } from '@/views/tenant/TenantMemberPage';
import { fetchTenantMembers } from '@/api/tenantMembers';

const mocks = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/api', () => ({ api: { client: { get: mocks.get } } }));

describe('parseRoleIds', () => {
  it('逗号/分号分隔字符串解析为编号数组', () => {
    expect(parseRoleIds({ id: 1, roleIds: '1,2,3' })).toEqual([1, 2, 3]);
    expect(parseRoleIds({ id: 1, roleIds: '4;5' })).toEqual([4, 5]);
  });

  it('数组与空值安全处理', () => {
    expect(parseRoleIds({ id: 1, roleIds: [7, 8] as never })).toEqual([7, 8]);
    expect(parseRoleIds({ id: 1 })).toEqual([]);
    expect(parseRoleIds(null)).toEqual([]);
  });
});

describe('extractDataSource', () => {
  it('字典形式 { id: name } 转为选项', () => {
    expect(extractDataSource({ name: 'RoleIds', dataSource: { 1: '管理员', 2: '成员' } })).toEqual([
      { value: 1, label: '管理员' },
      { value: 2, label: '成员' },
    ]);
  });

  it('数组形式 [{ value, label }] 转为选项', () => {
    expect(extractDataSource({ dataSource: [{ value: 3, label: '访客' }, { id: 4, name: '审计' }] })).toEqual([
      { value: 3, label: '访客' },
      { value: 4, label: '审计' },
    ]);
  });

  it('无数据源返回 null', () => {
    expect(extractDataSource({ name: 'RoleIds' })).toBeNull();
    expect(extractDataSource(null)).toBeNull();
  });
});

describe('readMetaFields（对齐 getPage 实际返回形状）', () => {
  it('getPage 已把 envelope 展开：meta 直接带 form.fields', () => {
    const meta = { entity: 'TenantUser', form: { fields: [{ name: 'RoleIds' }, { name: 'UserId' }] } };
    expect(readMetaFields(meta, 'form')).toHaveLength(2);
  });

  it('兼容 form 为数组、只有 editForm、以及完全缺失', () => {
    expect(readMetaFields({ form: [{ name: 'RoleId' }] }, 'form')).toEqual([{ name: 'RoleId' }]);
    expect(readMetaFields({ editForm: { fields: [{ name: 'RoleId' }] } }, 'form')).toEqual([{ name: 'RoleId' }]);
    expect(readMetaFields(undefined, 'form')).toEqual([]);
    expect(readMetaFields({ form: {} }, 'form')).toEqual([]);
  });
});

describe('filterTenantRoles（按租户收口角色候选）', () => {
  const ALL = [
    { value: 1, label: '管理员' },
    { value: 2, label: '高级用户' },
    { value: 8, label: '租户管理员' },
    { value: 10, label: '普通用户-默认租户' },
  ];

  it('已知成员角色时只保留当前租户的角色（不列系统/其它租户角色）', () => {
    expect(filterTenantRoles(ALL, new Set([10])).map((r) => r.value)).toEqual([10]);
  });

  it('还没有成员时保留全量，避免无从选第一个成员的角色', () => {
    expect(filterTenantRoles(ALL, new Set()).map((r) => r.value)).toEqual([1, 2, 8, 10]);
  });
});

describe('fetchTenantMembers（分页字段取 page）', () => {
  it('从 page.totalCount 读取总数（不是 pager）', async () => {
    mocks.get.mockResolvedValue({
      data: {
        code: 0,
        data: [{ id: 1, userName: 'a' }],
        page: { pageIndex: 1, pageSize: 5, totalCount: 22, longTotalCount: '22' },
      },
    });
    const page = await fetchTenantMembers({ tenantId: 1, pageIndex: 1, pageSize: 5 });
    expect(page.list).toHaveLength(1);
    expect(page.pager.totalCount).toBe(22);
  });

  it('大表时优先 longTotalCount，超出 Int32 也不丢精度', async () => {
    mocks.get.mockResolvedValue({
      data: { code: 0, data: [], page: { pageIndex: 1, pageSize: 5, totalCount: 2147483647, longTotalCount: '3000000000' } },
    });
    const page = await fetchTenantMembers({ tenantId: 1, pageIndex: 1, pageSize: 5 });
    expect(page.pager.totalCount).toBe(3000000000);
  });

  it('缺少 page 时退回行数', async () => {
    mocks.get.mockResolvedValue({ data: { code: 0, data: [{ id: 1 }, { id: 2 }] } });
    const page = await fetchTenantMembers({ tenantId: 1 });
    expect(page.pager.totalCount).toBe(2);
  });
});
