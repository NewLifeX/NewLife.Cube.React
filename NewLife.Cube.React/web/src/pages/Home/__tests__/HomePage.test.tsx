/**
 * 工作台页面集成单测（jsdom）
 *
 * 覆盖：首次加载骨架、首次失败 Error + 重试成功且不出现伪造 KPI、空数组显示空态且不轮询、
 * 有旧数据刷新失败保留旧数据并显示警告、快捷入口真实链接/归一化/站外安全属性/Ctrl+点击、
 * Monitor 卡最新百分比与绝对内存读数、手动采样。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App as AntApp } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import type { WorkbenchData } from '@newlifex/cube';
import { api } from '@/api';

const chartStub = vi.hoisted(() => ({
  setOption: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
}));
vi.mock('echarts', () => ({ init: vi.fn(() => chartStub) }));

import HomePage from '../index';

/** 构造工作台聚合数据 */
function dashboard(overrides: Partial<WorkbenchData> = {}): WorkbenchData {
  return {
    user: { name: 'stone', displayName: 'Stone', roles: ['管理员'] },
    kpis: [],
    widgets: [],
    ...overrides,
  };
}

/** 便于阅读的后端响应 */
function ok(data: unknown) {
  return Promise.resolve({ code: 0, data });
}

let dashboardResponder: () => Promise<unknown>;
let monitorResponder: () => Promise<unknown>;
let layoutData: Record<string, unknown>;

function renderHome() {
  return render(
    <AntApp>
      <MemoryRouter initialEntries={['/']}>
        <HomePage />
      </MemoryRouter>
    </AntApp>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  dashboardResponder = () => ok(dashboard());
  monitorResponder = () => ok(null);
  layoutData = {};
  vi.spyOn(api.page, 'getAction').mockImplementation(((_type: string, action: string) => {
    if (action === 'Dashboard') return dashboardResponder();
    if (action === 'MonitorData') return monitorResponder();
    if (action === 'GetWidgetLayout') return ok(layoutData);
    return ok(null);
  }) as never);
  vi.spyOn(api.page, 'postAction').mockResolvedValue({ code: 0 } as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('HomePage 工作台加载状态', () => {
  it('首次加载显示骨架，不显示空态或伪造 KPI；成功后渲染真实 KPI', async () => {
    let resolveDashboard!: (value: unknown) => void;
    dashboardResponder = () => new Promise((resolve) => (resolveDashboard = resolve));
    renderHome();

    expect(screen.getByRole('status', { name: '正在加载工作台数据…' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByText('暂无卡片')).not.toBeInTheDocument();
    expect(screen.queryByText('在线状态')).not.toBeInTheDocument();
    expect(screen.queryByText('我的角色')).not.toBeInTheDocument();

    resolveDashboard({ code: 0, data: dashboard({ kpis: [{ name: 'UserCount', label: '用户总数', value: 12 }] }) });
    expect(await screen.findByText('用户总数')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: '正在加载工作台数据…' })).not.toBeInTheDocument();
  });

  it('首次失败显示错误与重试，不伪造在线状态/我的角色 KPI；重试成功后恢复真实数据', async () => {
    let fail = true;
    dashboardResponder = () =>
      fail
        ? Promise.reject(new Error('后端不可用'))
        : ok(dashboard({ kpis: [{ name: 'UserCount', label: '用户总数', value: 12 }] }));
    renderHome();

    expect(await screen.findByText('工作台加载失败')).toBeInTheDocument();
    expect(screen.getByText('后端不可用')).toBeInTheDocument();
    expect(screen.queryByText('在线状态')).not.toBeInTheDocument();
    expect(screen.queryByText('我的角色')).not.toBeInTheDocument();
    expect(screen.queryByText('暂无卡片')).not.toBeInTheDocument();
    // 即使没有隐藏卡/草稿，恢复默认布局入口也始终在工具栏中
    expect(screen.getByRole('button', { name: /恢复默认布局/ })).toBeEnabled();

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: /重\s*试/ }));
    expect(await screen.findByText('用户总数')).toBeInTheDocument();
    expect(screen.queryByText('工作台加载失败')).not.toBeInTheDocument();
    expect(screen.queryByText('在线状态')).not.toBeInTheDocument();
  });

  it('后端返回空数组时显示空态，不伪造 KPI，且不存在 Monitor 卡不请求 MonitorData', async () => {
    dashboardResponder = () =>
      ok(dashboard({ kpis: [], hiddenKpis: [], widgets: [], hiddenWidgets: [] }));
    renderHome();

    expect(await screen.findByText('暂无卡片')).toBeInTheDocument();
    expect(screen.queryByText('在线状态')).not.toBeInTheDocument();
    expect(screen.queryByText('我的角色')).not.toBeInTheDocument();
    const monitorCalls = (api.page.getAction as unknown as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call) => call[1] === 'MonitorData',
    );
    expect(monitorCalls).toHaveLength(0);
  });

  it('有旧数据时刷新失败：显示警告并保留旧 KPI 数据', async () => {
    dashboardResponder = () => ok(dashboard({ kpis: [{ name: 'UserCount', label: '用户总数', value: 12 }] }));
    renderHome();
    expect(await screen.findByText('用户总数')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();

    dashboardResponder = () => Promise.reject(new Error('刷新超时'));
    fireEvent.click(screen.getByRole('button', { name: '刷新工作台数据' }));

    expect(await screen.findByText('刷新失败，已保留上次加载的工作台数据。')).toBeInTheDocument();
    expect(screen.getByText('刷新超时')).toBeInTheDocument();
    // 旧数据仍然保留在页面上
    expect(screen.getByText('用户总数')).toBeInTheDocument();
    expect(screen.getByText('12')).toBeInTheDocument();
    expect(screen.queryByText('工作台加载失败')).not.toBeInTheDocument();
  });
});

