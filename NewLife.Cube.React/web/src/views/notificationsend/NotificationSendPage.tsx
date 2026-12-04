/**
 * 通知发送与投递管理（H-06）
 *
 * 端点：`/api/Admin/NotificationSend/*`（Send / Records / Retry / Templates / SaveTemplate / DeleteTemplate）
 * - 发送：收件人范围（全员/系统管理员/指定用户编号）、渠道、分类、级别、模板或直填标题内容
 * - 记录：分页查看投递记录，失败的外部渠道可重试
 * - 模板：查看/保存/删除（存参数表 NotifyTemplate）
 */
import { useCallback, useEffect, useState } from 'react';
import {
  App,
  Button,
  Card,
  Checkbox,
  Col,
  Divider,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { DeleteOutlined, PlusOutlined, ReloadOutlined, SendOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '@/api';
import { t } from '@/i18n';

/** 发送请求体（对齐 NotificationRequest） */
interface NotificationRequest {
  userIds?: number[];
  toAdmins?: boolean;
  all?: boolean;
  category?: string;
  level?: string;
  title?: string;
  content?: string;
  link?: string;
  channels?: string[];
  templateCode?: string;
  scope?: string;
}

/** 投递记录 */
interface NotifyRecord {
  id: number;
  bizId?: string;
  channel?: string;
  userId?: number;
  target?: string;
  title?: string;
  category?: string;
  level?: string;
  status?: number;
  success?: boolean;
  attempts?: number;
  read?: boolean;
  handled?: boolean;
  result?: string;
  createTime?: string;
  sentTime?: string;
}

/** 模板 */
interface NotifyTemplate {
  code: string;
  title?: string;
  content?: string;
  smsContent?: string;
  pushContent?: string;
  link?: string;
  channels?: string;
}

const CHANNELS = ['InApp', 'Mail', 'Sms', 'AppPush'];
const LEVELS = ['Info', 'Success', 'Warning', 'Error', 'Urgent'];
const CATEGORIES = ['System', 'Business', 'Security', 'Task', 'Marketing'];

export interface NotificationSendPageProps {
  /** 实体路径前缀，固定 /Admin/NotificationSend */
  type?: string;
}

export default function NotificationSendPage({ type = '/Admin/NotificationSend' }: NotificationSendPageProps) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm<NotificationRequest>();
  const [sending, setSending] = useState(false);

  const [records, setRecords] = useState<NotifyRecord[]>([]);
  const [recordLoading, setRecordLoading] = useState(false);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [total, setTotal] = useState(0);

  const [templates, setTemplates] = useState<NotifyTemplate[]>([]);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateForm] = Form.useForm<NotifyTemplate>();

  const loadRecords = useCallback(async () => {
    setRecordLoading(true);
    try {
      const res = await api.client.get(`${type}/Records`, { params: { pageIndex, pageSize } });
      const body = res.data as { code?: number; data?: { items?: NotifyRecord[]; totalCount?: number } };
      setRecords(body?.data?.items ?? []);
      setTotal(Number(body?.data?.totalCount ?? 0));
    } catch (err) {
      message.error((err as Error)?.message || t('加载失败'));
    } finally {
      setRecordLoading(false);
    }
  }, [message, pageIndex, pageSize, type]);

  const loadTemplates = useCallback(async () => {
    try {
      const res = await api.client.get(`${type}/Templates`);
      setTemplates((res.data as { data?: NotifyTemplate[] })?.data ?? []);
    } catch {
      setTemplates([]);
    }
  }, [type]);

  useEffect(() => {
    void loadRecords();
  }, [loadRecords]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const send = async () => {
    const values = await form.validateFields();
    const payload: NotificationRequest = {
      ...values,
      userIds: values.userIds ? String(values.userIds as unknown as string).split(',').map((s) => Number(s.trim())).filter((n) => n > 0) : undefined,
      channels: values.channels?.length ? values.channels : ['InApp'],
    };
    setSending(true);
    try {
      const res = await api.client.post(`${type}/Send`, payload);
      const body = res.data as { code?: number; message?: string; data?: { recipients?: number; records?: number } };
      if (body?.code === 0) {
        message.success(
          t('发送成功：收件人 {{recipients}}，记录 {{records}}', {
            recipients: body?.data?.recipients ?? 0,
            records: body?.data?.records ?? 0,
          }),
        );
        void loadRecords();
      } else {
        message.error(body?.message || t('发送失败'));
      }
    } catch (err) {
      message.error((err as Error)?.message || t('发送失败'));
    } finally {
      setSending(false);
    }
  };

  const retry = async (row: NotifyRecord) => {
    try {
      const res = await api.client.post(`${type}/Retry`, null, { params: { id: row.id } });
      const body = res.data as { code?: number; message?: string };
      if (body?.code === 0) {
        message.success(t('已重新排队'));
        void loadRecords();
      } else {
        message.error(body?.message || t('操作失败'));
      }
    } catch (err) {
      message.error((err as Error)?.message || t('操作失败'));
    }
  };

  const saveTemplate = async () => {
    const values = await templateForm.validateFields();
    try {
      const res = await api.client.post(`${type}/SaveTemplate`, values);
      if ((res.data as { code?: number })?.code === 0) {
        message.success(t('保存成功'));
        setTemplateOpen(false);
        void loadTemplates();
      } else {
        message.error((res.data as { message?: string })?.message || t('保存失败'));
      }
    } catch (err) {
      message.error((err as Error)?.message || t('保存失败'));
    }
  };

  const removeTemplate = (tpl: NotifyTemplate) => {
    modal.confirm({
      title: t('删除模板'),
      content: tpl.code,
      okText: t('删除'),
      okButtonProps: { danger: true },
      cancelText: t('取消'),
      onOk: async () => {
        try {
          await api.client.post(`${type}/DeleteTemplate`, null, { params: { code: tpl.code } });
          message.success(t('删除成功'));
          void loadTemplates();
        } catch (err) {
          message.error((err as Error)?.message || t('删除失败'));
        }
      },
    });
  };

  const recordColumns: ColumnsType<NotifyRecord> = [
    { title: 'BizId', dataIndex: 'bizId', key: 'bizId', width: 150, ellipsis: true },
    { title: t('渠道'), dataIndex: 'channel', key: 'channel', width: 90, render: (v: string) => <Tag>{v || '—'}</Tag> },
    { title: t('用户编号'), dataIndex: 'userId', key: 'userId', width: 90 },
    { title: t('标题'), dataIndex: 'title', key: 'title', ellipsis: true },
    {
      title: t('状态'),
      key: 'status',
      width: 110,
      render: (_, row) =>
        row.success === true ? (
          <Tag color="success">{t('成功')}</Tag>
        ) : row.success === false ? (
          <Tag color="error">{t('失败')}</Tag>
        ) : (
          <Tag>{t('待发送')}</Tag>
        ),
    },
    { title: t('尝试'), dataIndex: 'attempts', key: 'attempts', width: 70 },
    {
      title: t('已读/处理'),
      key: 'read',
      width: 110,
      render: (_, row) => (
        <Space size={4}>
          {row.read && <Tag color="blue">{t('已读')}</Tag>}
          {row.handled && <Tag color="green">{t('已处理')}</Tag>}
        </Space>
      ),
    },
    { title: t('时间'), dataIndex: 'createTime', key: 'createTime', width: 170, render: (v: string) => (v ? dayjs(v).format('YYYY-MM-DD HH:mm:ss') : '—') },
    {
      title: t('操作'),
      key: '__ops',
      width: 100,
      render: (_, row) =>
        row.success === false && row.channel !== 'InApp' ? (
          <Button type="link" size="small" onClick={() => void retry(row)}>
            {t('重试')}
          </Button>
        ) : null,
    },
  ];

  const templateColumns: ColumnsType<NotifyTemplate> = [
    { title: t('模板编码'), dataIndex: 'code', key: 'code', width: 180 },
    { title: t('标题'), dataIndex: 'title', key: 'title', ellipsis: true },
    { title: t('渠道'), dataIndex: 'channels', key: 'channels', width: 160 },
    {
      title: t('操作'),
      key: '__ops',
      width: 90,
      render: (_, row) => (
        <Button type="link" size="small" danger icon={<DeleteOutlined />} onClick={() => removeTemplate(row)}>
          {t('删除')}
        </Button>
      ),
    },
  ];

  return (
    <Card className="cube-entity-card" size="small" styles={{ body: { paddingTop: 12 } }}>
      <Tabs
        items={[
          {
            key: 'send',
            label: t('发送通知'),
            children: (
              <Form form={form} layout="vertical" initialValues={{ category: 'Business', level: 'Info', channels: ['InApp'] }}>
                <Row gutter={16}>
                  <Col xs={24} md={8}>
                    <Form.Item name="category" label={t('分类')}>
                      <Select options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={8}>
                    <Form.Item name="level" label={t('级别')}>
                      <Select options={LEVELS.map((c) => ({ value: c, label: c }))} />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={8}>
                    <Form.Item name="templateCode" label={t('模板')}>
                      <Select
                        allowClear
                        options={templates.map((tpl) => ({ value: tpl.code, label: tpl.title ? `${tpl.code} · ${tpl.title}` : tpl.code }))}
                        placeholder={t('可选')}
                      />
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={8}>
                    <Form.Item name="all" label={t('发送范围')} valuePropName="checked">
                      <Checkbox>{t('全部用户（上限 1000）')}</Checkbox>
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={8}>
                    <Form.Item name="toAdmins" valuePropName="checked">
                      <Checkbox>{t('系统管理员')}</Checkbox>
                    </Form.Item>
                  </Col>
                  <Col xs={24} md={8}>
                    <Form.Item name="userIds" label={t('用户编号（逗号分隔）')}>
                      <Input placeholder="1,2,3" />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item name="channels" label={t('渠道')}>
                      <Checkbox.Group options={CHANNELS.map((c) => ({ value: c, label: c }))} />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item name="title" label={t('标题')} rules={[{ required: true, message: t('请输入') }]}>
                      <Input maxLength={100} />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item name="content" label={t('内容')} rules={[{ required: true, message: t('请输入') }]}>
                      <Input.TextArea rows={4} maxLength={2000} showCount />
                    </Form.Item>
                  </Col>
                  <Col span={24}>
                    <Form.Item name="link" label={t('跳转地址')}>
                      <Input placeholder="/Admin/User" />
                    </Form.Item>
                  </Col>
                </Row>
                <Space>
                  <Button type="primary" icon={<SendOutlined />} loading={sending} onClick={() => void send()}>
                    {t('发送')}
                  </Button>
                </Space>
              </Form>
            ),
          },
          {
            key: 'records',
            label: t('投递记录'),
            children: (
              <>
                <div style={{ marginBottom: 8 }}>
                  <Button icon={<ReloadOutlined />} onClick={() => void loadRecords()}>
                    {t('刷新')}
                  </Button>
                </div>
                <Table<NotifyRecord>
                  rowKey="id"
                  size="middle"
                  loading={recordLoading}
                  columns={recordColumns}
                  dataSource={records}
                  scroll={{ x: 'max-content' }}
                  pagination={{
                    current: pageIndex,
                    pageSize,
                    total,
                    showSizeChanger: true,
                    onChange: (p, s) => {
                      setPageIndex(p);
                      setPageSize(s);
                    },
                  }}
                />
              </>
            ),
          },
          {
            key: 'templates',
            label: t('通知模板'),
            children: (
              <>
                <div style={{ marginBottom: 8 }}>
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => {
                      templateForm.resetFields();
                      setTemplateOpen(true);
                    }}
                  >
                    {t('新增模板')}
                  </Button>
                </div>
                <Table<NotifyTemplate>
                  rowKey="code"
                  size="middle"
                  columns={templateColumns}
                  dataSource={templates}
                  pagination={false}
                  scroll={{ x: 'max-content' }}
                />
              </>
            ),
          },
        ]}
      />

      <Modal
        open={templateOpen}
        title={t('保存通知模板')}
        onCancel={() => setTemplateOpen(false)}
        onOk={() => void saveTemplate()}
        okText={t('保存')}
        cancelText={t('取消')}
      >
        <Form form={templateForm} layout="vertical">
          <Form.Item name="code" label={t('模板编码')} rules={[{ required: true, message: t('请输入') }]}>
            <Input />
          </Form.Item>
          <Form.Item name="title" label={t('标题')}>
            <Input />
          </Form.Item>
          <Form.Item name="content" label={t('内容')}>
            <Input.TextArea rows={3} />
          </Form.Item>
          <Form.Item name="channels" label={t('默认渠道（逗号分隔）')}>
            <Input placeholder="InApp,Mail" />
          </Form.Item>
          <Divider style={{ margin: '8px 0' }} />
          <Form.Item name="link" label={t('默认跳转地址')}>
            <Input />
          </Form.Item>
          <Row gutter={8}>
            <Col span={12}>
              <Form.Item name="smsContent" label={t('短信内容')}>
                <Input />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Modal>
    </Card>
  );
}
