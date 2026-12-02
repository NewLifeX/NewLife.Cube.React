/**
 * 值集配置弹窗
 *
 * 仅手工定义（source=MANUAL）可配置：
 * - ENUM：维护名值对（值 / 显示文本 / 排序 / 启用）
 * - LIST：维护外部数据源（地址 / 方法 / 分页 / 路径）与搜索字段、表格列
 *
 * 后端接口：`GET {type}/GetConfig?id=`、`POST {type}/SaveConfig`（子表全量替换）。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { App, Button, Empty, Input, InputNumber, Modal, Select, Space, Spin, Switch, Table } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { api } from '@/api';
import { t } from '@/i18n';
import {
  buildEnumSavePayload,
  buildListSavePayload,
  newEnumItem,
  newSearchField,
  newTableColumn,
  normalizeConfig,
  type LovConfig,
  type LovEnumItem,
  type LovListConfig,
  type LovSearchField,
  type LovTableColumn,
} from './lovLogic';

export interface LovConfigModalProps {
  /** 是否可见 */
  open: boolean;
  /** 值集管理接口前缀，如 '/Admin/Lov' */
  type: string;
  /** 值集编码（主键） */
  lovCode: string;
  /** 关闭回调 */
  onClose: () => void;
  /** 保存成功回调 */
  onSaved?: () => void;
}

