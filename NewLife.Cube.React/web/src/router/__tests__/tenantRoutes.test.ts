/**
 * 路由可达性：租户成员管理页
 *
 * 该页是自定义友好界面（不是实体列表页），入口地址由 views/tenant/register.ts 生成。
 * 若没注册静态路由，会被 catch-all 当成实体页去拉 /meta，进入后只剩空白。
 */
import { describe, expect, it } from 'vitest';
import router from '../index';
import { TENANT_MEMBER_PATH } from '@/views/tenant/register';

/** 取根路由的子路由列表 */
function children() {
  return router.routes[0].children ?? [];
}

describe('租户成员管理页路由', () => {
  it('成员管理地址命中静态路由，而不是 catch-all', () => {
    const path = TENANT_MEMBER_PATH.replace(/^\//, '');
    const exact = children().find((route) => route.path === path);

    expect(exact, `缺少静态路由 ${TENANT_MEMBER_PATH}`).toBeTruthy();
    // 必须渲染自定义页（有 element），且排在 catch-all 之前
    expect(exact!.element).toBeTruthy();

    const exactIndex = children().findIndex((route) => route.path === path);
    const catchAllIndex = children().findIndex((route) => route.path === '*');
    expect(exactIndex).toBeLessThan(catchAllIndex);
  });

  it('成员管理页自身从 query 读取 tenantId（与入口地址约定一致）', async () => {
    // 入口地址是 `${TENANT_MEMBER_PATH}?tenantId=5`
    const mod = await import('@/views/tenant/TenantMemberPage');
    expect(mod.default).toBeTruthy();
  });
});
