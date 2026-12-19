/**
 * 用户导航（UserNav）
 *
 * 两条路径级上下文：
 * - 本人账户：资料概览 / 账号安全 / 我的租户（多租户开启时）；
 * - 系统管理员查看指定用户：用户摘要 + 资料详情 / 关联账号 / 令牌 / OAuth 日志 / 操作日志 / 通知记录。
 *
 * 与管理规则见 `utils/userNav.ts`。本组件只负责渲染、目标摘要与横向溢出提示；
 * 不读取也不改写 `UserDetailPage` 的 `?tab=`（页内 Tabs 保留为另一层导航）。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  ApartmentOutlined,
  ArrowLeftOutlined,
  BellOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  KeyOutlined,
  LinkOutlined,
  LockOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { api } from '@/api';
import { t } from '@/i18n';
import { useUserInfo } from '@/stores/user';
import { getValueByKey } from '@/utils/url';
import {
  buildUserNavModel,
  type UserNavIcon,
  type UserNavItem,
} from '@/utils/userNav';

/** 图标语义 → antd 图标 */
const ICONS: Record<UserNavIcon, ReactNode> = {
  user: <UserOutlined aria-hidden="true" />,
  lock: <LockOutlined aria-hidden="true" />,
  building: <ApartmentOutlined aria-hidden="true" />,
  link: <LinkOutlined aria-hidden="true" />,
  key: <KeyOutlined aria-hidden="true" />,
  clock: <ClockCircleOutlined aria-hidden="true" />,
  document: <FileTextOutlined aria-hidden="true" />,
  bell: <BellOutlined aria-hidden="true" />,
};

/** 将查询对象拼到路由路径后，保留目标 id 与固定 channel 等必要参数。 */
function buildTo(item: UserNavItem): string {
  const search = new URLSearchParams(item.query).toString();
  return search ? `${item.path}?${search}` : item.path;
}

/** 当前地址的查询串转对象；同名参数只取第一个。 */
function readQuery(search: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(search)) {
    if (!Object.prototype.hasOwnProperty.call(result, key)) result[key] = value;
  }
  return result;
}

interface OverflowState {
  start: boolean;
  end: boolean;
}

/**
 * 用户导航条组件
 *
 * @returns 当前页面属于用户上下文时渲染导航，否则返回 null
 */
