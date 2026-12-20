/**
 * 状态页错误编号展示与复制反馈。
 *
 * 只在调用方确实拿到错误编号时渲染；复制成功/失败均在按钮旁展示，支持屏幕阅读器播报。
 */
import { useState } from 'react';
import { Button, Space, Typography } from 'antd';
import { t } from '@/i18n';
import { copyTextToClipboard } from '../statePageLogic';

/** 状态页复制反馈文案（i18n 暂未收录，先保留本地中文消息） */
const COPIED_MESSAGE = '已复制错误编号';
const COPY_FAILED_MESSAGE = '复制失败，请手动复制';

export interface StatusCopyCodeProps {
  /** 真实的 traceId / errorCode；为空时不渲染 */
  code?: string;
}

export default function StatusCopyCode({ code = '' }: StatusCopyCodeProps) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  if (!code) return null;

  const copy = async () => {
    const ok = await copyTextToClipboard(code);
    setCopyState(ok ? 'copied' : 'failed');
  };

  return (
    <Space wrap className="cube-state-error-code" data-testid="state-error-code">
      <Typography.Text type="secondary">{t('错误编号')}：</Typography.Text>
      <Typography.Text code>{code}</Typography.Text>
      <Button
        size="small"
        data-testid="state-copy-code"
        aria-label={`${t('复制')} ${t('错误编号')} ${code}`}
        onClick={() => void copy()}
      >
        {t('复制')}
      </Button>
      <span className="state-copy-state" aria-live="polite">
        {copyState === 'copied' ? COPIED_MESSAGE : copyState === 'failed' ? COPY_FAILED_MESSAGE : ''}
      </span>
    </Space>
  );
}
