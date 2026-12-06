/**
 * PageHeader 页面标题栏组件测试
 *
 * 覆盖列表页头约定：左侧菜单名与记录数，右侧 MenuTree 下发的 remark 描述与页面级操作。
 */
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import PageHeader from '../PageHeader';

describe('PageHeader 页面标题栏', () => {
  it('左侧渲染标题与描述，右侧渲染菜单描述和操作', () => {
    const { container } = render(
      <PageHeader
        title="用户管理"
        remark="管理系统用户与权限"
        description="共 3 条"
        extra={<button type="button">新增</button>}
      />,
    );

    expect(screen.getByRole('heading', { name: '用户管理' })).toBeInTheDocument();
    expect(screen.getByText('共 3 条')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新增' })).toBeInTheDocument();

    const remark = container.querySelector('.cube-page-head-side .cube-page-remark');
    expect(remark).toHaveTextContent('管理系统用户与权限');
    expect(remark).toHaveAttribute('title', '管理系统用户与权限');
  });

  it('无菜单描述和操作时不渲染右侧区', () => {
    const { container } = render(<PageHeader title="用户管理" />);
    expect(container.querySelector('.cube-page-head-side')).not.toBeInTheDocument();
    expect(container.querySelector('.cube-page-remark')).not.toBeInTheDocument();
  });

  it('remark 为纯空白时不渲染', () => {
    const { container } = render(<PageHeader title="用户管理" remark="   " />);
    expect(container.querySelector('.cube-page-head-side')).not.toBeInTheDocument();
  });
});
