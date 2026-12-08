/**
 * 租户成员入口（SPA-63r）
 *
 * 覆盖：租户行 → 成员管理地址（带 tenantId）、无有效编号时不提供入口、
 * 名单扩展已注册并返回「成员」按钮。
 */
import { describe, expect, it } from 'vitest';
import { TENANT_MEMBER_PATH, tenantMemberUrl } from '../register';
import { getPageExtension } from '@/rendering/pageExtensions';

describe('租户成员管理入口（SPA-63r）', () => {
  it('租户行生成带 tenantId 的成员管理地址', () => {
    expect(tenantMemberUrl({ Id: 5 })).toBe(`${TENANT_MEMBER_PATH}?tenantId=5`);
    // 后端可能下发 camelCase，或关系行用 TenantId
    expect(tenantMemberUrl({ id: 7 })).toBe(`${TENANT_MEMBER_PATH}?tenantId=7`);
    expect(tenantMemberUrl({ TenantId: 9 })).toBe(`${TENANT_MEMBER_PATH}?tenantId=9`);
  });

  it('无有效租户编号时不给入口', () => {
    expect(tenantMemberUrl({})).toBeNull();
    expect(tenantMemberUrl({ Id: 0 })).toBeNull();
    expect(tenantMemberUrl({ Id: 'x' })).toBeNull();
  });

  it('租户列表扩展已注册，行操作提供「成员」按钮', () => {
    const ext = getPageExtension('admin/tenant');
    expect(ext?.rowActions).toBeTruthy();
    const actions = ext!.rowActions!({
      type: 'Admin/Tenant',
      query: {},
      selectedKeys: [],
      reload: () => {},
      row: { Id: 3 },
    });
    expect(actions.map((a) => a.key)).toEqual(['members']);
  });
});
