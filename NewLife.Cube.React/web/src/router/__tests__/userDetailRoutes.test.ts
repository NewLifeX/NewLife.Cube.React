/**
 * 用户详情路由兼容
 *
 * 皮肤现有地址是 `/Admin/User/Detail/:id`；同时注册 `/Admin/User/Detail`
 * 兼容 `?Id={id}`，并把参数归一化到现有地址，避免多标签丢目标。
 */
import { describe, expect, it } from 'vitest';
import router from '../index';

/** 取根路由的子路由列表 */
function children() {
  return router.routes[0].children ?? [];
}

describe('用户详情路由', () => {
  it('保留 /Admin/User/Detail/:id，并注册 /Admin/User/Detail 兼容路由', () => {
    const list = children();
    const compat = list.find((route) => route.path === 'Admin/User/Detail');
    const detail = list.find((route) => route.path === 'Admin/User/Detail/:id');
    const catchAllIndex = list.findIndex((route) => route.path === '*');

    expect(compat, '缺少 /Admin/User/Detail 兼容路由').toBeTruthy();
    expect(compat!.element).toBeTruthy();
    expect(detail).toBeTruthy();
    expect(detail!.element).toBeTruthy();
    expect(list.indexOf(compat!)).toBeLessThan(catchAllIndex);
    expect(list.indexOf(detail!)).toBeLessThan(catchAllIndex);
  });
});
