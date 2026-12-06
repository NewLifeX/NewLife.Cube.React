/**
 * 个人中心「我的租户」摘要
 *
 * 复用 /Auth/Tenants，展示当前租户与全部加入租户（含停用/不可切换项），并提供进入完整列表页的入口。
 * 仅在多租户开启时渲染；加载、失败、空态与完整页保持一致。
 */
import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Card, Empty, Skeleton, Space, Tag } from 'antd';
import { useNavigate } from 'react-router-dom';
import { fetchTenantMemberships, type TenantMembershipsResult } from '@/api/tenants';
import { t } from '@/i18n';
import { resolveApiErrorMessage } from '@/utils/apiError';
import { currentTenantName, tenantDisplayName, tenantStatusText } from '@/utils/tenant';

export interface TenantSummaryProps {
  /** 是否启用多租户（来自 /Auth/Info 的 enableTenant） */
  enabled: boolean;
}

export default function TenantSummary({ enabled }: TenantSummaryProps) {
  const navigate = useNavigate();
  const [data, setData] = useState<TenantMembershipsResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  /** 拉取本人全部租户成员关系 */
  const load = useCallback(async () => {
    if (!enabled) return;

    setLoading(true);
    setError('');
    try {
      setData(await fetchTenantMemberships());
    } catch (err) {
      setError(resolveApiErrorMessage(err, t('加载租户失败')));
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!enabled) return null;

  const currentName = data ? currentTenantName(data) : '';

  return (
    <Card
      title={t('我的租户')}
      extra={
        <Button type="link" onClick={() => navigate('/profile/tenants')}>
          {t('查看全部')}
        </Button>
      }
      style={{ marginBottom: 16 }}
    >
      {loading ? (
        <Skeleton active title={false} paragraph={{ rows: 2 }} />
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
        <span style={{ color: 'var(--cube-text-muted)' }}>{t('当前系统未启用多租户')}</span>
      ) : (
        <Space orientation="vertical" size={10} style={{ width: '100%' }}>
          {currentName ? (
            <div>
              <span style={{ color: 'var(--cube-text-muted)', marginRight: 8 }}>{t('当前租户')}</span>
              <Tag color="success">{currentName}</Tag>
            </div>
          ) : null}
          {(data.items?.length ?? 0) === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('你还没有加入任何租户。')} />
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(data.items ?? []).map((item) => (
                <Tag
                  key={item.tenantId}
                  color={item.isCurrent ? 'success' : item.enable && item.tenantEnable ? 'blue' : 'default'}
                >
                  {tenantDisplayName(item)}
                  {item.enable && item.tenantEnable ? '' : ` · ${tenantStatusText(item)}`}
                </Tag>
              ))}
            </div>
          )}
        </Space>
      )}
    </Card>
  );
}
