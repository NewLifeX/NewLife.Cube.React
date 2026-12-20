/**
 * 404 状态页
 *
 * - 真实错误编号（traceId / traceID / errorCode / errorId）可展示并复制；
 * - 「返回上一页」只在 history.state.back 为非空字符串时回退，直接打开链接或无可回退历史时返回首页。
 */
import { useMemo } from 'react';
import { Button, Result, Space, Typography } from 'antd';
import { t } from '@/i18n';
import { useNavigate, useSearchParams } from 'react-router-dom';
import StatusCopyCode from '@/pages/components/StatusCopyCode';
import { readHistoryBack, readTraceCode } from '@/pages/statePageLogic';

const NOT_FOUND_TITLE = '页面走丢了';
const NOT_FOUND_DESC =
  '你访问的地址不存在，或对应的菜单已被移除。请检查链接，也可以从左侧菜单重新进入。';

export default function NotFoundPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const query = useMemo(() => Object.fromEntries(params.entries()), [params]);
  const errorCode = readTraceCode(query);

  const goBack = () => {
    if (readHistoryBack(window.history.state)) {
      navigate(-1);
      return;
    }
    navigate('/');
  };

  return (
    <div className="cube-status-page" data-testid="page-not-found">
      <Result
        status="404"
        title="404"
        subTitle={
          <Space orientation="vertical" size={6}>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {NOT_FOUND_TITLE}
            </Typography.Title>
            <Typography.Text>{t('抱歉，您访问的页面不存在')}</Typography.Text>
            <Typography.Text type="secondary">{NOT_FOUND_DESC}</Typography.Text>
            <StatusCopyCode code={errorCode} />
          </Space>
        }
        extra={
          <Space wrap>
            <Button type="primary" onClick={() => navigate('/')}>
              {t('返回首页')}
            </Button>
            <Button onClick={goBack}>{t('返回上一页')}</Button>
          </Space>
        }
      />
    </div>
  );
}
