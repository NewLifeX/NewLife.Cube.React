import { Button, Result, Space, Typography } from 'antd';
import { t } from '@/i18n';
import { useNavigate } from 'react-router-dom';
import { useUserInfo } from '@/stores/user';
import type { UserTenantExt } from '@/types/loginTenant';

export default function UnauthorizedPage() {
  const navigate = useNavigate();
  // 共享包 UserInfo 尚未声明 tenantDeniedTip（源码已补，待发版），按后端契约本地断言
  const userInfo = useUserInfo() as (ReturnType<typeof useUserInfo> & UserTenantExt) | undefined;

  // 仅登录态且处于租户上下文（tenantId>0）时才与租户有关
  const inTenant = !!userInfo?.tenantId && userInfo.tenantId > 0;
  // TenantDeniedTip 关闭时不给租户提示（与 MVC 授权层同一开关）
  const tenantName = inTenant && userInfo?.tenantDeniedTip !== false ? userInfo?.tenantName || '' : '';
  // 切换入口只看有没有可切换目标，与提示开关无关
  const canSwitchTenant = inTenant && (userInfo?.tenants?.length ?? 0) > 0;

  return (
    <Result
      status="403"
      title="403"
      subTitle={
        <Space direction="vertical" size={4}>
          <Typography.Text>{t('抱歉，您没有权限访问该页面')}</Typography.Text>
          {tenantName && (
            <Typography.Text type="secondary" data-tenant-hint>
              {t('当前租户：{{name}}', { name: tenantName })}
            </Typography.Text>
          )}
        </Space>
      }
      extra={
        <Space>
          {canSwitchTenant && (
            <Button data-tenant-switch onClick={() => navigate('/profile/tenants')}>
              {t('切换租户')}
            </Button>
          )}
          <Button type="primary" onClick={() => navigate('/')}>
            {t('返回首页')}
          </Button>
        </Space>
      }
    />
  );
}
