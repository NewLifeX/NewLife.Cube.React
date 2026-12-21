/**
 * 用户列表复合首列单元测试
 *
 * 覆盖：@账号 + 脱敏联系方式、头像首字回退、前置列位置、详情链接与字段合并。
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { getPagePreset } from '@newlifex/cube';
import UserIdentityCell, {
  buildUserSecondary,
  maskContact,
  resolveUserIdentity,
  userIdentityTone,
} from '../UserIdentityCell';
import { getPageExtension } from '@/rendering/pageExtensions';
import '../register';

describe('用户列表复合首列', () => {
  it('次行以 @账号开头，手机号脱敏，无手机号时回退邮箱', () => {
    expect(buildUserSecondary('chenming', '13812345678', 'chen@example.com')).toBe(
      '@chenming · 138****5678',
    );
    expect(buildUserSecondary('wangfang', '', 'wangfang@newlifex.com')).toBe(
      '@wangfang · wangfang@newlifex.com',
    );
    expect(maskContact('138 1234 5678')).toBe('138****5678');
    expect(maskContact('not-a-phone')).toBe('not-a-phone');
  });

  it('显示名优先、昵称为空回退账号，头像首字按显示名生成', () => {
    const named = resolveUserIdentity({ Id: 7, Name: 'chenming', DisplayName: '陈明' });
    expect(named.name).toBe('陈明');
    expect(named.initial).toBe('陈');
    expect(named.secondary).toBe('@chenming');

    const fallback = resolveUserIdentity({ Id: 8, Name: 'lisi', DisplayName: '' });
    expect(fallback.name).toBe('lisi');
    expect(fallback.initial).toBe('l');
  });

  it('头像色档只由主键/账号决定，刷新后不跳色', () => {
    const row = { Id: 7, Name: 'chenming' };
    expect(userIdentityTone(row)).toBe(userIdentityTone({ ...row, DisplayName: '改名' }));
    expect(userIdentityTone({ Id: 7 })).toBe(userIdentityTone({ Id: 7 }));
  });

  it('渲染头像、昵称与 @账号/脱敏手机号', () => {
    render(
      <UserIdentityCell
        row={{
          Id: 7,
          Name: 'chenming',
          DisplayName: '陈明',
          Mobile: '13812345678',
          AvatarImage: '/Cube/Avatar?id=7',
        }}
      />,
    );

    expect(screen.getByText('陈明')).toBeInTheDocument();
    expect(screen.getByText('@chenming · 138****5678')).toBeInTheDocument();
    expect(document.querySelector('.cube-user-identity__avatar')).toBeInTheDocument();
  });

  it('前置列位于元数据列之前，整格链接进入用户详情', () => {
    const preset = getPagePreset('/Admin/User');
    expect(preset?.list?.remove).toEqual(
      expect.arrayContaining(['Id', 'AvatarImage', 'Name', 'DisplayName', 'Sex', 'Mail', 'Mobile', 'AreaName']),
    );

    const extension = getPageExtension('Admin/User');
    expect(extension?.leadingColumns).toBeTypeOf('function');
    const columns = extension!.leadingColumns!({
      type: 'Admin/User',
      query: {},
      selectedKeys: [],
      reload: () => undefined,
    });
    expect(columns[0].title).toBe('用户');

    const row = { Id: 42, Name: 'chenming', DisplayName: '陈明' };
    render(
      <MemoryRouter initialEntries={['/Admin/User?q=陈']}>
        {columns[0].render!(undefined, row, 0) as React.ReactNode}
      </MemoryRouter>,
    );
    const link = screen.getByRole('link', { name: /陈明/ });
    expect(link.getAttribute('href')).toContain('/Admin/User/Detail/42');
    expect(link.getAttribute('href')).toContain('from=');
  });
});
