/**
 * 租户成员管理工具函数单元测试（K-03/SPA-63）
 *
 * 覆盖：后端 RoleIds 逗号串解析、meta 角色数据源（字典 / 数组）解析、缺少数据源时返回 null。
 */
import { describe, expect, it } from 'vitest';
import { extractDataSource, parseRoleIds } from '@/views/tenant/TenantMemberPage';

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
