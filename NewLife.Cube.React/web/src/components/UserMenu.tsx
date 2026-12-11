/**
 * 用户菜单（头像下拉：租户切换 / 安全中心 / 退出登录）
 *
 * 多租户开启（userInfo.enableTenant）且用户有可切换项（所属租户或系统管理员）时，
 * 下拉顶部显示当前租户 + 租户列表（含"系统管理后台"），点击切换后刷新页面
 * （菜单/数据随租户变化，刷新最稳妥）。
 */
import { useState } from 'react';
import { App, Avatar, Dropdown, type MenuProps } from 'antd';
import { ApartmentOutlined, FolderOpenOutlined, HomeOutlined, LogoutOutlined, NotificationOutlined, SafetyOutlined, UserOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useUserStore, logoutAndRedirect } from '@/stores/user';
import { switchTenant as requestSwitchTenant } from '@/api/tenants';
import { t } from '@/i18n';
import { resolveApiErrorMessage } from '@/utils/apiError';

export default function UserMenu() {
  const { message } = App.useApp();
  const userInfo = useUserStore((s) => s.userInfo);
  const navigate = useNavigate();
  const [switching, setSwitching] = useState(false);

  // 多租户开启且用户有可切换项（所属租户列表非空，或系统管理员可进管理后台）时才显示租户区
  const showTenant = !!userInfo?.enableTenant && ((userInfo?.tenants?.length ?? 0) > 0 || !!userInfo?.isSystemAdmin);
  // 当前租户显示名：管理后台（tenantMode=1）显示"系统管理后台"，租户模式显示租户名
  const currentTenantName = userInfo?.tenantMode === 1 ? t('系统管理后台') : userInfo?.tenantName || t('系统后台');

  const switchTenant = async (tenantId: number) => {
    if (switching) return;
    setSwitching(true);
    try {
      await requestSwitchTenant(tenantId);
      message.success(t('租户切换成功'));
      // 菜单/数据/页面缓存均随租户变化，刷新页面最稳妥
      window.location.reload();
    } catch (err) {
      // 租户接口使用静默错误版认证请求，由本组件统一提示一次，避免拦截器重复弹窗
      message.error(resolveApiErrorMessage(err, t('切换租户失败')));
    } finally {
      setSwitching(false);
    }
  };

  const items: MenuProps['items'] = [];

  if (showTenant) {
    items.push({
      key: 'tenant-current',
      label: t('当前租户：{{name}}', { name: currentTenantName }),
      disabled: true,
    });
    items.push({ type: 'divider' });

    if (userInfo?.isSystemAdmin) {
      items.push({
        key: 'tenant-0',
        icon: <ApartmentOutlined />,
        label: t('系统管理后台'),
        onClick: () => void switchTenant(0),
      });
    }

    for (const tenant of userInfo?.tenants ?? []) {
      items.push({
        key: `tenant-${tenant.id}`,
        icon: <ApartmentOutlined />,
        label: tenant.name || tenant.code || t('租户{{id}}', { id: tenant.id }),
        onClick: () => void switchTenant(tenant.id),
      });
    }

    items.push({ type: 'divider' });
  }

  items.push(
    {
      key: 'workbench',
      icon: <HomeOutlined />,
      label: t('工作台'),
      onClick: () => navigate('/'),
    },
    {
      key: 'profile',
      icon: <UserOutlined />,
      label: t('个人中心'),
      onClick: () => navigate('/profile'),
    },
    {
      key: 'security',
      icon: <SafetyOutlined />,
      label: t('安全中心'),
      onClick: () => navigate('/profile/security'),
    },
    // 我的租户：关闭多租户时该页只剩空列表，入口一并隐藏（与 Vue / MVC 三皮肤同一规则）
    ...(userInfo?.enableTenant
      ? [
          {
            key: 'tenants',
            icon: <ApartmentOutlined />,
            label: t('我的租户'),
            onClick: () => navigate('/profile/tenants'),
          },
        ]
      : []),
    ...(userInfo?.isSystemAdmin
      ? [
          { type: 'divider' as const },
          {
            key: 'files',
            icon: <FolderOpenOutlined />,
            label: t('文件管理'),
            onClick: () => navigate('/Admin/File'),
          },
          {
            key: 'notification-send',
            icon: <NotificationOutlined />,
            label: t('通知发送'),
            onClick: () => navigate('/Admin/NotificationSend'),
          },
        ]
      : []),
    { type: 'divider' },
    {
      key: 'logout',
      icon: <LogoutOutlined />,
      label: t('退出登录'),
      danger: true,
      onClick: () => {
        void logoutAndRedirect();
      },
    },
  );

  return (
    <Dropdown menu={{ items }} placement="bottomRight" trigger={['click']}>
      <div className="cube-user-trigger">
        <Avatar size="small" src={userInfo?.avatar} icon={<UserOutlined />} />
        <span className="cube-user-trigger-copy">
          <span className="cube-user-trigger-name">{userInfo?.displayName || userInfo?.name || t('用户')}</span>
          {userInfo?.roleName ? <span className="cube-user-trigger-role">{userInfo.roleName}</span> : null}
        </span>
      </div>
    </Dropdown>
  );
}
