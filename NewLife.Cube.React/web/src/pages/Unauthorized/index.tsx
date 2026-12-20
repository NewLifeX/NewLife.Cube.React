/**
 * 未授权状态页：默认 401（登录失效），显式 `?status=403` 或 `?code=403` 时为 403（无权限）。
 *
 * - 401：安全 redirect 提示、登录入口（使用配置的 loginPageUrl）；
 * - 403：所需权限（permission 截断 120 字符）、返回工作台，不显示登录入口；
 * - 两种模式均按真实错误编号展示/复制 trace，并遵循多租户提示开关与可切换入口。
 */
import { useMemo } from 'react';
import { Button, Result, Space, Typography } from 'antd';
import { t } from '@/i18n';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getConfig } from '@/configure';
import { useUserInfo } from '@/stores/user';
import { normalizeAuthRedirect } from '@/utils/safeLink';
import type { UserTenantExt } from '@/types/loginTenant';
import StatusCopyCode from '@/pages/components/StatusCopyCode';
import { readTraceCode } from '@/pages/statePageLogic';

/** 状态页本地文案（待 i18n 同步） */
const UNAUTHORIZED_TITLE = '登录已失效';
const UNAUTHORIZED_DESC = '抱歉，您未登录或身份认证已失效，请点击下方按钮重新登录！';
const REDIRECT_HINT = '重新登录后会回到刚才访问的页面。';
const LOGIN_ACTION = '重新登录';
const FORBIDDEN_TITLE = '你没有访问这个页面的权限';
const FORBIDDEN_DESC = '当前账号缺少访问该页面的权限。可以联系管理员申请开通，或返回工作台继续处理其它事项。';
const REQUIRED_PERMISSION = '所需权限';
const BACK_WORKBENCH = '返回工作台';
const BACK_HOME = '返回首页';

export default function UnauthorizedPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // 共享包 UserInfo 尚未声明 tenantDeniedTip（源码已补，待发版），按后端契约本地断言
  const userInfo = useUserInfo() as (ReturnType<typeof useUserInfo> & UserTenantExt) | undefined;

  const forbidden = String(params.get('status') ?? params.get('code') ?? '') === '403';
  // 仅登录态且处于租户上下文（tenantId>0）时才与租户有关
  const inTenant = !!userInfo?.tenantId && userInfo.tenantId > 0;
  // TenantDeniedTip 关闭时不给租户提示（与 MVC 授权层同一开关）
  const tenantName = inTenant && userInfo?.tenantDeniedTip !== false ? userInfo?.tenantName || '' : '';
  // 切换入口只看站点是否启用多租户，即使 tenants 为空也提供「我的租户」出口
  const canSwitchTenant = userInfo?.enableTenant === true;

  const query = useMemo(() => Object.fromEntries(params.entries()), [params]);
  const errorCode = readTraceCode(query);
  const rawPermission = params.get('permission') ?? '';
  const requiredPermission = forbidden ? rawPermission.trim().slice(0, 120) : '';
  const rawRedirect = (params.get('redirect') || params.get('r') || '').trim();
  const redirect = normalizeAuthRedirect(rawRedirect);
  const showRedirectHint =
    !forbidden && rawRedirect.length > 0 && (redirect !== '/' || /^\/+$/.test(rawRedirect));

  const goLogin = () => {
    const { loginPageUrl } = getConfig().auth;
    const base = loginPageUrl || '/login';
    const separator = base.includes('?') ? '&' : '?';
    navigate(`${base}${separator}redirect=${encodeURIComponent(redirect)}`, { replace: true });
  };

  return (
    <div className="cube-status-page" data-status={forbidden ? '403' : '401'}>
      <Result
        status={forbidden ? '403' : 'warning'}
        title={forbidden ? '403' : '401'}
        subTitle={
          <Space orientation="vertical" size={6}>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {forbidden ? FORBIDDEN_TITLE : UNAUTHORIZED_TITLE}
            </Typography.Title>
            <Typography.Text>
              {forbidden ? FORBIDDEN_DESC : UNAUTHORIZED_DESC}
            </Typography.Text>
            {showRedirectHint && (
              <Typography.Text type="secondary" data-redirect-hint>
                {REDIRECT_HINT}
              </Typography.Text>
            )}
            {requiredPermission && (
              <Space wrap data-testid="forbidden-permission">
                <Typography.Text type="secondary">{REQUIRED_PERMISSION}：</Typography.Text>
                <Typography.Text code>{requiredPermission}</Typography.Text>
              </Space>
            )}
            {tenantName && (
              <Typography.Text type="secondary" data-tenant-hint>
                {t('当前租户：{{name}}', { name: tenantName })}
              </Typography.Text>
            )}
            <StatusCopyCode code={errorCode} />
          </Space>
        }
        extra={
          <Space wrap>
            {canSwitchTenant && (
              <Button data-tenant-switch onClick={() => navigate('/profile/tenants')}>
                {t('切换租户')}
              </Button>
            )}
            {forbidden ? (
              <Button type="primary" onClick={() => navigate('/')}>
                {BACK_WORKBENCH}
              </Button>
            ) : (
              <>
                <Button type="primary" onClick={goLogin}>
                  {LOGIN_ACTION}
                </Button>
                <Button onClick={() => navigate('/')}>{BACK_HOME}</Button>
              </>
            )}
          </Space>
        }
      />
    </div>
  );
}
