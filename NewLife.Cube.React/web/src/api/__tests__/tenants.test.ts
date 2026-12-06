/**
 * 我的租户 API 单测
 *
 * 覆盖：/Auth/Tenants 解包、业务错误、切换租户走 query 参数。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

vi.mock('@/api', () => ({
  silentServiceClient: { get: mocks.get, post: mocks.post },
}));

import { fetchTenantMemberships, switchTenant } from '../tenants';

describe('tenants API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('读取 /Auth/Tenants 并解包 data', async () => {
    const data = { enableTenant: true, currentTenantId: 1, isSystemAdmin: true, items: [] };
    mocks.get.mockResolvedValue({ data: { code: 0, data } });

    await expect(fetchTenantMemberships()).resolves.toEqual(data);
    expect(mocks.get).toHaveBeenCalledWith('/Auth/Tenants');
  });

  it('业务码非 0 时抛出后端消息', async () => {
    mocks.get.mockResolvedValue({ data: { code: 500, message: 'denied' } });

    await expect(fetchTenantMemberships()).rejects.toThrow('denied');
  });

  it('切换租户走查询字符串 tenantId', async () => {
    mocks.post.mockResolvedValue({ data: { code: 0, data: true } });

    await switchTenant(2);

    expect(mocks.post).toHaveBeenCalledWith('/Auth/SwitchTenant', null, { params: { tenantId: 2 } });
  });

  it('切换失败时抛出后端消息', async () => {
    mocks.post.mockResolvedValue({ data: { code: 500, message: 'not a member' } });

    await expect(switchTenant(2)).rejects.toThrow('not a member');
  });
});
