/**
 * 我的租户（/profile/tenants）
 *
 * 数据来自 GET /Auth/Tenants，只返回当前用户自己的成员关系，包含停用成员关系与停用租户。
 * 列表展示全部加入租户；只有后端标记 canSwitch 的租户允许切换，系统管理员可返回管理后台。
 * 切换成功后刷新页面，使菜单、页面缓存与数据随租户上下文一起更新。
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Card, Empty, Space, Spin, Table, Tag, type TableProps } from 'antd';
import { ArrowLeftOutlined, TeamOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import PageHeader from '@/components/PageHeader';
import {
  fetchTenantMemberships,
  switchTenant,
  type TenantMembership,
  type TenantMembershipsResult,
} from '@/api/tenants';
import { t } from '@/i18n';
import { resolveApiErrorMessage } from '@/utils/apiError';
import {
  canSwitchTenant,
  currentTenantName,
  tenantDateText,
  tenantDisplayName,
  tenantStatusColor,
  tenantStatusText,
} from '@/utils/tenant';

export default function ProfileTenantsPage() {
  const { message } = App.useApp();
  const navigate = useNavigate();

  const [data, setData] = useState<TenantMembershipsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [switchingId, setSwitchingId] = useState<number | null>(null);

  /** 拉取本人全部租户成员关系 */
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setData(await fetchTenantMemberships());
    } catch (err) {
      setError(resolveApiErrorMessage(err, t('加载租户失败')));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** 切换租户；成功后整页刷新，菜单与数据随租户变化 */
  const handleSwitch = async (tenantId: number) => {
    if (switchingId !== null || tenantId === (data?.currentTenantId ?? 0)) return;

    setSwitchingId(tenantId);
    try {
      await switchTenant(tenantId);
      message.success(t('租户切换成功'));
      window.location.reload();
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('切换租户失败')));
    } finally {
      setSwitchingId(null);
    }
  };

  const items = data?.items ?? [];
  const currentName = data ? currentTenantName(data) : '';
  const isSystemAdmin = data?.isSystemAdmin === true;

  const columns: TableProps<TenantMembership>['columns'] = [
    {
      title: t('名称'),
      key: 'name',
      render: (_, item) => (
        <Space size={6} wrap>
          <span style={{ fontWeight: item.isCurrent ? 600 : undefined }}>{tenantDisplayName(item)}</span>
          {item.isCurrent ? <Tag color="success">{t('当前租户')}</Tag> : null}
        </Space>
      ),
    },
    {
      title: t('编码'),
      dataIndex: 'code',
      key: 'code',
      render: (value: string | undefined) => value || '-',
    },
    {
      title: t('角色'),
      dataIndex: 'roleNames',
      key: 'roleNames',
      render: (value: string | undefined) => value || '-',
    },
    {
      title: t('状态'),
      key: 'status',
      render: (_, item) => <Tag color={tenantStatusColor(item)}>{tenantStatusText(item)}</Tag>,
    },
    {
      title: t('加入时间'),
      dataIndex: 'joinTime',
      key: 'joinTime',
      render: (value: string | undefined) => tenantDateText(value),
    },
    {
      title: t('操作'),
      key: 'actions',
      width: 220,
      render: (_, item) => (
        <Space size={4} wrap>
          {item.isCurrent ? (
            <span style={{ color: 'var(--cube-text-muted)' }}>{t('当前租户')}</span>
          ) : canSwitchTenant(item) ? (
            <Button
              type="link"
              size="small"
              loading={switchingId === item.tenantId}
              onClick={() => void handleSwitch(item.tenantId)}
            >
              {t('切换租户')}
            </Button>
          ) : (
            <span style={{ color: 'var(--cube-text-muted)' }}>
              {!item.tenantEnable ? t('租户已停用') : !item.enable ? t('成员已停用') : t('不可切换')}
            </span>
          )}
          {/* K-03：系统管理员可从本人租户列表直接进入成员管理（后端要求带 tenantId） */}
          {isSystemAdmin && item.tenantId > 0 ? (
            <Button
              type="link"
              size="small"
              icon={<TeamOutlined />}
              onClick={() => navigate(`/Admin/TenantUser?tenantId=${item.tenantId}`)}
            >
              {t('成员')}
            </Button>
          ) : null}
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title={t('我的租户')}
        description={data?.enableTenant && currentName ? t('当前租户：{{name}}', { name: currentName }) : undefined}
        extra={
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/profile')}>
            {t('返回个人中心')}
          </Button>
        }
      />
      <Card>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '48px 0' }}>
            <Spin />
            <div style={{ marginTop: 12, color: 'var(--cube-text-muted)' }}>{t('加载中')}</div>
          </div>
        ) : error ? (
          <Alert
            type="error"
            showIcon
            title={t('加载租户失败')}
            description={error}
            action={
              <Button size="small" onClick={() => void load()}>
                {t('重试')}
              </Button>
            }
          />
        ) : !data?.enableTenant ? (
          <Alert type="info" showIcon title={t('当前系统未启用多租户')} />
        ) : (
          <>
            {items.length === 0 ? (
              <Empty description={t('你还没有加入任何租户。')} />
            ) : (
              <Table<TenantMembership>
                rowKey="tenantId"
                columns={columns}
                dataSource={items}
                pagination={false}
                scroll={{ x: 'max-content' }}
              />
            )}
            {data.isSystemAdmin ? (
              <div style={{ marginTop: 16 }}>
                {(data.currentTenantId ?? 0) === 0 ? (
                  <Alert type="info" showIcon title={t('当前处于系统管理后台')} />
                ) : (
                  <Button
                    type="primary"
                    variant="outlined"
                    loading={switchingId === 0}
                    onClick={() => void handleSwitch(0)}
                  >
                    {t('返回管理后台')}
                  </Button>
                )}
              </div>
            ) : null}
          </>
        )}
      </Card>
    </div>
  );
}
