/**
 * 值集管理页（/Admin/Lov）
 *
 * 后端 `LovController` 管理后台手工创建的“名值定义”（Parameter 承载），
 * 通用实体页无法使用：`/Admin/Lov/meta` 被 `Meta(lovCode)` 服务接口占用，
 * 取不到字段元数据，新增/编辑弹窗会是空表单。因此本页按 LovController 的
 * REST 契约独立实现（列表 / 新增 / 编辑 / 删除 / 枚举值与列表配置编辑）。
 *
 * 代码声明的值集（枚举 / [LovList]）不落库，只读展示（source=AUTO）。
 */
import { useCallback, useEffect, useState } from 'react';
import { App, Button, Card, Empty, Form, Input, Modal, Popconfirm, Select, Space, Switch, Table, Tag } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { api } from '@/api';
import { t } from '@/i18n';
import LovConfigModal from './LovConfigModal';
import { buildDefPayload, normalizeLovCode, stripLovPrefix, type LovDef, type LovType } from './lovLogic';

export interface LovPageProps {
  /** 值集管理接口前缀，如 '/Admin/Lov' */
  type: string;
}

interface LovDefFormState {
  type: LovType;
  lovCode: string;
  name: string;
  valueField: string;
  labelField: string;
  enabled: boolean;
  remark: string;
}

const EMPTY_FORM: LovDefFormState = {
  type: 'ENUM',
  lovCode: '',
  name: '',
  valueField: 'id',
  labelField: 'name',
  enabled: true,
  remark: '',
};

