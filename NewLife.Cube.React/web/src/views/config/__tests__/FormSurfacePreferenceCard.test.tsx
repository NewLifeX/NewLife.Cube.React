import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import FormSurfacePreferenceCard from '../FormSurfacePreferenceCard';

describe('FormSurfacePreferenceCard 表单打开方式偏好卡', () => {
  it('提供右侧抽屉推荐与居中弹窗两个单选项，并显示当前生效值', () => {
    render(<FormSurfacePreferenceCard effective="drawer" draft="drawer" onChange={vi.fn()} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /右侧抽屉/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).not.toBeChecked();
    expect(screen.getByText('推荐')).toBeInTheDocument();
    expect(screen.getByTestId('form-surface-status')).toHaveTextContent('当前生效：右侧抽屉');
    expect(screen.getByTestId('form-surface-status')).toHaveClass('cube-surface-state');
    expect(screen.getByTestId('form-surface-status')).not.toHaveClass('is-dirty');
  });

  it('选择只上报草稿；草稿与生效值不同时提示待保存并保留当前生效值', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FormSurfacePreferenceCard effective="drawer" draft="drawer" onChange={onChange} />,
    );
    fireEvent.click(screen.getByRole('radio', { name: /居中弹窗/ }));
    expect(onChange).toHaveBeenCalledWith('modal');
    rerender(<FormSurfacePreferenceCard effective="drawer" draft="modal" onChange={onChange} />);
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /右侧抽屉/ })).not.toBeChecked();
    expect(screen.getByTestId('form-surface-status')).toHaveTextContent('草稿已修改，保存后生效');
    expect(screen.getByTestId('form-surface-status')).toHaveClass('is-dirty');
    expect(screen.getByText('当前生效：右侧抽屉')).toBeInTheDocument();
  });

  it('键盘方向键切换单选项；禁用时不可选择', () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <FormSurfacePreferenceCard effective="drawer" draft="drawer" onChange={onChange} />,
    );
    fireEvent.keyDown(screen.getByRole('radio', { name: /右侧抽屉/ }), { key: 'ArrowRight' });
    expect(onChange).toHaveBeenCalledWith('modal');
    rerender(
      <FormSurfacePreferenceCard effective="drawer" draft="drawer" onChange={onChange} disabled />,
    );
    expect(screen.getByRole('radio', { name: /居中弹窗/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('radio', { name: /居中弹窗/ }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('明确说明仅本浏览器保存、尚未服务端同步，且不影响确认框、手机端全屏单栏', () => {
    render(<FormSurfacePreferenceCard effective="drawer" draft="drawer" onChange={vi.fn()} />);
    const note = screen.getByRole('note');
    expect(note).toHaveTextContent('仅保存到本浏览器');
    expect(note).toHaveTextContent('尚未接入服务端全员同步');
    expect(note).toHaveTextContent('删除二次确认仍使用确认框');
    expect(note).toHaveTextContent('手机端两种方式都会适配为单栏全屏');
  });
});