export default function UserNav() {
  const location = useLocation();
  const userInfo = useUserInfo();
  const isSystemAdmin = userInfo?.isSystemAdmin === true;
  const enableTenant = userInfo?.enableTenant === true;

  const query = useMemo(() => readQuery(location.search), [location.search]);
  const model = useMemo(
    () =>
      buildUserNavModel({
        path: location.pathname,
        query,
        isSystemAdmin,
        enableTenant,
      }),
    [location.pathname, query, isSystemAdmin, enableTenant],
  );

  const targetId = model?.kind === 'user' ? model.targetId : 0;
  const [targetUser, setTargetUser] = useState<Record<string, unknown> | null>(null);
  const [targetLoading, setTargetLoading] = useState(false);
  const requestSeq = useRef(0);

  useEffect(() => {
    const seq = ++requestSeq.current;
    setTargetUser(null);
    if (!targetId) {
      setTargetLoading(false);
      return;
    }

    setTargetLoading(true);
    api.page
      .getDetail<Record<string, unknown>>('/Admin/User', targetId)
      .then((res) => {
        if (requestSeq.current !== seq) return;
        setTargetUser((res?.data as Record<string, unknown> | null | undefined) ?? null);
      })
      .catch(() => {
        // 摘要只是导航辅助信息：无权 / 404 / 网络错误都退回「用户 #id」，不弹错、不阻断。
        if (requestSeq.current === seq) setTargetUser(null);
      })
      .finally(() => {
        if (requestSeq.current === seq) setTargetLoading(false);
      });

    return () => {
      if (requestSeq.current === seq) requestSeq.current += 1;
    };
  }, [targetId]);

  const targetTitle = useMemo(() => {
    if (!targetId) return '';
    const displayName = String(getValueByKey(targetUser, 'DisplayName') ?? '').trim();
    const account = String(getValueByKey(targetUser, 'Name') ?? '').trim();
    return displayName || account || t('用户 #{{id}}', { id: targetId });
  }, [targetId, targetUser]);

  const targetMeta = useMemo(() => {
    if (!targetUser) return '';
    const account = String(getValueByKey(targetUser, 'Name') ?? '').trim();
    const roles = String(
      getValueByKey(targetUser, 'RoleNames') ?? getValueByKey(targetUser, 'RoleName') ?? '',
    ).trim();
    return [account ? `@${account}` : '', roles].filter(Boolean).join(' · ');
  }, [targetUser]);

  const targetInitial = targetUser
    ? Array.from(targetTitle.trim())[0]?.toUpperCase() || '#'
    : '#';

  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState<OverflowState>({ start: false, end: false });

  const syncOverflow = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const next = {
      start: el.scrollLeft > 1,
      end: el.scrollLeft + el.clientWidth < el.scrollWidth - 1,
    };
    setOverflow((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    syncOverflow();
    el.addEventListener('scroll', syncOverflow, { passive: true });

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => syncOverflow()) : null;
    observer?.observe(el);
    window.addEventListener('resize', syncOverflow);
    return () => {
      el.removeEventListener('scroll', syncOverflow);
      observer?.disconnect();
      window.removeEventListener('resize', syncOverflow);
    };
  }, [model, syncOverflow]);

  // 路径切换后把当前项滚入可视区域（移动端横向轨道）；不抢焦点。
  useEffect(() => {
    if (!model) return;
    const active = scrollRef.current?.querySelector<HTMLElement>('.cube-user-nav-item.is-active');
    active?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
  }, [model]);

  if (!model) return null;

  return (
    <nav
      className={`cube-user-nav is-${model.kind}`}
      aria-label={t('用户导航')}
      data-testid="user-nav"
      data-user-nav-kind={model.kind}
      data-target-id={model.kind === 'user' ? model.targetId : undefined}
    >
      {model.kind === 'user' ? (
        <div className="cube-user-nav-context" aria-busy={targetLoading || undefined}>
          <Link
            className="cube-user-nav-back"
            to="/Admin/User"
            aria-label={t('返回用户列表')}
            title={t('返回用户列表')}
            data-testid="user-nav-back"
          >
            <ArrowLeftOutlined aria-hidden="true" />
          </Link>
          <span className="cube-user-nav-avatar" aria-hidden="true">
            {targetInitial}
          </span>
          <span className="cube-user-nav-copy">
            <span className="cube-user-nav-eyebrow">{t('正在查看用户')}</span>
            <strong
              className="cube-user-nav-name"
              title={targetTitle}
              aria-live="polite"
              data-testid="user-nav-target-name"
            >
              {targetTitle}
            </strong>
            {targetLoading ? (
              <span className="cube-user-nav-skeleton" aria-hidden="true" data-testid="user-nav-loading" />
            ) : targetMeta ? (
              <span className="cube-user-nav-meta">{targetMeta}</span>
            ) : null}
          </span>
          <span className="cube-user-nav-id" aria-hidden="true">
            #{model.targetId}
          </span>
        </div>
      ) : (
        <div className="cube-user-nav-context">
          <span className="cube-user-nav-account-icon" aria-hidden="true">
            <UserOutlined />
          </span>
          <span className="cube-user-nav-copy">
            <span className="cube-user-nav-eyebrow">{t('当前账户')}</span>
            <strong className="cube-user-nav-name">{t('我的账户')}</strong>
          </span>
        </div>
      )}

      <div
        className="cube-user-nav-rail"
        data-testid="user-nav-rail"
        data-overflow-start={String(overflow.start)}
        data-overflow-end={String(overflow.end)}
      >
        <div className="cube-user-nav-scroll" ref={scrollRef} data-testid="user-nav-scroll">
          <ul className="cube-user-nav-list" role="list">
            {model.items.map((item) => (
              <li key={item.key}>
                <Link
                  className={`cube-user-nav-item${item.active ? ' is-active' : ''}`}
                  to={buildTo(item)}
                  aria-current={item.active ? 'page' : undefined}
                  data-user-nav-key={item.key}
                >
                  {ICONS[item.icon]}
                  <span>{t(item.labelKey)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </nav>
  );
}
