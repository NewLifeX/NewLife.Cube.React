/**
 * 动态实体 catch-all：未知路径显示 404，已知接口型控制器保留说明页，实体/菜单命中正常渲染。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import DefaultEntityPage from '../index';

const h = vi.hoisted(() => ({
  menus: {} as Record<string, unknown>,
  findMenu: vi.fn(),
  getPage: vi.fn(),
}));

vi.mock('@/stores/menu', () => ({
  useMenuStore: (selector: (state: { flatMenus: unknown[]; findMenu: typeof h.findMenu }) => unknown) =>
    selector({ flatMenus: [], findMenu: h.findMenu }),
}));
vi.mock('@/api', () => ({ api: { page: { getPage: h.getPage } } }));
vi.mock('@/views/list', () => ({ default: () => <div>entity-list-marker</div> }));
vi.mock('@/views/form/FormPage', () => ({ default: () => <div>form-page-marker</div> }));
vi.mock('@/views/common/ExplainPage', () => ({ default: () => <div>explain-page-marker</div> }));
vi.mock('@/pages/NotFound', () => ({ default: () => <div>not-found-marker</div> }));
vi.mock('@/views/config/ConfigNav', () => ({
  default: () => null,
  findConfigCenter: () => undefined,
}));
vi.mock('@/views/tenant/TenantMemberPage', () => ({ default: () => <div>tenant-members-marker</div> }));

function renderAt(url: string) {
  return render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="*" element={<DefaultEntityPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('DefaultEntityPage 未知路由与降级', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.menus = {};
    h.findMenu.mockImplementation((path: string) => h.menus[path]);
    h.getPage.mockReset();
  });

  it('菜单未命中且后端探测失败时显示真实 404 页', async () => {
    h.getPage.mockRejectedValue(new Error('Not Found'));
    renderAt('/NoSuchEntity/XYZ');

    expect(await screen.findByText('not-found-marker')).toBeInTheDocument();
    expect(h.getPage).toHaveBeenCalledWith('/NoSuchEntity/XYZ');
    expect(screen.queryByText('explain-page-marker')).not.toBeInTheDocument();
  });

  it('菜单未命中且探测返回空 data 时显示 404 而不是说明页', async () => {
    h.getPage.mockResolvedValue({ code: 0, data: null });
    renderAt('/Unknown/Path');
    expect(await screen.findByText('not-found-marker')).toBeInTheDocument();
  });

  it('已知接口型 /Admin/Index 保留降级说明页', async () => {
    h.getPage.mockResolvedValue({ code: 0, data: null });
    renderAt('/Admin/Index');
    expect(await screen.findByText('explain-page-marker')).toBeInTheDocument();
    expect(screen.queryByText('not-found-marker')).not.toBeInTheDocument();
  });

  it('对象元数据（非实体 list）仍展示说明页，不误判 404', async () => {
    h.getPage.mockResolvedValue({ code: 0, data: { setting: {}, editForm: [] } });
    renderAt('/Admin/ObjectOnly');
    expect(await screen.findByText('explain-page-marker')).toBeInTheDocument();
  });

  it('菜单命中直接渲染列表且不发起 meta 探测', async () => {
    h.menus['/Admin/User'] = { path: '/Admin/User', title: '用户管理' };
    renderAt('/Admin/User');
    expect(await screen.findByText('entity-list-marker')).toBeInTheDocument();
    expect(h.getPage).not.toHaveBeenCalled();
  });

  it('隐藏菜单实体通过 meta 探测（含 list）正常渲染列表', async () => {
    h.getPage.mockResolvedValue({ code: 0, data: { list: [] } });
    renderAt('/Admin/HiddenEntity');
    expect(await screen.findByText('entity-list-marker')).toBeInTheDocument();
    await waitFor(() => expect(h.getPage).toHaveBeenCalledWith('/Admin/HiddenEntity'));
  });
});