export default function LovConfigModal({ open, type, lovCode, onClose, onSaved }: LovConfigModalProps) {
  const { message } = App.useApp();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<LovConfig | null>(null);
  const [enumItems, setEnumItems] = useState<LovEnumItem[]>([]);
  const [listConfig, setListConfig] = useState<LovListConfig>({
    method: 'GET',
  });
  const [searchFields, setSearchFields] = useState<LovSearchField[]>([]);
  const [tableColumns, setTableColumns] = useState<LovTableColumn[]>([]);

  const load = useCallback(async () => {
    if (!lovCode) return;
    setLoading(true);
    try {
      const res = await api.client.get(`${type}/GetConfig`, {
        params: { id: lovCode },
      });
      const data = normalizeConfig(res.data?.data);
      setConfig(data);
      setEnumItems(data.enumItems ?? []);
      setListConfig(data.listConfig ?? { method: 'GET' });
      setSearchFields(data.searchFields ?? []);
      setTableColumns(data.tableColumns ?? []);
    } catch {
      message.error(t('加载值集配置失败'));
      setConfig(null);
    } finally {
      setLoading(false);
    }
  }, [lovCode, type, message]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  /** 更新枚举值行 */
  const patchEnum = (index: number, patch: Partial<LovEnumItem>) => {
    setEnumItems((list) => list.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  };
  const patchSearch = (index: number, patch: Partial<LovSearchField>) => {
    setSearchFields((list) => list.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  };
  const patchColumn = (index: number, patch: Partial<LovTableColumn>) => {
    setTableColumns((list) => list.map((e, i) => (i === index ? { ...e, ...patch } : e)));
  };

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      const payload =
        config.type === 'ENUM'
          ? buildEnumSavePayload(config.lovCode, enumItems)
          : buildListSavePayload(config.lovCode, listConfig, searchFields, tableColumns);
      await api.client.post(`${type}/SaveConfig`, payload);
      message.success(t('配置已保存'));
      onSaved?.();
      onClose();
    } catch {
      message.error(t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const enumColumns = useMemo(
    () => [
      {
        title: t('值'),
        dataIndex: 'value',
        render: (_: unknown, row: LovEnumItem, index: number) => (
          <Input aria-label={t('值')} value={row.value} onChange={(e) => patchEnum(index, { value: e.target.value })} />
        ),
      },
      {
        title: t('显示文本'),
        dataIndex: 'label',
        render: (_: unknown, row: LovEnumItem, index: number) => (
          <Input
            aria-label={t('显示文本')}
            value={row.label}
            onChange={(e) => patchEnum(index, { label: e.target.value })}
          />
        ),
      },
      {
        title: t('排序'),
        dataIndex: 'sort',
        width: 100,
        render: (_: unknown, row: LovEnumItem, index: number) => (
          <InputNumber
            aria-label={t('排序')}
            value={row.sort}
            onChange={(v) => patchEnum(index, { sort: Number(v ?? 0) })}
          />
        ),
      },
      {
        title: t('启用'),
        dataIndex: 'enabled',
        width: 90,
        render: (_: unknown, row: LovEnumItem, index: number) => (
          <Switch checked={row.enabled} onChange={(v) => patchEnum(index, { enabled: v })} />
        ),
      },
      {
        title: t('操作'),
        width: 70,
        render: (_: unknown, __: LovEnumItem, index: number) => (
          <Button
            danger
            type="text"
            icon={<DeleteOutlined />}
            aria-label={t('删除')}
            onClick={() => setEnumItems((list) => list.filter((_, i) => i !== index))}
          />
        ),
      },
    ],
    [],
  );

  const listField = (label: string, key: keyof LovListConfig, placeholder = '') => (
    <div className="cube-form-item">
      <label style={{ display: 'block', marginBottom: 4 }}>{label}</label>
      {key === 'pageable' || key === 'proxyRequest' ? (
        <Switch checked={listConfig[key] === true} onChange={(v) => setListConfig((c) => ({ ...c, [key]: v }))} />
      ) : key === 'method' ? (
        <Select
          value={listConfig.method || 'GET'}
          style={{ width: '100%' }}
          options={[
            { value: 'GET', label: 'GET' },
            { value: 'POST', label: 'POST' },
          ]}
          onChange={(v) => setListConfig((c) => ({ ...c, method: v }))}
        />
      ) : (
        <Input
          value={(listConfig[key] as string) ?? ''}
          placeholder={placeholder}
          onChange={(e) => setListConfig((c) => ({ ...c, [key]: e.target.value }))}
        />
      )}
    </div>
  );

  return (
    <Modal
      title={`${t('值集配置')} - ${lovCode}`}
      open={open}
      width={960}
      onCancel={onClose}
      destroyOnHidden
      footer={[
        <Button key="cancel" onClick={onClose}>
          {t('取消')}
        </Button>,
        <Button key="save" type="primary" loading={saving} disabled={!config} onClick={() => void handleSave()}>
          {t('保存配置')}
        </Button>,
      ]}
    >
      <Spin spinning={loading}>
        {!config ? (
          <Empty description={t('暂无数据')} />
        ) : config.type === 'ENUM' ? (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Table
              size="small"
              rowKey={(_, index) => String(index)}
              pagination={false}
              dataSource={enumItems}
              columns={enumColumns}
              locale={{ emptyText: t('暂无数据') }}
            />
            <Button
              type="dashed"
              icon={<PlusOutlined />}
              onClick={() => setEnumItems((list) => [...list, newEnumItem(list.length + 1)])}
            >
              {t('新增')}
            </Button>
          </Space>
        ) : (
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(3, 1fr)',
                gap: 12,
              }}
            >
              {listField(t('请求地址'), 'requestUrl', 'https://example.com/api/items')}
              {listField(t('请求方法'), 'method')}
              {listField(t('分页取数'), 'pageable')}
              {listField(t('数据路径'), 'dataPath', 'data')}
              {listField(t('总数路径'), 'totalPath', 'total')}
              {listField(t('代理请求'), 'proxyRequest')}
              {listField(t('页码字段'), 'pageNumField', 'pageIndex')}
              {listField(t('每页字段'), 'pageSizeField', 'pageSize')}
              {listField(t('固定参数'), 'fixedParams', '{"type":"x"}')}
            </div>

            <div>
              <div style={{ fontWeight: 600, margin: '8px 0' }}>{t('搜索字段')}</div>
              <Table
                size="small"
                rowKey={(_, index) => String(index)}
                pagination={false}
                dataSource={searchFields}
                locale={{ emptyText: t('暂无数据') }}
                columns={[
                  {
                    title: t('字段名'),
                    render: (_: unknown, row: LovSearchField, index: number) => (
                      <Input value={row.field} onChange={(e) => patchSearch(index, { field: e.target.value })} />
                    ),
                  },
                  {
                    title: t('标题'),
                    render: (_: unknown, row: LovSearchField, index: number) => (
                      <Input value={row.title} onChange={(e) => patchSearch(index, { title: e.target.value })} />
                    ),
                  },
                  {
                    title: t('组件类型'),
                    width: 150,
                    render: (_: unknown, row: LovSearchField, index: number) => (
                      <Select
                        value={row.componentType}
                        style={{ width: '100%' }}
                        options={['input', 'select', 'date', 'daterange', 'number'].map((v) => ({
                          value: v,
                          label: v,
                        }))}
                        onChange={(v) => patchSearch(index, { componentType: v })}
                      />
                    ),
                  },
                  {
                    title: t('参数位置'),
                    width: 110,
                    render: (_: unknown, row: LovSearchField, index: number) => (
                      <Select
                        value={row.paramType}
                        style={{ width: '100%' }}
                        options={['BODY', 'QUERY', 'PATH'].map((v) => ({
                          value: v,
                          label: v,
                        }))}
                        onChange={(v) => patchSearch(index, { paramType: v })}
                      />
                    ),
                  },
                  {
                    title: t('必填'),
                    width: 70,
                    render: (_: unknown, row: LovSearchField, index: number) => (
                      <Switch checked={row.required} onChange={(v) => patchSearch(index, { required: v })} />
                    ),
                  },
                  {
                    title: t('操作'),
                    width: 60,
                    render: (_: unknown, __: LovSearchField, index: number) => (
                      <Button
                        danger
                        type="text"
                        icon={<DeleteOutlined />}
                        aria-label={t('删除')}
                        onClick={() => setSearchFields((list) => list.filter((_, i) => i !== index))}
                      />
                    ),
                  },
                ]}
              />
              <Button
                type="dashed"
                icon={<PlusOutlined />}
                style={{ marginTop: 8 }}
                onClick={() => setSearchFields((list) => [...list, newSearchField(list.length + 1)])}
              >
                {t('新增')}
              </Button>
            </div>

            <div>
              <div style={{ fontWeight: 600, margin: '8px 0' }}>{t('表格列')}</div>
              <Table
                size="small"
                rowKey={(_, index) => String(index)}
                pagination={false}
                dataSource={tableColumns}
                locale={{ emptyText: t('暂无数据') }}
                columns={[
                  {
                    title: t('字段名'),
                    render: (_: unknown, row: LovTableColumn, index: number) => (
                      <Input value={row.field} onChange={(e) => patchColumn(index, { field: e.target.value })} />
                    ),
                  },
                  {
                    title: t('标题'),
                    render: (_: unknown, row: LovTableColumn, index: number) => (
                      <Input value={row.title} onChange={(e) => patchColumn(index, { title: e.target.value })} />
                    ),
                  },
                  {
                    title: t('列宽'),
                    width: 100,
                    render: (_: unknown, row: LovTableColumn, index: number) => (
                      <InputNumber
                        value={row.width}
                        onChange={(v) =>
                          patchColumn(index, {
                            width: v == null ? undefined : Number(v),
                          })
                        }
                      />
                    ),
                  },
                  {
                    title: t('对齐'),
                    width: 110,
                    render: (_: unknown, row: LovTableColumn, index: number) => (
                      <Select
                        value={row.align ?? 'left'}
                        style={{ width: '100%' }}
                        options={['left', 'center', 'right'].map((v) => ({
                          value: v,
                          label: v,
                        }))}
                        onChange={(v) => patchColumn(index, { align: v })}
                      />
                    ),
                  },
                  {
                    title: t('可排序'),
                    width: 70,
                    render: (_: unknown, row: LovTableColumn, index: number) => (
                      <Switch checked={row.sortable} onChange={(v) => patchColumn(index, { sortable: v })} />
                    ),
                  },
                  {
                    title: t('操作'),
                    width: 60,
                    render: (_: unknown, __: LovTableColumn, index: number) => (
                      <Button
                        danger
                        type="text"
                        icon={<DeleteOutlined />}
                        aria-label={t('删除')}
                        onClick={() => setTableColumns((list) => list.filter((_, i) => i !== index))}
                      />
                    ),
                  },
                ]}
              />
              <Button
                type="dashed"
                icon={<PlusOutlined />}
                style={{ marginTop: 8 }}
                onClick={() => setTableColumns((list) => [...list, newTableColumn(list.length + 1)])}
              >
                {t('新增')}
              </Button>
            </div>
          </Space>
        )}
      </Spin>
    </Modal>
  );
}
