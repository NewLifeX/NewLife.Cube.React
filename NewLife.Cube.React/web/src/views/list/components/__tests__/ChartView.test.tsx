/**
 * ChartView 地图系列渲染（SPA-30r）
 *
 * 覆盖：切到图表视图时注册离线中国地图并渲染；无数据时空态。
 */
import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import ChartView from '../ChartView';

const registerMap = vi.fn();
vi.mock('echarts', () => ({
  init: () => ({ setOption: vi.fn(), resize: vi.fn(), dispose: vi.fn() }),
  registerMap: (...args: unknown[]) => registerMap(...args),
}));

describe('ChartView 地图渲染', () => {
  it('series.type=map 时注册离线中国地图（不请求在线地图服务）', () => {
    registerMap.mockClear();
    render(<ChartView charts={[{ series: [{ type: 'map', data: [{ name: '广东', value: 3 }] }] }]} />);
    expect(registerMap).toHaveBeenCalled();
    expect(registerMap.mock.calls[0][0]).toBe('china');
  });

  it('普通柱状图不注册地图；无图表数据时展示空态', () => {
    registerMap.mockClear();
    const { container, rerender } = render(<ChartView charts={[{ series: [{ type: 'bar', data: [1] }] }]} />);
    expect(registerMap).not.toHaveBeenCalled();
    expect(container.querySelector('.cube-chart-panel')).not.toBeNull();

    rerender(<ChartView charts={[]} />);
    expect(container.textContent).toContain('暂无图表数据');
  });
});
