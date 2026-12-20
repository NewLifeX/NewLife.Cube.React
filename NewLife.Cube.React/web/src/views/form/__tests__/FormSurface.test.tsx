import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import FormSurface from '../FormSurface';

const formSurfaceCss = readFileSync(resolve(process.cwd(), 'src/views/form/FormSurface.css'), 'utf8');

describe('FormSurface 可复用表单弹层壳', () => {
  it('缺省使用右侧抽屉，渲染标题、说明、内容与固定底栏，不出现 Modal', () => {
    render(
      <FormSurface open title="编辑用户" subtitle="请修改后保存" footer={<button type="button">保存</button>}>
        <div>表单内容</div>
      </FormSurface>,
    );
    expect(document.querySelector('.cube-form-surface--drawer')).not.toBeNull();
    expect(document.querySelector('.ant-drawer')).not.toBeNull();
    expect(document.querySelector('.ant-drawer-right')).not.toBeNull();
    expect(document.querySelector('.ant-modal')).toBeNull();
    expect(screen.getByText('编辑用户')).toBeInTheDocument();
    expect(screen.getByText('请修改后保存')).toBeInTheDocument();
    expect(screen.getByText('表单内容')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument();
  });

  it('modal 模式居中显示并按 width 设置桌面宽度，不渲染 Drawer', () => {
    render(
      <FormSurface open mode="modal" width={860} title="编辑用户" subtitle="弹窗说明" footer={<span>底栏</span>}>
        <div>弹窗内容</div>
      </FormSurface>,
    );
    expect(document.querySelector('.cube-form-surface--modal')).not.toBeNull();
    expect(document.querySelector('.ant-modal')).not.toBeNull();
    expect(document.querySelector('.ant-modal-centered')).not.toBeNull();
    expect(document.querySelector('.ant-drawer')).toBeNull();
    expect((document.querySelector('.ant-modal') as HTMLElement).style.width).toBe('860px');
    expect(screen.getByText('弹窗说明')).toBeInTheDocument();
    expect(screen.getByText('底栏')).toBeInTheDocument();
  });

  it('支持自定义抽屉宽度，关闭按钮通过 onCancel 交给调用方决定是否关闭', () => {
    const onCancel = vi.fn();
    render(
      <FormSurface open mode="drawer" width={680} title="抽屉标题" onCancel={onCancel}>
        <div>抽屉内容</div>
      </FormSurface>,
    );
    expect((document.querySelector('.ant-drawer-content-wrapper') as HTMLElement).style.width).toBe('680px');
    fireEvent.click(document.querySelector('.ant-drawer-close')!);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(screen.getByText('抽屉内容')).toBeInTheDocument();
  });

  it('非法 mode 运行时回退 drawer，仅 subtitle 也能生成页头', () => {
    render(
      <FormSurface open mode={'popup' as never} subtitle="只有说明">
        <div>内容</div>
      </FormSurface>,
    );
    expect(document.querySelector('.cube-form-surface--drawer')).not.toBeNull();
    expect(document.querySelector('.ant-modal')).toBeNull();
    expect(screen.getByText('只有说明')).toBeInTheDocument();
  });

  it('≤760px 媒体查询让抽屉与弹窗均占满视口并保持内容区滚动', () => {
    expect(formSurfaceCss).toContain('@media (max-width: 760px)');
    expect(formSurfaceCss).toContain('width: 100vw !important');
    expect(formSurfaceCss).toContain('height: 100dvh');
    expect(formSurfaceCss).toContain('.cube-form-surface--drawer .ant-drawer-content-wrapper');
    expect(formSurfaceCss).toContain('.cube-form-surface--modal .ant-modal');
    expect(formSurfaceCss).toContain('overflow-y: auto');
  });
});
