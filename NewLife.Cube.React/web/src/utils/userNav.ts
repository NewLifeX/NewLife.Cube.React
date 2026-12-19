/**
 * 用户导航（UserNav）的纯逻辑层。
 *
 * 对齐新 Vue 皮肤 `utils/userNav.ts` 的两类上下文：
 * - account：本人资料概览 / 账号安全 / 我的租户（仅多租户开启时显示第三项）；
 * - user：系统管理员查看指定用户（资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录）。
 *
 * 该文件不依赖 React、路由或网络，便于单元测试覆盖权限、目标编号、激活态与链接生成。
 */

/** 用户导航图标语义名，由视图层映射到具体图标组件。 */
export type UserNavIcon = 'user' | 'lock' | 'building' | 'link' | 'key' | 'clock' | 'document' | 'bell';

/** 单个用户导航入口。 */
export interface UserNavItem {
  /** 稳定键 */
  key: string;
  /** 中文源文词条键（t(labelKey)） */
  labelKey: string;
  /** 图标语义名 */
  icon: UserNavIcon;
  /** 路由路径（不含查询参数） */
  path: string;
  /** 需要随链接携带的查询参数 */
  query: Record<string, string>;
  /** 是否为当前激活项 */
  active: boolean;
}

/** 用户导航上下文：本人账户或系统管理员查看指定用户。 */
export interface UserNavModel {
  /** account=本人账户；user=指定用户上下文 */
  kind: 'account' | 'user';
  /** 指定用户编号；本人账户上下文为 0 */
  targetId: number;
  /** 导航项 */
  items: UserNavItem[];
}

/** 构建用户导航所需的最小输入。 */
export interface UserNavInput {
  /** 当前前端路由 pathname */
  path: string;
  /** 当前路由查询参数（字符串或数组） */
  query?: Record<string, unknown>;
  /** 路由参数（例如 /Admin/User/Detail/:id 的 id；缺省时从 path 解析） */
  params?: Record<string, unknown>;
  /** 是否系统管理员（严格 true） */
  isSystemAdmin?: boolean;
  /** 是否开启多租户（严格 true） */
  enableTenant?: boolean;
}

type AccountKey = 'profile' | 'security' | 'tenants';

const ACCOUNT_ROUTES: Record<AccountKey, { path: string; labelKey: string; icon: UserNavIcon }> = {
  profile: { path: '/profile', labelKey: '资料概览', icon: 'user' },
  security: { path: '/profile/security', labelKey: '账号安全', icon: 'lock' },
  tenants: { path: '/profile/tenants', labelKey: '我的租户', icon: 'building' },
};

interface UserRouteDefinition {
  /** 稳定键 */
  key: string;
  /** 中文源文词条键 */
  labelKey: string;
  /** 图标语义名 */
  icon: UserNavIcon;
  /** 路由路径（资料详情会按目标用户拼接） */
  path: string;
  /** 除目标编号外的固定查询参数 */
  fixedQuery?: Record<string, string>;
}

/** 管理员查看指定用户的路径定义；顺序与平台用户导航保持一致。 */
const USER_ROUTES: UserRouteDefinition[] = [
  { key: 'basic', labelKey: '资料详情', icon: 'user', path: '/Admin/User/Detail' },
  { key: 'binds', labelKey: '关联账号', icon: 'link', path: '/Admin/UserConnect' },
  { key: 'tokens', labelKey: '令牌', icon: 'key', path: '/Admin/UserToken' },
  { key: 'oauth', labelKey: 'OAuth 日志', icon: 'clock', path: '/Admin/OAuthLog' },
  { key: 'logs', labelKey: '操作日志', icon: 'document', path: '/Admin/Log' },
  {
    key: 'notices',
    labelKey: '通知记录',
    icon: 'bell',
    path: '/Admin/NotificationRecord',
    fixedQuery: { channel: 'InApp' },
  },
];

