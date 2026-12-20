/**
 * 路由系统（对齐 Vue 皮肤 routes/index.ts + DefaultEntity 模式）
 *
 * - 静态路由表 + catch-all `*` → DefaultEntity（按菜单匹配动态实体页）
 * - 每个路由通过 handle 声明元数据：auth（是否需登录）、layout（是否用主布局）、title
 */
import { createBrowserRouter, Navigate, useLocation } from 'react-router-dom';
import RootLayout from '@/layouts/RootLayout';
import { t } from '@/i18n';
import LoginPage from '@/pages/Login';
import RegisterPage from '@/pages/Register';
import ActivatePage from '@/pages/Activate';
import ForgotPasswordPage from '@/pages/ForgotPassword';
import ProfileSecurityPage from '@/pages/ProfileSecurity';
import ProfileTenantsPage from '@/pages/ProfileTenants';
import TenantMemberPage from '@/views/tenant/TenantMemberPage';
import RolePage from '@/views/role/RolePage';
import ProfilePage from '@/pages/Profile';
import UserDetailPage from '@/views/user/UserDetailPage';
import NotifyCenterPage from '@/views/notify/NotifyCenterPage';
import HomePage from '@/pages/Home';
import DashboardPage from '@/pages/Dashboard';
import UnauthorizedPage from '@/pages/Unauthorized';
import ServerErrorPage from '@/pages/ServerError';
import LoadingPage from '@/pages/Loading';
import DefaultEntityPage from '@/pages/DefaultEntity';
import { parseUserId } from '@/utils/userNav';

/** 路由元数据 */
export interface RouteMeta {
  /** 标题 */
  title?: string;
  /** 标题词条键（语言切换后重新翻译，避免模块加载时固化文案） */
  titleKey?: string;
  /** 是否需登录（默认 true） */
  auth?: boolean;
  /** 是否使用主布局（默认 true；登录/激活等公开页 false） */
  layout?: boolean;
  /** 是否加入多标签（默认 true） */
  tab?: boolean;
  /** 是否固定标签（首页等）：不可关闭，且作为“关闭全部”后的归宿 */
  fixed?: boolean;
  /** 动态实体页（catch-all），标签标题需从菜单解析 */
  dynamic?: boolean;
}

/**
 * 兼容旧式用户详情链接 `/Admin/User/Detail?Id={id}`。
 *
 * 皮肤现有详情路由是 `/Admin/User/Detail/:id`；带 query 的地址归一化到现有路由，
 * 同时保留 `tab`、`from` 等查询参数，避免多标签/深链丢失目标。非法或缺失 id 时
 * 交给详情页自己的「未找到」状态。
 */
function UserDetailCompatRedirect() {
  const location = useLocation();
  const search = new URLSearchParams(location.search);
  const id = parseUserId(search.get('Id') ?? search.get('id'));
  if (!id) return <UserDetailPage />;

  search.delete('Id');
  search.delete('id');
  const query = search.toString();
  return (
    <Navigate
      replace
      to={{ pathname: `/Admin/User/Detail/${id}`, search: query ? `?${query}` : '' }}
    />
  );
}

