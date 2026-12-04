/**
 * 500 服务器错误页（B-08 / J-02）
 *
 * 展示 traceId（可复制）、重试与返回工作台入口；不显示堆栈或内部路径。
 */
import { Button, Card, Result, Space, Typography } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { t } from '@/i18n';

export default function ServerErrorPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const traceId = params.get('traceId') || params.get('traceid') || '';

  const copy = async () => {
    if (!traceId) return;
    try {
      await navigator.clipboard.writeText(traceId);
    } catch {
      // 剪贴板不可用时忽略
    }
  };

  return (
    <div className="cube-status-page">
      <Card>
        <Result
          status="500"
          title="500"
          subTitle={t('服务器内部错误，请稍后重试或联系管理员。')}
          extra={
            <Space direction="vertical" size={12} align="center">
              {traceId && (
                <Space>
                  <Typography.Text type="secondary">{t('错误编号')}:</Typography.Text>
                  <Typography.Text code>{traceId}</Typography.Text>
                  <Button size="small" onClick={() => void copy()}>
                    {t('复制')}
                  </Button>
                </Space>
              )}
              <Space>
                <Button type="primary" onClick={() => window.location.reload()}>
                  {t('重试')}
                </Button>
                <Button onClick={() => navigate('/')}>{t('返回首页')}</Button>
              </Space>
            </Space>
          }
        />
      </Card>
    </div>
  );
}
