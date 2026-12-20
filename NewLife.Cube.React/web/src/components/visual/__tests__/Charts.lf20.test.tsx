/**
 * LF-20 图表本地化 / 失败与空态 / 统计卡失败隔离与重试
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from 'antd';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import i18n from '@/i18n';
import { registerRenderer } from '@/rendering/chartRenderers';
import ChartCard from '../ChartCard';
import CardRow from '../CardRow';
import ListChartButton from '../ListChartButton';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock('@/api', () => {
  const mockApi = { client: { get } };
  return { default: mockApi, api: mockApi };
});

// 图表画布依赖 canvas/ECharts，单元测试里只关心传给渲染器的 option 与弹窗状态
vi.mock('@/views/list/components/ChartView', async () => {
  const React = await import('react');
  return {
    ChartPanel: ({ option }: { option: unknown }) =>
      React.createElement('pre', { 'data-testid': 'chart-panel' }, JSON.stringify(option)),
  };
});

function TestRenderer({ option }: { option: Record<string, unknown> }) {
  return <pre data-testid="chart-option">{JSON.stringify(option)}</pre>;
}
registerRenderer('lf20-test', TestRenderer);

const EN: Record<string, string> = {
  'Test chart title': 'Test chart title EN',
  'New users': 'New users EN',
  'Users axis': 'Users axis EN',
  Month: 'Month EN',
  Active: 'Active EN',
};
i18n.addResourceBundle('en-US', 'app', EN, true, true);

beforeEach(() => {
  get.mockReset();
});

afterEach(async () => {
  await i18n.changeLanguage('zh-CN');
});

describe('LF-20 ChartCard 图表卡片', () => {
  it('翻译声明标题与 option 的 title/legend/axis/series，未命中的文本保留原文', async () => {
    await i18n.changeLanguage('en-US');
    get.mockResolvedValueOnce({
      data: {
        title: { text: 'New users' },
        legend: { data: ['New users', 'User custom legend'] },
        xAxis: { name: 'Month', data: ['Jan'] },
        yAxis: { name: 'Users axis' },
        series: [{ name: 'Active', type: 'line', data: [1, 2] }],
      },
    });
    render(
      <ChartCard
        api="/api/T"
        item={{ key: 't', title: 'Test chart title', renderer: 'lf20-test', group: 'Test group' } as never}
      />,
    );
    const node = await screen.findByTestId('chart-option');
    expect(screen.getByText('Test chart title EN')).toBeInTheDocument();
    const option = JSON.parse(node.textContent ?? '{}');
    expect(option.title.text).toBe('New users EN');
    expect(option.legend.data).toEqual(['New users EN', 'User custom legend']);
    expect(option.xAxis.name).toBe('Month EN');
    expect(option.yAxis.name).toBe('Users axis EN');
    expect(option.series[0].name).toBe('Active EN');
    expect(option.series[0].data).toEqual([1, 2]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('失败显示加载失败并可重试，空数据才显示暂无图表数据', async () => {
    get.mockRejectedValueOnce(new Error('offline'));
    const { unmount } = render(
      <ChartCard api="/api/T" item={{ key: 't', title: '趋势', renderer: 'lf20-test' } as never} />,
    );
    expect(await screen.findByText('图表加载失败')).toBeInTheDocument();
    expect(screen.queryByText('暂无图表数据')).toBeNull();
    expect(document.querySelector('.ant-skeleton')).toBeNull();

    get.mockResolvedValueOnce({ data: { series: [{ name: 'Active', data: [1] }] } });
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    expect(await screen.findByTestId('chart-option')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('图表加载失败')).toBeNull());
    unmount();

    get.mockResolvedValueOnce({ data: null });
    render(<ChartCard api="/api/T" item={{ key: 'e', title: '空图', renderer: 'lf20-test' } as never} />);
    expect(await screen.findByText('暂无图表数据')).toBeInTheDocument();
    expect(screen.queryByText('图表加载失败')).toBeNull();
  });
});

describe('LF-20 ListChartButton 弹窗图表', () => {
  it('全部图表请求失败提示加载失败，不弹空态且保留原表格', async () => {
    get.mockRejectedValue(new Error('offline'));
    render(
      <App>
        <div>
          <span>列表仍然可见</span>
          <ListChartButton
            api="/api/T"
            items={[{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }] as never}
          />
        </div>
      </App>,
    );
    fireEvent.click(screen.getByRole('button', { name: /图\s*表/ }));
    expect(await screen.findByText(/图表加载失败/)).toBeInTheDocument();
    expect(screen.getByText('列表仍然可见')).toBeInTheDocument();
    expect(screen.queryByText('暂无图表数据')).toBeNull();
    expect(screen.queryByText('No chart data')).toBeNull();
    expect(document.querySelector('.ant-modal')).toBeNull();
  });

  it('部分失败只展示成功图，标题与 option 文案已本地化', async () => {
    await i18n.changeLanguage('en-US');
    get.mockImplementation((url: string) => {
      if (String(url).includes('/chart/bad')) return Promise.reject(new Error('broken'));
      return Promise.resolve({
        data: {
          legend: { data: ['New users', 'Custom legend'] },
          yAxis: { name: 'Users axis' },
          series: [{ name: 'Active', data: [1, 2] }],
        },
      });
    });
    render(
      <App>
        <ListChartButton
          api="/api/T"
          items={
            [
              { key: 'g1', title: 'Test chart title' },
              { key: 'g2', title: 'Active' },
              { key: 'bad', title: 'Broken chart' },
            ] as never
          }
        />
      </App>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Chart/ }));
    expect(await screen.findByText('Test chart title EN')).toBeInTheDocument();
    expect(screen.getByText('Active EN')).toBeInTheDocument();
    expect(screen.queryByText('Broken chart')).toBeNull();
    const panels = screen.getAllByTestId('chart-panel');
    expect(panels).toHaveLength(2);
    const option = JSON.parse(panels[0].textContent ?? '{}');
    expect(option.legend.data).toEqual(['New users EN', 'Custom legend']);
    expect(option.yAxis.name).toBe('Users axis EN');
    expect(option.series[0].name).toBe('Active EN');
  });
});

describe('LF-20 CardRow 统计卡', () => {
  it('单组失败不拖累成功组，失败组可点重试恢复且不影响其它组', async () => {
    let bShouldFail = true;
    get.mockImplementation((url: string) => {
      if (String(url).includes('/stats/a')) {
        return Promise.resolve({ data: { a: { value: 12, change: '+2%', changeType: 'up' } } });
      }
      if (String(url).includes('/stats/b')) {
        return bShouldFail
          ? Promise.reject(new Error('bad'))
          : Promise.resolve({ data: { b: { value: 34 } } });
      }
      return Promise.reject(new Error(`unexpected ${url}`));
    });
    render(
      <CardRow
        api="/api/T"
        items={[{ key: 'a', title: '成功组' }, { key: 'b', title: '失败组' }] as never}
      />,
    );
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByText('+2%')).toBeInTheDocument();
    const retry = await screen.findByRole('button', { name: /重试 失败组/ });
    expect(document.querySelector('.ant-skeleton-input')).toBeNull();

    bShouldFail = false;
    fireEvent.click(retry);
    expect(await screen.findByText('34')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: /重试 失败组/ })).toBeNull());
    const urls = get.mock.calls.map(([url]) => String(url));
    expect(urls.filter((u) => u.includes('/stats/a'))).toHaveLength(1);
    expect(urls.filter((u) => u.includes('/stats/b'))).toHaveLength(2);
  });

  it('加载完成但缺少键时显示 0 而非永久骨架，静态值不发起请求', async () => {
    get.mockResolvedValue({ data: { other: { value: 1 } } });
    const { container } = render(
      <CardRow
        api="/api/T"
        items={[{ key: 'missing', title: '缺键' }, { key: 'fixed', title: '静态', value: '99' }] as never}
      />,
    );
    expect(await screen.findByText('0')).toBeInTheDocument();
    expect(screen.getByText('99')).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('.ant-skeleton-input')).toBeNull());
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('无分组或无前缀时静态卡直接显示 0，不会一直转骨架', async () => {
    const { container } = render(
      <CardRow api="" items={[{ key: 'x', title: '无前缀卡' }] as never} />,
    );
    expect(await screen.findByText('0')).toBeInTheDocument();
    expect(container.querySelector('.ant-skeleton-input')).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });

  it('可点卡片带 aria-label，键盘 Enter 打开绑定图表', async () => {
    get.mockImplementation((url: string) => {
      if (String(url).includes('/chart/trend')) {
        return Promise.resolve({ data: { series: [{ name: 'Active', data: [1] }] } });
      }
      return Promise.resolve({ data: { c1: { value: 7 } } });
    });
    render(
      <CardRow
        api="/api/T"
        items={[{ key: 'c1', title: '趋势卡', chart: 'trend' }] as never}
        charts={[{ key: 'trend', title: '趋势' }] as never}
      />,
    );
    expect(await screen.findByText('7')).toBeInTheDocument();
    const card = screen.getByRole('button', { name: /趋势卡.*查看图表/ });
    card.focus();
    fireEvent.keyDown(card, { key: 'Enter' });
    const panel = await screen.findByTestId('chart-panel');
    const option = JSON.parse(panel.textContent ?? '{}');
    expect(option.series[0].name).toBe('Active EN');
    expect(option.series[0].data).toEqual([1]);
    expect(get.mock.calls.some(([url]) => String(url).includes('/chart/trend'))).toBe(true);
  });

  it('绑定图表全部失败时弹窗显示加载失败并可重试，而非暂无数据', async () => {
    let fail = true;
    get.mockImplementation((url: string) => {
      if (String(url).includes('/chart/trend')) {
        return fail
          ? Promise.reject(new Error('bad'))
          : Promise.resolve({ data: { series: [] } });
      }
      return Promise.resolve({ data: { c1: { value: 5 } } });
    });
    render(
      <CardRow
        api="/api/T"
        items={[{ key: 'c1', title: '趋势卡', chart: 'trend' }] as never}
        charts={[{ key: 'trend', title: '趋势' }] as never}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /趋势卡.*查看图表/ }));
    expect(await screen.findByText('图表加载失败')).toBeInTheDocument();
    expect(screen.queryByText('暂无图表数据')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    expect(await screen.findByTestId('chart-panel')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('图表加载失败')).toBeNull());
  });
});
