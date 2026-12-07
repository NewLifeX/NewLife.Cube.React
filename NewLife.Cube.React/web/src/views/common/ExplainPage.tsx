/**
 * 特殊页降级说明页（H-07 / SPA-54）
 *
 * 当路径既不是已知特殊页（文件/数据库/值集/服务器信息…），也不在菜单中、且后端没有实体
 * `/meta` 元数据时（例如接口型控制器、已下线的菜单、拼错的地址），给出可读的说明页，
 * 而不是白屏、无限转圈或裸 404：
 * - 说明原因（接口型 / 无元数据）；
 * - 提供返回工作台与刷新重试入口；
 * - 保留访问过的地址，便于反馈给管理员。
 */
import { Button, Card, Result, Space, Typography } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import { t } from '@/i18n';

export interface ExplainPageProps {
  /** 页面标题 */
  title?: string;
  /** 失败/降级原因（如后端返回的业务消息） */
  reason?: string;
  /** 重试回调；不传则不显示「重试」 */
  onRetry?: () => void;
}

export default function ExplainPage({ title, reason, onRetry }: ExplainPageProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const current = `${location.pathname}${location.search}`;

  return (
    <Card size="small">
      <Result
        status="info"
        title={title || t('无法识别的页面')}
        subTitle={
          <Space direction="vertical" size={4}>
            <Typography.Text>
              {t('该地址对应接口型或无元数据的控制器，没有可呈现的列表或表单。请从左侧菜单进入，或联系管理员检查菜单配置。')}
            </Typography.Text>
            {reason ? <Typography.Text type="secondary">{reason}</Typography.Text> : null}
            <Typography.Text code>{current}</Typography.Text>
          </Space>
        }
        extra={
          <Space>
            <Button type="primary" onClick={() => navigate('/')}>
              {t('返回首页')}
            </Button>
            {onRetry ? <Button onClick={onRetry}>{t('重试')}</Button> : null}
          </Space>
        }
      />
    </Card>
  );
}
