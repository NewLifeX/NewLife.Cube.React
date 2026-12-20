/**
 * 500 服务器错误页（B-08 / J-02）
 *
 * 展示真实错误编号（traceId / traceID / errorCode / errorId，可复制并反馈）、重试与返回首页入口；
 * 不显示堆栈或内部路径。
 */
import { useMemo } from 'react';
import { Button, Card, Result, Space } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { t } from '@/i18n';
import StatusCopyCode from '@/pages/components/StatusCopyCode';
import { readTraceCode } from '@/pages/statePageLogic';

export default function ServerErrorPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const query = useMemo(() => Object.fromEntries(params.entries()), [params]);
  const traceId = readTraceCode(query);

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
                <StatusCopyCode code={traceId} />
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
