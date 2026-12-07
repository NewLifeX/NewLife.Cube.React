/**
 * 租户成员管理页（K-03 / SPA-63，/Admin/TenantUser?tenantId=）
 *
 * 入口：租户列表行「成员」。后端 TenantUserController 强制要求 tenantId，
 * 且对「移除/停用租户管理员」「跨租户写入」「重复绑定」都会返回业务错误，前端原样提示。
 *
 * 相对二代的改进：
 * - 顶部固定展示目标租户，所有请求显式携带 tenantId，切换租户后不会把危险操作落到别的租户；
 * - 新增/编辑用弹窗 + 远程用户模糊选择，角色多选（RoleIds）+ 主角色（RoleId 单选）；
 * - 支持关键字/启用状态筛选、批量启用/停用、批量移除，危险操作二次确认并展示成功数量。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Card, Checkbox, Empty, Form, Input, Modal, Radio, Segmented, Space, Spin, Table, Tag } from 'antd';
import { ArrowLeftOutlined, DeleteOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import PageHeader from '@/components/PageHeader';
import UserSearchSelect from '@/views/list/components/UserSearchSelect';
import {
  createTenantMember,
  deleteTenantMember,
  fetchTenantMembers,
  setTenantMembersEnabled,
  updateTenantMember,
  type TenantMember,
} from '@/api/tenantMembers';
import { api } from '@/api';
import { t } from '@/i18n';
import { resolveApiErrorMessage } from '@/utils/apiError';
import { getFieldValue } from '@/utils/caseInsensitive';

/** 角色下拉数据源（/Admin/TenantUser/meta 的 RoleIds/RoleId 字段 dataSource） */
export interface RoleOption {
  value: number;
  label: string;
}

/**
 * 从 meta 字段中提取 dataSource（可能是对象字典或数组）
 *
 * @param field meta 字段对象
 * @returns 角色选项；无数据源时返回 null
 */
export function extractDataSource(field: unknown): RoleOption[] | null {
  if (!field || typeof field !== 'object') return null;
  const source = getFieldValue(field as Record<string, unknown>, 'dataSource');
  if (!source) return null;
  if (Array.isArray(source)) {
    return source
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const row = item as Record<string, unknown>;
        const value = Number(getFieldValue(row, 'value') ?? getFieldValue(row, 'id') ?? 0);
        const label = String(getFieldValue(row, 'label') ?? getFieldValue(row, 'name') ?? '');
        return value ? { value, label: label || String(value) } : null;
      })
      .filter((item): item is RoleOption => item != null);
  }
  if (typeof source === 'object') {
    return Object.entries(source as Record<string, unknown>).map(([value, label]) => ({
      value: Number(value),
      label: String(label ?? value),
    }));
  }
  return null;
}

/**
 * 从成员行中拆分角色编号（后端 RoleIds 为逗号分隔字符串）
 *
 * @param row 成员行
 * @returns 角色编号数组
 */
export function parseRoleIds(row: TenantMember | null | undefined): number[] {
  const raw = row?.roleIds;
  if (Array.isArray(raw)) return raw.map(Number).filter((v) => v > 0);
  if (typeof raw === 'string') {
    return raw
      .split(/[,;]/)
      .map((s) => Number(s.trim()))
      .filter((v) => v > 0);
  }
  return [];
}

