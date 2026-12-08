/**
 * CronEditor 组件交互（SPA-34r）
 *
 * 覆盖：六段输入与模板套用、人话预览、段数不足提示、星期缩写输入即归一。
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CronEditor from '../CronEditor';

describe('CronEditor 六段编辑器', () => {
  it('渲染六段输入与常用模板', () => {
    render(<CronEditor value="0 0 9 * * *" />);
    for (const label of ['秒', '分', '时', '日', '月', '周']) {
      expect(screen.getByLabelText(label)).toBeInTheDocument();
    }
    expect(screen.getByText('工作日 9 点')).toBeInTheDocument();
  });

  it('点击模板一键套用并回写表达式', () => {
    const onChange = vi.fn();
    render(<CronEditor value="" onChange={onChange} />);
    fireEvent.click(screen.getByText('工作日 9 点'));
    expect(onChange).toHaveBeenCalledWith('0 0 9 ? * 1-5');
  });

  it('六段表达式给出人话预览', () => {
    render(<CronEditor value="0 0 9 ? * 1-5" />);
    const summary = screen.getByTestId('cron-summary');
    expect(summary).toBeInTheDocument();
    expect(summary.textContent).toContain('MON');
    expect(summary.textContent).toContain('FRI');
  });

  it('段数不足时提示而不是静默通过', () => {
    render(<CronEditor value="0 0 9" />);
    expect(screen.getByTestId('cron-warning')).toBeInTheDocument();
    expect(screen.queryByTestId('cron-summary')).not.toBeInTheDocument();
  });

  it('越界段标红并给出范围提示（秒=99）', () => {
    render(<CronEditor value="99 0 9 * * *" />);
    expect(screen.getByLabelText('秒')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('cron-warning')).toHaveTextContent('99');
    expect(screen.queryByTestId('cron-summary')).not.toBeInTheDocument();
  });

  it('月份越界（13）同样被拦下，合法段不标红', () => {
    render(<CronEditor value="0 0 9 1 13 *" />);
    expect(screen.getByLabelText('月')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('秒')).not.toHaveAttribute('aria-invalid');
  });

  it('星期输入 MON 即归一为数字，提交不出现英文缩写', () => {
    const onChange = vi.fn();
    render(<CronEditor value="0 0 9 ? * *" onChange={onChange} />);
    fireEvent.change(screen.getByLabelText('周'), { target: { value: 'MON' } });
    expect(onChange).toHaveBeenCalledWith('0 0 9 ? * 1');
  });
});