describe('HomePage 快捷入口与监控卡', () => {
  it('快捷入口渲染真实链接：历史前缀归一、站外新窗口安全属性、非法地址禁用、Ctrl+点击保留浏览器默认', async () => {
    dashboardResponder = () =>
      ok(
        dashboard({
          widgets: [
            {
              name: 'QuickLink',
              title: '快捷入口',
              icon: 'fa-th-large',
              cols: 6,
              widgetType: 'Content',
              data: {
                links: [
                  { name: '日志', url: '~/Admin/Log?x=1' },
                  { name: '外部文档', url: 'https://example.com/docs' },
                  { name: '坏链接', url: 'javascript:alert(1)' },
                ],
              },
            },
          ],
        }),
      );
    renderHome();

    const logLink = await screen.findByRole('link', { name: /日志/ });
    expect(logLink).toHaveAttribute('href', '/Admin/Log?x=1');
    expect(logLink).not.toHaveAttribute('target');

    const external = screen.getByRole('link', { name: /外部文档/ });
    expect(external).toHaveAttribute('href', 'https://example.com/docs');
    expect(external).toHaveAttribute('target', '_blank');
    expect(external.getAttribute('rel')).toContain('noopener');
    expect(external.getAttribute('rel')).toContain('noreferrer');

    expect(screen.queryByRole('link', { name: /坏链接/ })).not.toBeInTheDocument();
    const invalid = screen.getByText('坏链接').closest('.cube-home-quick-link');
    expect(invalid).toHaveAttribute('aria-disabled', 'true');

    // Ctrl+点击不拦截（浏览器按归一化 href 新标签打开）；普通左键由 SPA 路由接管
    expect(fireEvent.click(logLink, { ctrlKey: true })).toBe(true);
    expect(fireEvent.click(logLink)).toBe(false);
  });

  it('Monitor 卡展示最新 CPU/内存百分比与绝对内存读数，手动采样独立拉取新快照并更新', async () => {
    let sample = 0;
    dashboardResponder = () =>
      ok(
        dashboard({
          widgets: [
            { name: 'Monitor', title: '性能监控', icon: 'fa-line-chart', cols: 12, category: '系统', widgetType: 'Chart', data: null },
          ],
        }),
      );
    monitorResponder = () => {
      sample += 1;
      return sample === 1
        ? ok({ xs: ['10:00:01'], series: [[37.5], [62]], memUsed: 4096, memTotal: 16384 })
        : ok({ xs: ['10:00:02'], series: [[80], [75]], memUsed: 8192, memTotal: 16384 });
    };
    renderHome();

    expect(await screen.findByText('37.5%')).toBeInTheDocument();
    expect(screen.getByText('62%')).toBeInTheDocument();
    expect(screen.getByText(/4\.0 \/ 16\.0 GB/)).toBeInTheDocument();
    expect(chartStub.setOption).toHaveBeenCalled();
    const monitorCalls = () =>
      (api.page.getAction as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((call) => call[1] === 'MonitorData')
        .length;
    expect(monitorCalls()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: /立即采样/ }));
    expect(await screen.findByText('80%')).toBeInTheDocument();
    expect(screen.getByText('75%')).toBeInTheDocument();
    expect(screen.getByText(/8\.0 \/ 16\.0 GB/)).toBeInTheDocument();
    await waitFor(() => expect(monitorCalls()).toBe(2));
    // 旧读数被新快照替换，曲线使用 setOption 更新而非重建整页
    expect(screen.queryByText('37.5%')).not.toBeInTheDocument();
  });
});