export default function TenantMemberPage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [rows, setRows] = useState<TenantMember[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [enableFilter, setEnableFilter] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [selected, setSelected] = useState<number[]>([]);
  const [acting, setActing] = useState('');

  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [editing, setEditing] = useState<TenantMember | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  /** 从路由参数解析租户编号（后端要求 >0） */
  const resolvedTenantId = useMemo(() => Number(searchParams.get('tenantId') ?? 0), [searchParams]);

  const load = useCallback(async () => {
    if (!resolvedTenantId) {
      setError(t('缺少租户参数，请从租户页进入成员管理'));
      setRows([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const page = await fetchTenantMembers({ tenantId: resolvedTenantId, pageIndex: 1, pageSize: 500 });
      setRows(page.list);
      setSelected([]);
    } catch (err) {
      setError(resolveApiErrorMessage(err, t('加载租户成员失败')));
    } finally {
      setLoading(false);
    }
  }, [resolvedTenantId]);

  // 角色数据源：meta 的 RoleIds/RoleId 字段下发角色缓存字典
  useEffect(() => {
    if (!resolvedTenantId) return;
    api.page
      .getPage('/Admin/TenantUser')
      .then((res) => {
        const meta = res?.data as Record<string, unknown> | undefined;
        const editForm = getFieldValue(meta as Record<string, unknown>, 'editForm') as unknown;
        const fields = Array.isArray(editForm)
          ? editForm
          : ((getFieldValue((editForm ?? {}) as Record<string, unknown>, 'fields') as unknown[] | undefined) ?? []);
        const roleField =
          fields.find((f) => String(getFieldValue(f as Record<string, unknown>, 'name')) === 'RoleIds') ??
          fields.find((f) => String(getFieldValue(f as Record<string, unknown>, 'name')) === 'RoleId');
        setRoles(extractDataSource(roleField) ?? []);
      })
      .catch(() => setRoles([]));
  }, [resolvedTenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 打开新增/编辑弹窗 */
  const openEditor = (row: TenantMember | null) => {
    setEditing(row);
    form.resetFields();
    form.setFieldsValue(
      row
        ? { userId: row.userId, roleIds: parseRoleIds(row), roleId: row.roleId, enable: row.enable !== false }
        : { enable: true, roleIds: [], roleId: undefined },
    );
    setModalOpen(true);
  };

  /** 保存新增/编辑 */
  const handleSave = async () => {
    const values = (await form.validateFields()) as {
      userId?: number;
      roleIds?: number[];
      roleId?: number;
      enable?: boolean;
    };
    setSaving(true);
    try {
      const roleIds = (values.roleIds ?? []).join(',');
      const model: Record<string, unknown> = {
        roleIds,
        roleId: values.roleId ?? values.roleIds?.[0] ?? 0,
        enable: values.enable !== false,
      };
      if (values.userId) model.userId = values.userId;
      if (editing) {
        await updateTenantMember(resolvedTenantId, editing.id, model);
        message.success(t('成员已更新'));
      } else {
        await createTenantMember(resolvedTenantId, model);
        message.success(t('成员已添加'));
      }
      setModalOpen(false);
      void load();
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('保存成员失败')));
    } finally {
      setSaving(false);
    }
  };

  /** 批量启用/停用 */
  const handleToggle = async (enable: boolean) => {
    if (!selected.length) return;
    setActing(enable ? 'enable' : 'disable');
    try {
      await setTenantMembersEnabled(resolvedTenantId, selected, enable);
      message.success(
        enable
          ? t('已启用 {{count}} 名成员', { count: selected.length })
          : t('已停用 {{count}} 名成员', { count: selected.length }),
      );
      void load();
    } catch (err) {
      message.error(resolveApiErrorMessage(err, enable ? t('批量启用失败') : t('批量停用失败')));
    } finally {
      setActing('');
    }
  };

  /** 移除单个成员 */
  const handleDelete = (row: TenantMember) => {
    modal.confirm({
      title: t('移除成员'),
      content: t('确定将「{{name}}」移出当前租户吗？', { name: row.userName || `#${row.userId ?? ''}` }),
      okText: t('移除'),
      okButtonProps: { danger: true },
      cancelText: t('取消'),
      onOk: async () => {
        try {
          await deleteTenantMember(resolvedTenantId, row.id);
          message.success(t('成员已移除'));
          void load();
        } catch (err) {
          message.error(resolveApiErrorMessage(err, t('移除成员失败')));
        }
      },
    });
  };

  /** 批量移除 */
  const handleDeleteSelected = () => {
    if (!selected.length) return;
    modal.confirm({
      title: t('批量移除成员'),
      content: t('确定移除选中的 {{count}} 名成员吗？', { count: selected.length }),
      okText: t('移除'),
      okButtonProps: { danger: true },
      cancelText: t('取消'),
      onOk: async () => {
        setActing('delete');
        try {
          // 后端逐条删除，任一行是租户管理员会整体拒绝；失败时展示后端消息并刷新真实状态
          for (const id of selected) await deleteTenantMember(resolvedTenantId, id);
          message.success(t('已移除 {{count}} 名成员', { count: selected.length }));
          void load();
        } catch (err) {
          message.error(resolveApiErrorMessage(err, t('批量移除失败')));
          void load();
        } finally {
          setActing('');
        }
      },
    });
  };

  const filtered = useMemo(() => {
    const key = keyword.trim().toLowerCase();
    return rows.filter((r) => {
      if (enableFilter === 'enabled' && r.enable === false) return false;
      if (enableFilter === 'disabled' && r.enable !== false) return false;
      if (!key) return true;
      return (
        (r.userName ?? '').toLowerCase().includes(key) ||
        String(r.userId ?? '').includes(key) ||
        (r.roleNames ?? '').toLowerCase().includes(key)
      );
    });
  }, [rows, keyword, enableFilter]);

  const header = (
    <PageHeader
      title={t('租户成员')}
      description={t('租户编号：{{id}}', { id: resolvedTenantId })}
      extra={
        <Space>
          <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/Admin/Tenant')}>
            {t('返回租户列表')}
          </Button>
          <Button icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
            {t('刷新')}
          </Button>
          <Button type="primary" icon={<PlusOutlined />} disabled={!resolvedTenantId} onClick={() => openEditor(null)}>
            {t('添加成员')}
          </Button>
        </Space>
      }
    />
  );

  return (
    <div>
      {header}
      <Card size="small">
        {error ? (
          <Empty description={error}>
            <Button onClick={() => void load()}>{t('重试')}</Button>
          </Empty>
        ) : (
          <>
            <Space wrap style={{ marginBottom: 12 }}>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder={t('按账号、用户编号或角色筛选')}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                style={{ width: 280 }}
              />
              <Segmented
                value={enableFilter}
                onChange={(v) => setEnableFilter(v as typeof enableFilter)}
                options={[
                  { label: t('全部'), value: 'all' },
                  { label: t('已启用'), value: 'enabled' },
                  { label: t('已停用'), value: 'disabled' },
                ]}
              />
              <Button disabled={!selected.length} loading={acting === 'enable'} onClick={() => void handleToggle(true)}>
                {t('批量启用')}
              </Button>
              <Button disabled={!selected.length} loading={acting === 'disable'} onClick={() => void handleToggle(false)}>
                {t('批量停用')}
              </Button>
              <Button
                danger
                icon={<DeleteOutlined />}
                disabled={!selected.length}
                loading={acting === 'delete'}
                onClick={handleDeleteSelected}
              >
                {t('批量移除')}
              </Button>
            </Space>
            {selected.length > 0 && (
              <Alert
                type="info"
                showIcon
                style={{ marginBottom: 12 }}
                title={t('已选择 {{count}} 名成员', { count: selected.length })}
                action={
                  <Button size="small" type="link" onClick={() => setSelected([])}>
                    {t('取消选择')}
                  </Button>
                }
              />
            )}
            <Spin spinning={loading}>
              <Table<TenantMember>
                rowKey="id"
                size="medium"
                dataSource={filtered}
                pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (n) => t('共 {{count}} 项', { count: n }) }}
                scroll={{ x: 'max-content' }}
                locale={{ emptyText: t('暂无成员') }}
                rowSelection={{
                  selectedRowKeys: selected,
                  onChange: (keys) => setSelected(keys.map(Number)),
                }}
                columns={[
                  {
                    title: t('用户'),
                    key: 'userName',
                    render: (_, row) => row.userName || (row.userId ? `#${row.userId}` : '-'),
                  },
                  { title: t('用户编号'), dataIndex: 'userId', width: 100 },
                  {
                    title: t('角色'),
                    key: 'roleNames',
                    render: (_, row) => {
                      const names = (row.roleNames ?? '').split(/[,;]/).filter(Boolean);
                      return names.length ? (
                        <>
                          {names.map((n) => (
                            <Tag key={n} color="blue" style={{ marginInlineEnd: 4 }}>
                              {n}
                            </Tag>
                          ))}
                        </>
                      ) : (
                        '-'
                      );
                    },
                  },
                  {
                    title: t('状态'),
                    key: 'enable',
                    width: 100,
                    render: (_, row) =>
                      row.enable === false ? (
                        <Tag color="default">{t('已停用')}</Tag>
                      ) : (
                        <Tag color="success">{t('已启用')}</Tag>
                      ),
                  },
                  { title: t('加入时间'), dataIndex: 'createTime', width: 200, render: (v?: string) => v || '-' },
                  {
                    title: t('操作'),
                    key: 'ops',
                    width: 160,
                    render: (_, row) => (
                      <Space size={4}>
                        <Button size="small" onClick={() => openEditor(row)}>
                          {t('编辑')}
                        </Button>
                        <Button size="small" danger onClick={() => handleDelete(row)}>
                          {t('移除')}
                        </Button>
                      </Space>
                    ),
                  },
                ]}
              />
            </Spin>
          </>
        )}
      </Card>

      <Modal
        open={modalOpen}
        title={editing ? t('编辑成员') : t('添加成员')}
        okText={t('保存')}
        cancelText={t('取消')}
        confirmLoading={saving}
        onOk={() => void handleSave()}
        onCancel={() => setModalOpen(false)}
        destroyOnHidden
      >
        <Form form={form} layout="vertical">
          <Form.Item label={t('用户')} name="userId" rules={editing ? [] : [{ required: true, message: t('请选择用户') }]}>
            {/* 编辑时不允许换人（后端同样拒绝修改租户管理员的用户与租户） */}
            <UserSearchSelect disabled={!!editing} placeholder={t('请输入用户名')} />
          </Form.Item>
          <Form.Item label={t('角色')} name="roleIds">
            <Checkbox.Group
              options={roles.map((r) => ({ label: r.label, value: r.value }))}
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 8 }}
            />
          </Form.Item>
          <Form.Item label={t('主角色')} name="roleId">
            <Radio.Group>
              <Space direction="vertical">
                {roles.map((r) => (
                  <Radio key={r.value} value={r.value}>
                    {r.label}
                  </Radio>
                ))}
              </Space>
            </Radio.Group>
          </Form.Item>
          <Form.Item label={t('启用')} name="enable" valuePropName="checked">
            <Checkbox />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