export default function LovPage({ type }: LovPageProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm<LovDefFormState>();
  const formType = Form.useWatch('type', form) ?? 'ENUM';

  const [rows, setRows] = useState<LovDef[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [keyword, setKeyword] = useState('');
  const [typeFilter, setTypeFilter] = useState<string | undefined>();

  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<LovDef | null>(null);
  const [saving, setSaving] = useState(false);
  const [configCode, setConfigCode] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.client.get(type, {
        params: {
          pageIndex,
          pageSize,
          Q: keyword || undefined,
          type: typeFilter || undefined,
        },
      });
      const body = res.data ?? {};
      setRows(Array.isArray(body.data) ? (body.data as LovDef[]) : []);
      setTotal(Number(body.page?.totalCount ?? 0));
    } catch {
      message.error(t('加载值集失败'));
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [type, pageIndex, pageSize, keyword, typeFilter, message]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 打开新增弹窗 */
  const openAdd = () => {
    setEditing(null);
    form.setFieldsValue(EMPTY_FORM);
    setEditOpen(true);
  };

  /** 打开编辑弹窗（编码去掉前缀后编辑，提交时按类型重新补齐） */
  const openEdit = (row: LovDef) => {
    setEditing(row);
    form.setFieldsValue({
      type: row.type,
      lovCode: stripLovPrefix(row.lovCode),
      name: row.name ?? '',
      valueField: row.valueField ?? 'id',
      labelField: row.labelField ?? 'name',
      enabled: row.enabled !== false,
      remark: row.remark ?? '',
    });
    setEditOpen(true);
  };

  /** 保存定义（新增后若是列表型，自动打开配置弹窗） */
  const handleSave = async () => {
    const values = await form.validateFields();
    const payload = buildDefPayload({
      type: values.type,
      lovCode: values.lovCode,
      name: values.name,
      valueField: values.valueField,
      labelField: values.labelField,
      enabled: values.enabled,
      remark: values.remark,
    });
    setSaving(true);
    try {
      let createdCode = '';
      if (editing) {
        payload.id = editing.id;
        await api.client.put(`${type}/${encodeURIComponent(editing.id)}`, payload);
        message.success(t('保存成功'));
      } else {
        const res = await api.client.post(type, payload);
        createdCode = String(res.data?.data?.id ?? payload.lovCode);
        message.success(t('新增成功'));
      }
      setEditOpen(false);
      await load();
      if (!editing && values.type === 'LIST' && createdCode) {
        setConfigCode(createdCode);
      }
    } catch {
      message.error(t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  /** 删除定义 */
  const handleDelete = async (row: LovDef) => {
    try {
      await api.client.delete(`${type}/${encodeURIComponent(row.id)}`);
      message.success(t('删除成功'));
      // 删掉当前页最后一条时回退一页，避免停留在空页
      if (rows.length === 1 && pageIndex > 1) setPageIndex(pageIndex - 1);
      else await load();
    } catch {
      message.error(t('删除失败'));
    }
  };

  const columns = [
    {
      title: t('值集编码'),
      dataIndex: 'lovCode',
      render: (_: unknown, row: LovDef) => (
        <Space>
          <Tag color={row.type === 'ENUM' ? 'blue' : 'green'}>{row.type}</Tag>
          <code>{row.lovCode}</code>
        </Space>
      ),
    },
    { title: t('名称'), dataIndex: 'name' },
    {
      title: t('值集来源'),
      dataIndex: 'source',
      width: 110,
      render: (_: unknown, row: LovDef) => (
        <Tag color={row.source === 'AUTO' ? 'default' : 'processing'}>
          {row.source === 'AUTO' ? t('代码声明') : t('手工定义')}
        </Tag>
      ),
    },
    {
      title: t('状态'),
      dataIndex: 'enabled',
      width: 90,
      render: (value: boolean) => (
        <Tag color={value === false ? 'red' : 'green'}>{value === false ? t('禁用') : t('启用')}</Tag>
      ),
    },
    { title: t('备注'), dataIndex: 'remark' },
    { title: t('更新时间'), dataIndex: 'updateTime', width: 170 },
    {
      title: t('操作'),
      width: 240,
      render: (_: unknown, row: LovDef) => {
        const manual = row.source !== 'AUTO';
        return (
          <Space>
            <Button type="link" size="small" disabled={!manual} onClick={() => openEdit(row)}>
              {t('编辑')}
            </Button>
            <Button
              type="link"
              size="small"
              disabled={!manual}
              title={manual ? undefined : t('仅手工定义可配置')}
              onClick={() => setConfigCode(row.lovCode)}
            >
              {row.type === 'ENUM' ? t('枚举值') : t('列表配置')}
            </Button>
            <Popconfirm
              title={t('删除值集 {{code}}？', { code: row.lovCode })}
              onConfirm={() => void handleDelete(row)}
              disabled={!manual}
            >
              <Button type="link" size="small" danger disabled={!manual}>
                {t('删除')}
              </Button>
            </Popconfirm>
          </Space>
        );
      },
    },
  ];

  return (
    <Card
      size="small"
      className="cube-entity-card"
      title={t('值集管理')}
      extra={
        <Space>
          <Button icon={<ReloadOutlined />} onClick={() => void load()}>
            {t('刷新')}
          </Button>
          <Button type="primary" onClick={openAdd}>
            {t('新增')}
          </Button>
        </Space>
      }
    >
      <Space wrap style={{ marginBottom: 12 }}>
        <Input.Search
          allowClear
          placeholder={`${t('值集编码')} / ${t('名称')}`}
          style={{ width: 260 }}
          onSearch={(v) => {
            setKeyword(v.trim());
            setPageIndex(1);
          }}
        />
        <Select
          allowClear
          placeholder={t('值集类型')}
          style={{ width: 140 }}
          value={typeFilter}
          options={[
            { value: 'ENUM', label: t('枚举值') },
            { value: 'LIST', label: t('列表配置') },
          ]}
          onChange={(v) => {
            setTypeFilter(v);
            setPageIndex(1);
          }}
        />
      </Space>

      <Table
        size="small"
        rowKey={(row) => row.id}
        loading={loading}
        dataSource={rows}
        columns={columns}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: <Empty description={t('暂无数据')} /> }}
        pagination={{
          current: pageIndex,
          pageSize,
          total,
          showSizeChanger: true,
          pageSizeOptions: [10, 20, 50, 100],
          showTotal: (count) => t('共 {{count}} 条', { count }),
          onChange: (page, size) => {
            setPageIndex(page);
            setPageSize(size);
          },
        }}
      />

      <Modal
        title={editing ? t('编辑') : t('新增值集')}
        open={editOpen}
        onCancel={() => setEditOpen(false)}
        onOk={() => void handleSave()}
        confirmLoading={saving}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={EMPTY_FORM}>
          <Form.Item label={t('值集类型')} name="type" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'ENUM', label: t('枚举值') },
                { value: 'LIST', label: t('列表配置') },
              ]}
              onChange={() => {
                // 切换类型时清理已输入编码，避免前缀与类型冲突（后端强校验）
                const code = form.getFieldValue('lovCode') as string | undefined;
                if (code) form.setFieldValue('lovCode', stripLovPrefix(code));
              }}
            />
          </Form.Item>
          <Form.Item
            label={t('值集编码')}
            name="lovCode"
            rules={[{ required: true, message: t('请填写值集编码') }]}
            extra={`${t('编码前缀')}: ${normalizeLovCode(formType, 'Xxx')}`}
          >
            <Input placeholder={formType === 'ENUM' ? 'OrderStatus' : 'Department'} />
          </Form.Item>
          <Form.Item label={t('名称')} name="name">
            <Input />
          </Form.Item>
          {formType === 'LIST' && (
            <Space style={{ width: '100%' }} size="middle">
              <Form.Item label={t('值字段')} name="valueField">
                <Input placeholder="id" />
              </Form.Item>
              <Form.Item label={t('显示字段')} name="labelField">
                <Input placeholder="name" />
              </Form.Item>
            </Space>
          )}
          <Form.Item label={t('启用')} name="enabled" valuePropName="checked">
            <Switch />
          </Form.Item>
          <Form.Item label={t('备注')} name="remark">
            <Input.TextArea rows={2} />
          </Form.Item>
        </Form>
      </Modal>

      <LovConfigModal
        open={!!configCode}
        type={type}
        lovCode={configCode}
        onClose={() => setConfigCode('')}
        onSaved={() => void load()}
      />
    </Card>
  );
}