export const router = createBrowserRouter([
  {
    path: '/',
    element: <RootLayout />,
    children: [
      {
        index: true,
        element: <HomePage />,
        handle: { title: t('首页'), titleKey: '首页', auth: true, tab: true, fixed: true } as RouteMeta,
      },
      // 用户中心看板：/meta 声明驱动的卡片与多渲染器图表（默认 ECharts + Chart.js）
      {
        path: 'Admin/Dashboard',
        element: <DashboardPage />,
        handle: { title: t('看板'), titleKey: '看板', auth: true, tab: true } as RouteMeta,
      },
      {
        path: 'login',
        element: <LoginPage />,
        handle: { title: t('登录'), titleKey: '登录', auth: false, layout: false, tab: false } as RouteMeta,
      },
      {
        path: 'register',
        element: <RegisterPage />,
        handle: { title: t('注册'), titleKey: '注册', auth: false, layout: false, tab: false } as RouteMeta,
      },
      {
        path: 'activate',
        element: <ActivatePage />,
        handle: { title: t('账号激活'), titleKey: '账号激活', auth: false, layout: false, tab: false } as RouteMeta,
      },
      {
        path: 'forgot-password',
        element: <ForgotPasswordPage />,
        handle: { title: t('忘记密码'), titleKey: '忘记密码', auth: false, layout: false, tab: false } as RouteMeta,
      },
      {
        path: 'profile',
        element: <ProfilePage />,
        handle: { title: t('个人中心'), titleKey: '个人中心', auth: true, tab: true } as RouteMeta,
      },
      {
        path: 'profile/tenants',
        element: <ProfileTenantsPage />,
        handle: { title: t('我的租户'), titleKey: '我的租户', auth: true, tab: true } as RouteMeta,
      },
      {
        path: 'profile/security',
        element: <ProfileSecurityPage />,
        handle: { title: t('安全中心'), titleKey: '安全中心', auth: true, tab: true } as RouteMeta,
      },
      {
        // 通知中心（F-02）：静态路由，避免被 catch-all 当作实体页探测
        path: 'notify',
        element: <NotifyCenterPage />,
        handle: { title: t('通知中心'), titleKey: '通知中心', auth: true, tab: true } as RouteMeta,
      },
      {
        path: 'unauthorized',
        element: <UnauthorizedPage />,
        handle: { title: t('未授权'), titleKey: '未授权', auth: false, layout: false, tab: false } as RouteMeta,
      },
      {
        path: 'loading',
        element: <LoadingPage />,
        handle: { title: t('加载中'), titleKey: '加载中', auth: false, layout: false, tab: false } as RouteMeta,
      },
      {
        path: 'error',
        element: <ServerErrorPage />,
        handle: { title: t('服务器错误'), titleKey: '服务器错误', auth: false, layout: false, tab: false } as RouteMeta,
      },
      {
        // 旧式 query 深链（?Id=7）兼容；统一归一化到现有 /Detail/:id 路由
        path: 'Admin/User/Detail',
        element: <UserDetailCompatRedirect />,
        handle: { title: t('用户详情'), titleKey: '用户详情', auth: true, tab: true } as RouteMeta,
      },
      {
        // 用户详情是静态路由（M3 自定义页），比 catch-all 更具体；编辑仍走 /Admin/User/Edit?id=
        path: 'Admin/User/Detail/:id',
        element: <UserDetailPage />,
        handle: { title: t('用户详情'), titleKey: '用户详情', auth: true, tab: true } as RouteMeta,
      },
      {
        // 租户成员管理是自定义页（友好界面），入口为 /Admin/TenantUser?tenantId=xxx（见 views/tenant/register.ts）。
        // 不注册静态路由会被 catch-all 当成实体列表页去拉 /meta，进入后一片空白。
        path: 'Admin/TenantUser',
        element: <TenantMemberPage />,
        handle: { title: t('租户成员'), titleKey: '租户成员', auth: true, tab: true } as RouteMeta,
      },
      {
        // 角色权限工作区：独立左右分栏页（左角色列表/CRUD，右权限矩阵）；比 catch-all 更具体。
        // 角色编辑弹窗仍复用 FormDialog，其他实体的列表页保持走 DefaultEntity。
        path: 'Admin/Role',
        element: <RolePage />,
        handle: { title: t('角色权限'), titleKey: '角色权限', auth: true, tab: true } as RouteMeta,
      },
      {
        path: '*',
        element: <DefaultEntityPage />,
        handle: { title: t('默认页面'), titleKey: '默认页面', auth: true, tab: true, dynamic: true } as RouteMeta,
      },
    ],
  },
]);

export default router;
