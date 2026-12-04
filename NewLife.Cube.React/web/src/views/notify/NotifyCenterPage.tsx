/**
 * 通知中心（F-01 / F-02 / F-03 / F-04）
 *
 * - 分类（全部/系统/业务/安全/任务/营销）与未读角标
 * - 筛选：关键字、已读状态、时间范围；分页
 * - 单条已读、全部已读、处理（团队共享消息闭环）、删除、批量已读/删除
 * - 通知偏好：分类 × 渠道（站内/邮件/短信/移动推送），保存到用户参数
 * - 移动推送设备注册/注销（F-04）
 * - 实时通道状态：SSE 已连接 / 轮询兜底
 *
 * 端点全部来自 `/Notify/*`（见 api/notify.ts），不新增后端契约。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  App,
  Badge,
  Button,
  Card,
  Checkbox,
  DatePicker,
  Empty,
  Input,
  List,
  Modal,
  Pagination,
  Result,
  Segmented,
  Space,
  Spin,
  Table,
  Tag,
  Tooltip,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  BellOutlined,
  CheckOutlined,
  DeleteOutlined,
  MobileOutlined,
  ReloadOutlined,
  SettingOutlined,
} from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import {
  notifyApi,
  NOTIFY_CATEGORIES,
  NOTIFY_CHANNELS,
  type NotifyItem,
  type NotifyPreference,
} from '@/api/notify';
import { useNotifyStream, type NotifyStreamStatus } from '@/hooks/useNotifyStream';
import { t } from '@/i18n';
import { safeNavigate } from '@/utils/safeLink';

/** 分类显示名与颜色 */
const CATEGORY_META: Record<string, { label: string; color: string }> = {
  System: { label: '系统消息', color: 'blue' },
  Business: { label: '业务提醒', color: 'gold' },
  Security: { label: '安全告警', color: 'red' },
  Task: { label: '任务提醒', color: 'purple' },
  Marketing: { label: '营销消息', color: 'cyan' },
};

/** 渠道显示名 */
const CHANNEL_LABEL: Record<string, string> = {
  InApp: '站内通知',
  Mail: '邮件通知',
  Sms: '短信通知',
  AppPush: '移动推送',
};

/** 本地推送设备令牌存储键 */
const PUSH_TOKEN_KEY = 'cube-push-token';

