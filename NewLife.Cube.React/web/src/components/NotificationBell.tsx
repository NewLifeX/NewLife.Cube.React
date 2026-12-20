/**
 * 通知铃铛（F-01 未读闭环 / F-03 实时流）
 *
 * 顶栏入口：未读数角标、最近未读列表、单条已读、全部已读、查看全部（跳转 /notify）。
 * 数据源走 `/Notify/*`（见 `rendering/noticeProvider.ts`），端点缺失时静默降级为「暂无通知」。
 * 实时流：一次性 ticket → SSE 推送未读数与新消息；断线指数退避，60s 轮询兜底。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Badge, Button, Dropdown, Empty, Spin } from 'antd';
import { BellOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { t } from '@/i18n';
import { getNoticeProvider } from '@/rendering/noticeProvider';
import type { NoticeItem, NoticeProvider } from '@/rendering/noticeProvider';
import { useNotifyStream } from '@/hooks/useNotifyStream';

export interface NotificationBellProps {
  /** 是否显示文字标签 */
  showLabel?: boolean;
  /** 按钮文本 */
  label?: string;
  /** 外部指定数据源；不传时取全局注册的数据源 */
  provider?: NoticeProvider;
  /** 轮询间隔（毫秒），0 表示不轮询（也不预拉，首次展开时才请求） */
  pollInterval?: number;
  /** 是否启用实时流（消息中心页自带实时流时不重复连接） */
  enableStream?: boolean;
}

/** 仅站内相对地址允许跳转（防 open redirect） */
function isInternalUrl(url?: string): boolean {
  return !!url && ((url.startsWith('/') && !url.startsWith('//') && !url.includes('\\')) || url.startsWith('#'));
}

export default function NotificationBell({
  showLabel,
  label = t('通知'),
  provider,
  pollInterval = 0,
  enableStream = true,
}: NotificationBellProps) {
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<NoticeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const mounted = useRef(true);
  const readingRef = useRef<Set<number>>(new Set());
  const navigate = useNavigate();

  const load = useCallback(async () => {
    const source = provider ?? getNoticeProvider();
    setLoading(true);
    try {
      const summary = await source.unread();
      if (!mounted.current) return;
      setCount(summary.count);
      setItems(summary.items);
    } catch {
      // 端点未实现（404/405）或网络异常：静默降级，不打扰用户
      if (!mounted.current) return;
      setCount(0);
      setItems([]);
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [provider]);

  // 实时通道：SSE 推送未读数，60s 轮询兜底（F-03）
  useNotifyStream({
    enabled: enableStream,
    onCount: (n) => {
      if (mounted.current) setCount(n);
    },
    onNotification: () => {
      // 新消息到达时刷新最近未读（下拉已展开时立即可见）
      if (mounted.current && open) void load();
    },
    onRefresh: () => {
      // SSE 断线降级轮询 / 其它终端已读导致计数变化时，刷新最近未读消息本身（而非只改角标）
      if (mounted.current && (open || pollInterval > 0)) void load();
    },
  });

  useEffect(() => {
    mounted.current = true;
    if (pollInterval > 0) void load();
    if (pollInterval <= 0) {
      return () => {
        mounted.current = false;
      };
    }
    const timer = window.setInterval(() => void load(), pollInterval);
    return () => {
      mounted.current = false;
      window.clearInterval(timer);
    };
  }, [load, pollInterval]);

  const markRead = async (item: NoticeItem) => {
    if (readingRef.current.has(item.id)) return;
    readingRef.current.add(item.id);
    const source = provider ?? getNoticeProvider();
    try {
      // 第二个参数带上 bizId/readChannel，默认数据源才能正确同步团队共享消息
      await source.read(item.id, item);
    } catch {
      // 标记失败不阻断跳转
    } finally {
      readingRef.current.delete(item.id);
    }
    setOpen(false);
    if (isInternalUrl(item.url)) navigate(item.url!);
    void load();
  };

  const markAllRead = async () => {
    const source = provider ?? getNoticeProvider();
    try {
      await source.readAll();
    } catch {
      // 静默
    }
    void load();
  };

  const menu = {
    items: [
      {
        key: '__list',
        label: (
          <div className="cube-notice-list" style={{ width: 300 }}>
            {loading && items.length === 0 ? (
              <div style={{ padding: 16, textAlign: 'center' }}>
                <Spin size="small" />
              </div>
            ) : items.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('暂无通知')} />
            ) : (
              items.map((item) => (
                <div key={item.id} className="cube-notice-item" onClick={() => void markRead(item)}>
                  <div className="cube-notice-item-title">
                    <span className="cube-notice-dot" aria-hidden="true" />
                    {item.title}
                  </div>
                  {item.content && <div className="cube-notice-item-desc">{item.content}</div>}
                  {item.time && <div className="cube-notice-item-time">{item.time}</div>}
                </div>
              ))
            )}
          </div>
        ),
      },
      { type: 'divider' as const },
      ...(count > 0
        ? [
            {
              key: '__all',
              label: t('全部已读'),
              onClick: () => void markAllRead(),
            },
          ]
        : []),
      {
        key: '__view',
        label: t('查看全部'),
        onClick: () => {
          setOpen(false);
          navigate('/notify');
        },
      },
    ],
  };

  return (
    <Dropdown
      menu={menu}
      trigger={['click']}
      placement="bottomRight"
      open={open}
      onOpenChange={(next) => {
        // 先拉数据再展开：保证下拉内容是最新未读，避免先看到旧的「暂无通知」
        if (next) {
          void load().finally(() => setOpen(true));
        } else {
          setOpen(false);
        }
      }}
    >
      <Badge count={count} size="small">
        {/* 可访问名：showLabel 时取文字标签，否则取默认「通知」 */}
        <Button
          type="text"
          className="cube-header-action"
          icon={<BellOutlined />}
          aria-label={showLabel ? label : t('通知')}
          title={t('通知')}
        >
          {showLabel ? label : null}
        </Button>
      </Badge>
    </Dropdown>
  );
}
