/**
 * AI 系统诊断（E-03）
 *
 * 端点：`GET /api/Admin/Index/AiDiagnose`（SSE 流：`{"type":"meta"}` → `{"type":"text","content":"…"}` → `{"type":"done"}`）
 * - 仅系统管理员在服务端有权限（`EntityAuthorize(PermissionFlags.Detail)`）
 * - 令牌只走 Authorization 头；不把 token 拼到 URL
 * - 报告按 Markdown 渲染并经 DOMPurify 清理（J-04）
 * - AISwitch 关闭时后端返回业务错误，面板显示提示而不是空白
 *
 * 说明：本组件不新增后端接口，复用工作台已有的系统诊断流。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Drawer, Empty, Space, Spin, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { marked } from 'marked';
import { resolveRequestUrl } from '@newlifex/cube';
import { api } from '@/api';
import { getApiBaseUrl } from '@/api/serviceUrl';
import { getConfig } from '@/configure';
import { getCurrentLanguage, t } from '@/i18n';
import { sanitizeMarkdownHtml } from '@/utils/safeLink';

export interface AiDiagnoseProps {
  open: boolean;
  onClose: () => void;
}

/** 诊断报告 SSE 事件 */
type DiagnoseEvent = { type: 'meta'; model?: string } | { type: 'text'; content?: string } | { type: 'done' };

export default function AiDiagnose({ open, onClose }: AiDiagnoseProps) {
  const [text, setText] = useState('');
  const [model, setModel] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const stop = () => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setRunning(false);
  };

  const start = useCallback(async () => {
    stop();
    setText('');
    setError(null);
    setModel('');
    const controller = new AbortController();
    controllerRef.current = controller;
    setRunning(true);

    try {
      const token = api.tokenManager.getToken();
      const extra = getConfig().request.additionalRequestHeaders;
      const headers: Record<string, string> = {
        Accept: 'text/event-stream',
        'Accept-Language': getCurrentLanguage(),
        ...(!extra ? {} : typeof extra === 'function' ? extra() : extra),
      };
      if (token) headers.Authorization = `${getConfig().request.tokenHeaderPrefix ?? 'Bearer '}${token}`;

      const url = resolveRequestUrl(getApiBaseUrl(), '/Admin/Index/AiDiagnose');
      const res = await fetch(url, { headers, signal: controller.signal });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      // AISwitch 关闭时后端返回 JSON 业务错误而非 SSE
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const body = (await res.json()) as { code?: number; message?: string };
        throw new Error(body?.message || t('AI 诊断不可用'));
      }
      if (!res.body) throw new Error(t('当前浏览器不支持流式响应'));

      const reader = res.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let acc = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';
        for (const part of parts) {
          const line = part
            .split('\n')
            .filter((l) => l.startsWith('data:'))
            .map((l) => l.slice(5).trim())
            .join('');
          if (!line) continue;
          try {
            const ev = JSON.parse(line) as DiagnoseEvent;
            if (ev.type === 'meta') setModel(ev.model || '');
            else if (ev.type === 'text' && ev.content) {
              acc += ev.content;
              setText(acc);
            }
          } catch {
            // 非 JSON 数据块忽略
          }
        }
      }
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return;
      setError((err as Error)?.message || t('AI 诊断失败'));
    } finally {
      controllerRef.current = null;
      setRunning(false);
    }
  }, []);

  // 打开即开始诊断；关闭时中止请求，避免后台空跑
  useEffect(() => {
    if (open) void start();
    else stop();
    return () => stop();
  }, [open, start]);

  const html = text ? sanitizeMarkdownHtml(marked.parse(text, { async: false }) as string) : '';

  return (
    <Drawer
      title={
        <Space>
          <span>{t('AI 系统诊断')}</span>
          {model && <Tag>{model}</Tag>}
          {running && <Tag color="processing">{t('生成中')}</Tag>}
        </Space>
      }
      placement="right"
      width="min(620px, 100vw)"
      open={open}
      onClose={() => {
        stop();
        onClose();
      }}
      extra={
        <Button size="small" icon={<ReloadOutlined />} loading={running} onClick={() => void start()}>
          {t('重新诊断')}
        </Button>
      }
    >
      {error ? (
        <Alert
          type="error"
          showIcon
          message={t('诊断失败')}
          description={error}
          action={
            <Button size="small" onClick={() => void start()}>
              {t('重试')}
            </Button>
          }
        />
      ) : html ? (
        <div className="cube-ai-markdown" dangerouslySetInnerHTML={{ __html: html }} />
      ) : running ? (
        <div style={{ textAlign: 'center', padding: 40 }}>
          <Spin tip={t('正在分析服务器运行指标…')} />
        </div>
      ) : (
        <Empty description={t('暂无诊断结果')} />
      )}
    </Drawer>
  );
}
