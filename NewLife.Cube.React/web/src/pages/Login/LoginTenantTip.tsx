/**
 * 登录页租户上下文提示（对齐 Vue LoginPage 的 tenant-context 与 MVC `_Login_Tenant`）
 *
 * 开启「登录页显示租户」后，登录页要明确告诉用户正在登录哪个租户，
 * 并在开启切换开关时提供下拉，避免用户进到默认租户而毫不知情。
 *
 * 判定直接使用后端合成值：`LoginConfigModel.LoginShowTenant` / `LoginTenantSwitch`
 * 内部已是 `EnableTenant && 对应开关`，前端不再叠加 enableTenant。
 */
import { Alert, Select, Space, Typography } from 'antd';
import { t } from '@/i18n';
import type { LoginTenantConfig } from '@/types/loginTenant';

/**
 * 登录页租户提示
 *
 * @param props.config 登录配置里的租户字段
 * @param props.tenant 当前 URL 上的 `?tenant=` 标识（切换后写回地址栏）
 * @param props.onSwitch 切换租户回调，由登录页负责改写查询串
 */
export default function LoginTenantTip({
  config,
  tenant,
  onSwitch,
}: {
  config?: LoginTenantConfig | null;
  tenant?: string;
  onSwitch: (value: string) => void;
}) {
  // 租户名为空时不渲染：后端回落不到任何租户时不给空白提示条
  const showTenant = !!config?.loginShowTenant && !!config?.tenantName;
  if (!showTenant) return null;

  const options = (config?.tenants ?? []).map((item) => ({
    // 用编码做值：编码可安全出现在 URL，编号会随重新建库变化
    value: item.code || String(item.id),
    label: item.name || item.code || `#${item.id}`,
  }));

  // 当前选中项：优先用 URL 上的标识，未指定时按名称反查（等价于后端按名称解析）
  const current =
    tenant && options.some((e) => e.value === tenant)
      ? tenant
      : (options.find((e) => e.label === config?.tenantName)?.value ?? undefined);

  return (
    <Alert
      type="info"
      showIcon
      style={{ marginBottom: 16 }}
      data-tenant-context
      message={
        <Space wrap size={8}>
          <Typography.Text>{t('正在登录：{{name}}', { name: config?.tenantName })}</Typography.Text>
          {config?.loginTenantSwitch && options.length > 0 && (
            <Select
              size="small"
              style={{ minWidth: 160 }}
              value={current}
              options={options}
              onChange={onSwitch}
              aria-label={t('切换租户')}
              data-tenant-switch
            />
          )}
        </Space>
      }
    />
  );
}