/** 读取或生成浏览器端推送设备标识（仅作设备标识，不代表真实 APNs/FCM 令牌） */
function ensurePushToken(): string {
  let token = localStorage.getItem(PUSH_TOKEN_KEY);
  if (!token) {
    token = `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(PUSH_TOKEN_KEY, token);
  }
  return token;
}

/** 平台识别 */
function detectPlatform(): string {
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  return 'Web';
}

/** 时间显示（后端原样字符串，只做轻量格式化） */
function formatTime(value?: string): string {
  if (!value) return '—';
  const d = dayjs(value);
  return d.isValid() ? d.format('YYYY-MM-DD HH:mm:ss') : value;
}

/** 消息正文预览：消息体可能是 Markdown（日志/周报），列表里去掉标记只留纯文本 */
function notifyPreview(value: string, max = 180): string {
  const text = value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

/** 实时通道状态标签 */
function streamTag(status: NotifyStreamStatus) {
  if (status === 'live') return <Tag color="success">{t('实时通道：已连接')}</Tag>;
  if (status === 'connecting') return <Tag color="processing">{t('实时通道：连接中')}</Tag>;
  if (status === 'polling') return <Tag color="warning">{t('实时通道：轮询兜底')}</Tag>;
  return <Tag>{t('实时通道：未启用')}</Tag>;
}

export default function NotifyCenterPage() {
  const { message, modal } = App.useApp();

  const [category, setCategory] = useState<string>('');
  const [read, setRead] = useState<boolean | undefined>(undefined);
  const [keyword, setKeyword] = useState('');
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<NotifyItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selected, setSelected] = useState<React.Key[]>([]);
  const [prefOpen, setPrefOpen] = useState(false);
  const [prefs, setPrefs] = useState<NotifyPreference[]>([]);
  const [prefLoading, setPrefLoading] = useState(false);
  const [prefSaving, setPrefSaving] = useState(false);
  const [pushToken, setPushToken] = useState(() => localStorage.getItem(PUSH_TOKEN_KEY) ?? '');
  const [pushBusy, setPushBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [start, end] = range ?? [null, null];
      const res = await notifyApi.list({
        pageIndex,
        pageSize,
        category: category || undefined,
        read,
        start: start ? start.format('YYYY-MM-DD HH:mm:ss') : undefined,
        end: end ? end.format('YYYY-MM-DD HH:mm:ss') : undefined,
        key: keyword.trim() || undefined,
      });
      if (res.code !== 0) throw new Error(res.message || t('加载通知失败'));
      setItems(res.data?.items ?? []);
      setTotal(res.data?.totalCount ?? 0);
    } catch (err) {
      setError((err as Error)?.message || t('加载通知失败'));
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [pageIndex, pageSize, category, read, keyword, range]);

  const loadCounts = useCallback(async () => {
    try {
      const [unreadRes, ...perCategory] = await Promise.all([
        notifyApi.count(),
        ...NOTIFY_CATEGORIES.map((c) => notifyApi.list({ pageIndex: 1, pageSize: 1, category: c })),
      ]);
      setUnread(Number(unreadRes?.data?.count ?? 0));
      const next: Record<string, number> = {};
      NOTIFY_CATEGORIES.forEach((c, i) => {
        next[c] = Number(perCategory[i]?.data?.totalCount ?? 0);
      });
      setCounts(next);
    } catch {
      // 计数失败不影响主体列表
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts]);

  // 实时通道：新消息到达时刷新列表与计数（服务端 3s 间隔推送）
  const streamStatus = useNotifyStream({
    onCount: (n) => setUnread(n),
    onNotification: () => {
      void load();
      void loadCounts();
    },
  });

  const refreshAll = () => {
    void load();
    void loadCounts();
  };

  const marks = useMemo(() => items.filter((i) => selected.includes(i.id)), [items, selected]);

  const markRead = async (item: NotifyItem) => {
    const res = await notifyApi.read({ id: item.id, bizId: item.bizId, channel: 'InApp' });
    if (res.code === 0) {
      message.success(t('操作成功'));
      refreshAll();
    } else {
      message.error(res.message || t('操作失败'));
    }
  };

  const markSelectedRead = async () => {
    if (!marks.length) return;
    try {
      await Promise.all(marks.map((item) => notifyApi.read({ id: item.id, bizId: item.bizId, channel: 'InApp' })));
      message.success(t('操作成功'));
      setSelected([]);
      refreshAll();
    } catch (err) {
      message.error((err as Error)?.message || t('操作失败'));
    }
  };

  const readAll = () => {
    modal.confirm({
      title: t('全部已读'),
      content: t('确定将全部通知标记为已读吗？'),
      okText: t('确定'),
      cancelText: t('取消'),
      onOk: async () => {
        const res = await notifyApi.readAll();
        if (res.code === 0) {
          message.success(t('操作成功'));
          refreshAll();
        } else {
          message.error(res.message || t('操作失败'));
        }
      },
    });
  };

  const handleItem = (item: NotifyItem) => {
    let value = '';
    modal.confirm({
      title: t('处理通知'),
      content: (
        <Input.TextArea
          rows={3}
          placeholder={t('请输入处理结果')}
          onChange={(e) => {
            value = e.target.value;
          }}
        />
      ),
      okText: t('提交'),
      cancelText: t('取消'),
      onOk: async () => {
        if (!item.bizId) {
          message.warning(t('该通知不支持处理'));
          return;
        }
        const res = await notifyApi.handle(item.bizId, value || t('已处理'));
        if (res.code === 0) {
          message.success(t('操作成功'));
          refreshAll();
        } else {
          message.error(res.message || t('操作失败'));
        }
      },
    });
  };

  const removeItems = (list: NotifyItem[]) => {
    if (!list.length) return;
    modal.confirm({
      title: t('删除通知'),
      content: t('确定删除选中的 {{count}} 条通知吗？', { count: list.length }),
      okText: t('删除'),
      okButtonProps: { danger: true },
      cancelText: t('取消'),
      onOk: async () => {
        try {
          await Promise.all(list.map((item) => notifyApi.remove(item.id)));
          message.success(t('删除成功'));
          setSelected([]);
          refreshAll();
        } catch (err) {
          message.error((err as Error)?.message || t('删除失败'));
        }
      },
    });
  };

  const openPreferences = async () => {
    setPrefOpen(true);
    setPrefLoading(true);
    try {
      const res = await notifyApi.preferences();
      setPrefs(res.data ?? []);
    } catch {
      setPrefs([]);
    } finally {
      setPrefLoading(false);
    }
  };

  const channelsOf = (cat: string): string[] => {
    const found = prefs.find((p) => p.category?.toLowerCase() === cat.toLowerCase());
    if (!found) return [...NOTIFY_CHANNELS];
    const raw: unknown = found.channels;
    if (Array.isArray(raw)) return raw.map(String);
    if (typeof raw === 'string') return raw.split(',').map((s) => s.trim()).filter(Boolean);
    return [...NOTIFY_CHANNELS];
  };

  const toggleChannel = (cat: string, channel: string, checked: boolean) => {
    setPrefs((prev) =>
      prev.map((p) => {
        if (p.category?.toLowerCase() !== cat.toLowerCase()) return p;
        const current = channelsOf(cat);
        const set = new Set(current);
        if (checked) set.add(channel);
        else set.delete(channel);
        return { ...p, channels: Array.from(set) as unknown as string[] };
      }),
    );
  };

  const savePreferences = async () => {
    setPrefSaving(true);
    try {
      await Promise.all(
        prefs.map((p) => {
          const channels = Array.isArray(p.channels) ? p.channels.join(',') : String(p.channels ?? '');
          return notifyApi.savePreferences(p.category, channels);
        }),
      );
      message.success(t('保存成功'));
      setPrefOpen(false);
    } catch (err) {
      message.error((err as Error)?.message || t('保存失败'));
    } finally {
      setPrefSaving(false);
    }
  };

  const registerDevice = async () => {
    setPushBusy(true);
    try {
      const token = ensurePushToken();
      const res = await notifyApi.registerDevice(token, detectPlatform());
      if (res.code === 0) {
        setPushToken(token);
        message.success(t('设备注册成功'));
      } else {
        message.error(res.message || t('设备注册失败'));
      }
    } catch (err) {
      message.error((err as Error)?.message || t('设备注册失败'));
    } finally {
      setPushBusy(false);
    }
  };

  const unregisterDevice = async () => {
    if (!pushToken) return;
    setPushBusy(true);
    try {
      const res = await notifyApi.unregisterDevice(pushToken);
      if (res.code === 0) {
        message.success(t('设备已注销'));
      } else {
        message.error(res.message || t('设备注销失败'));
      }
    } catch (err) {
      message.error((err as Error)?.message || t('设备注销失败'));
    } finally {
      setPushBusy(false);
    }
  };

  const columns: ColumnsType<NotifyItem> = [
    {
      title: t('消息'),
      dataIndex: 'title',
      key: 'title',
      render: (_, row) => (
        <div className="cube-notify-message">
          <div className="cube-notify-message-title">
            {!row.read && <span className="cube-notice-dot" aria-hidden="true" />}
            <span className={row.read ? '' : 'is-unread'}>{row.title || t('通知')}</span>
            {row.handled && <Tag color="success">{t('已处理')}</Tag>}
          </div>
          {row.content && <div className="cube-notify-message-desc">{notifyPreview(row.content)}</div>}
        </div>
      ),
    },
    {
      title: t('分类'),
      dataIndex: 'category',
      key: 'category',
      width: 120,
      render: (value: string) => {
        const meta = CATEGORY_META[value] ?? { label: value || t('其他'), color: 'default' };
        return <Tag color={meta.color}>{CATEGORY_META[value] ? t(meta.label) : meta.label}</Tag>;
      },
    },
    {
      title: t('时间'),
      dataIndex: 'createTime',
      key: 'createTime',
      width: 190,
      render: (value: string) => formatTime(value),
    },
    {
      title: t('操作'),
      key: '__ops',
      width: 250,
      fixed: 'right',
      render: (_, row) => (
        <Space size={4} wrap>
          {!row.read && (
            <Button type="link" size="small" onClick={() => void markRead(row)}>
              {t('标为已读')}
            </Button>
          )}
          {row.link && (
            <Button type="link" size="small" onClick={() => safeNavigate(row.link)}>
              {t('查看')}
            </Button>
          )}
          {!row.handled && row.shared !== false && (
            <Button type="link" size="small" onClick={() => handleItem(row)}>
              {t('处理')}
            </Button>
          )}
          <Button type="link" size="small" danger onClick={() => removeItems([row])}>
            {t('删除')}
          </Button>
        </Space>
      ),
    },
  ];

  const categories = [
    { key: '', label: t('全部通知'), icon: <BellOutlined /> },
    ...NOTIFY_CATEGORIES.map((c) => ({ key: c, label: t(CATEGORY_META[c].label), icon: undefined })),
  ];

  return (
    <div className="cube-notify-page">
      <Card className="cube-entity-card" size="small" styles={{ body: { paddingTop: 12 } }}>
        <div className="cube-notify-head">
          <div>
            <h2 className="cube-notify-title">{t('通知中心')}</h2>
            <Space size={8} wrap className="cube-notify-sub">
              <Badge count={unread} size="small" overflowCount={99}>
                <span className="cube-notify-unread-label">{t('未读')}</span>
              </Badge>
              <span className="cube-notify-muted">{t('共 {{count}} 条', { count: total })}</span>
              {streamTag(streamStatus)}
            </Space>
          </div>
          <Space wrap>
            <Button icon={<CheckOutlined />} onClick={readAll}>
              {t('全部已读')}
            </Button>
            <Button icon={<SettingOutlined />} onClick={() => void openPreferences()}>
              {t('通知偏好')}
            </Button>
            <Tooltip title={t('刷新')}>
              <Button icon={<ReloadOutlined />} aria-label={t('刷新')} onClick={refreshAll} />
            </Tooltip>
          </Space>
        </div>

        <div className="cube-notify-layout">
          <div className="cube-notify-cats">
            {categories.map((c) => (
              <button
                type="button"
                key={c.key || 'all'}
                className={`cube-notify-cat${category === c.key ? ' is-active' : ''}`}
                onClick={() => {
                  setCategory(c.key);
                  setPageIndex(1);
                }}
              >
                <span>{c.label}</span>
                <span className="cube-notify-cat-count">{c.key ? counts[c.key] ?? 0 : total}</span>
              </button>
            ))}
          </div>

          <div className="cube-notify-main">
            <div className="cube-notify-filters">
              <Input.Search
                allowClear
                placeholder={t('请输入关键字')}
                style={{ width: 220 }}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onSearch={() => {
                  setPageIndex(1);
                  void load();
                }}
              />
              <Segmented
                value={read === undefined ? 'all' : read ? 'read' : 'unread'}
                onChange={(v) => {
                  setRead(v === 'all' ? undefined : v === 'read');
                  setPageIndex(1);
                }}
                options={[
                  { label: t('全部'), value: 'all' },
                  { label: t('未读'), value: 'unread' },
                  { label: t('已读'), value: 'read' },
                ]}
              />
              <DatePicker.RangePicker value={range as never} onChange={(v) => setRange(v as never)} showTime />
              <Button
                onClick={() => {
                  setKeyword('');
                  setRead(undefined);
                  setRange(null);
                  setPageIndex(1);
                }}
              >
                {t('重置')}
              </Button>
            </div>

            {selected.length > 0 && (
              <div className="cube-batch-bar">
                <Space>
                  <Tag color="blue">{t('已选 {{count}} 项', { count: selected.length })}</Tag>
                  <Button size="small" icon={<CheckOutlined />} onClick={() => void markSelectedRead()}>
                    {t('标为已读')}
                  </Button>
                  <Button size="small" danger icon={<DeleteOutlined />} onClick={() => removeItems(marks)}>
                    {t('批量删除')}
                  </Button>
                  <Button size="small" type="link" onClick={() => setSelected([])}>
                    {t('取消选择')}
                  </Button>
                </Space>
              </div>
            )}

            {error ? (
              <Result
                status="error"
                title={t('加载通知失败')}
                subTitle={error}
                extra={
                  <Button type="primary" onClick={() => void load()}>
                    {t('重试')}
                  </Button>
                }
              />
            ) : (
              <Table<NotifyItem>
                rowKey="id"
                size="middle"
                columns={columns}
                dataSource={items}
                loading={loading}
                tableLayout="fixed"
                scroll={{ x: 880 }}
                rowSelection={{ selectedRowKeys: selected, onChange: setSelected }}
                locale={{
                  emptyText: (
                    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('暂无通知')}>
                      <Button type="primary" onClick={() => void load()}>
                        {t('刷新')}
                      </Button>
                    </Empty>
                  ),
                }}
                pagination={false}
              />
            )}

            <div className="cube-notify-pagination">
              <Pagination
                current={pageIndex}
                pageSize={pageSize}
                total={total}
                showSizeChanger
                showTotal={(n) => t('共 {{count}} 条', { count: n })}
                onChange={(p, size) => {
                  setPageIndex(p);
                  setPageSize(size);
                }}
              />
            </div>
          </div>
        </div>
      </Card>

      <Modal
        open={prefOpen}
        title={t('通知偏好')}
        onCancel={() => setPrefOpen(false)}
        onOk={() => void savePreferences()}
        confirmLoading={prefSaving}
        okText={t('保存')}
        cancelText={t('取消')}
        width={640}
      >
        {prefLoading ? (
          <div style={{ textAlign: 'center', padding: 24 }}>
            <Spin />
          </div>
        ) : (
          <div className="cube-notify-pref">
            {prefs.length === 0 && <Alert type="info" message={t('暂无可配置的通知分类')} />}
            <List
              size="small"
              dataSource={prefs}
              renderItem={(p) => (
                <List.Item>
                  <div className="cube-notify-pref-row">
                    <div className="cube-notify-pref-title">
                      {CATEGORY_META[p.category] ? t(CATEGORY_META[p.category].label) : p.category || t('其他')}
                    </div>
                    <div className="cube-notify-pref-channels">
                      {NOTIFY_CHANNELS.map((c) => (
                        <Checkbox
                          key={c}
                          checked={channelsOf(p.category).includes(c)}
                          onChange={(e) => toggleChannel(p.category, c, e.target.checked)}
                        >
                          {t(CHANNEL_LABEL[c])}
                        </Checkbox>
                      ))}
                    </div>
                  </div>
                </List.Item>
              )}
            />
            <div className="cube-notify-device">
              <div className="cube-notify-pref-title">
                <MobileOutlined /> {t('移动推送设备')}
              </div>
              <div className="cube-notify-muted">
                {pushToken
                  ? t('当前设备已注册：{{token}}', { token: `${pushToken.slice(0, 18)}…` })
                  : t('当前设备尚未注册推送')}
              </div>
              <Space>
                <Button size="small" type="primary" loading={pushBusy} onClick={() => void registerDevice()}>
                  {t('注册推送设备')}
                </Button>
                <Button size="small" danger disabled={!pushToken} loading={pushBusy} onClick={() => void unregisterDevice()}>
                  {t('注销推送设备')}
                </Button>
              </Space>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