/** 归一化路径键：去首尾斜杠、逐段小写并去掉连字符/下划线。 */
function pathKey(path: string): string {
  return String(path ?? '')
    .split(/[?#]/)[0]
    .split('/')
    .filter(Boolean)
    .map((segment) => segment.toLowerCase().replace(/[-_]/g, ''))
    .join('/');
}

/** 将 query/params 中的标量取出，数组只取第一个值。 */
function scalar(value: unknown): unknown {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * 解析正整数用户编号。
 *
 * 只接受十进制正整数字符串或安全范围内的正整数，拒绝 0、负数、小数、科学计数法、
 * 十六进制与夹带其他字符的值，避免把异常查询串带入链接或摘要请求。
 *
 * @param value 路由参数或查询参数中的原始值
 * @returns 合法正整数，非法或无值返回 0
 */
export function parseUserId(value: unknown): number {
  const raw = scalar(value);
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : 0;
  }
  if (typeof raw !== 'string') return 0;
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return 0;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
}

/** 从路径段解析 `/Admin/User/Detail/:id` 或 `/Admin/User/Edit/:id` 的路由 id。 */
function resolvePathId(path: string): string {
  const raw = String(path ?? '')
    .split(/[?#]/)[0]
    .split('/')
    .filter(Boolean);
  const key = raw.map((segment) => segment.toLowerCase().replace(/[-_]/g, ''));
  if (key[0] === 'admin' && key[1] === 'user' && (key[2] === 'detail' || key[2] === 'edit') && raw.length >= 4) {
    return raw[3];
  }
  return '';
}

/**
 * 识别本人账户路径。
 *
 * @param path 当前路由 pathname
 * @returns 账户子页键；非账户页返回 null
 */
export function resolveAccountKey(path: string): AccountKey | null {
  const key = pathKey(path);
  if (key === 'profile') return 'profile';
  if (key === 'profile/security') return 'security';
  if (key === 'profile/tenants') return 'tenants';
  return null;
}

/**
 * 识别指定用户上下文路径。
 *
 * 支持 `/Admin/User/Detail`、`/Admin/User/Detail/:id`、`/Admin/User/Edit` 及五类关联列表；
 * 同时兼容 kebab / snake 形式的路径段。
 *
 * @param path 当前路由 pathname
 * @returns 激活项键；非用户相关路径返回 null
 */
export function resolveUserRouteKey(path: string): string | null {
  const key = pathKey(path);
  if (!key) return null;
  if (key === 'admin/user/detail' || key.startsWith('admin/user/detail/')) return 'basic';
  if (key === 'admin/user/edit' || key.startsWith('admin/user/edit/')) return 'basic';
  for (const route of USER_ROUTES) {
    if (route.key === 'basic') continue;
    if (key === `admin/${route.path.split('/').filter(Boolean).pop()?.toLowerCase()}`) return route.key;
  }
  return null;
}

/** 是否为资料详情 / 编辑这类「用户主对象」页面。 */
function isUserObjectPath(path: string): boolean {
  const key = pathKey(path);
  return (
    key === 'admin/user/detail' ||
    key.startsWith('admin/user/detail/') ||
    key === 'admin/user/edit' ||
    key.startsWith('admin/user/edit/')
  );
}

/**
 * 从当前路由信息解析目标用户编号。
 *
 * 优先级：路由参数 `id` → 查询参数 `userId` → 查询参数 `Id`/`id`（仅资料详情、编辑等
 * 用户主对象页面）。关联列表页上的普通记录 `id` 不会被当作目标用户。
 *
 * @param input 路径、查询参数与路由参数
 * @returns 合法正整数用户编号；无法确定时返回 0
 */
export function resolveTargetUserId(input: Pick<UserNavInput, 'path' | 'query' | 'params'>): number {
  const fromParam = parseUserId(input.params?.id);
  if (fromParam) return fromParam;

  const fromPath = parseUserId(resolvePathId(input.path));
  if (fromPath) return fromPath;

  const fromUserId = parseUserId(input.query?.userId);
  if (fromUserId) return fromUserId;

  if (isUserObjectPath(input.path)) {
    const fromCapitalId = parseUserId(input.query?.Id);
    if (fromCapitalId) return fromCapitalId;
    return parseUserId(input.query?.id);
  }
  return 0;
}

/**
 * 构建用户导航模型。
 *
 * 返回 null 表示当前页面不属于用户上下文，或没有权限生成他人用户上下文。
 * 安全边界：只有 `isSystemAdmin === true` 才会生成管理员用户上下文；非系统管理员
 * 即使 URL 中带有 `userId` 也不显示、不请求、不写入任何存储。
 *
 * @param input 路径、权限与多租户开关
 * @returns 导航模型；不显示时返回 null
 */
export function buildUserNavModel(input: UserNavInput): UserNavModel | null {
  const accountKey = resolveAccountKey(input.path);
  if (accountKey) {
    // 已在租户页时即使 enableTenant 暂时为 false 也保留入口，避免导航项闪烁消失。
    const showTenants = input.enableTenant === true || accountKey === 'tenants';
    const keys: AccountKey[] = showTenants ? ['profile', 'security', 'tenants'] : ['profile', 'security'];
    return {
      kind: 'account',
      targetId: 0,
      items: keys.map((key) => {
        const route = ACCOUNT_ROUTES[key];
        return {
          key,
          labelKey: route.labelKey,
          icon: route.icon,
          path: route.path,
          query: {},
          active: key === accountKey,
        };
      }),
    };
  }

  const activeKey = resolveUserRouteKey(input.path);
  if (!activeKey) return null;

  const targetId = resolveTargetUserId(input);
  if (!targetId) return null;
  if (input.isSystemAdmin !== true) return null;

  return {
    kind: 'user',
    targetId,
    items: USER_ROUTES.map((route) => {
      if (route.key === 'basic') {
        return {
          key: route.key,
          labelKey: route.labelKey,
          icon: route.icon,
          path: `/Admin/User/Detail/${targetId}`,
          query: {},
          active: route.key === activeKey,
        };
      }
      return {
        key: route.key,
        labelKey: route.labelKey,
        icon: route.icon,
        path: route.path,
        query: { userId: String(targetId), ...(route.fixedQuery ?? {}) },
        active: route.key === activeKey,
      };
    }),
  };
}
