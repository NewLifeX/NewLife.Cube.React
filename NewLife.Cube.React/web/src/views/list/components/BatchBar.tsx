/**
 * 批量操作条（C-10）
 *
 * 勾选行后显示：已选数量、批量启用/停用（实体含布尔 Enable 字段且有修改权限时）、批量删除、取消选择。
 * 批量启停调用后端统一动作 `POST {type}/enableSelect|disableSelect`（keys 逗号分隔）；
 * 成功由页面回调清空勾选并刷新列表，失败优先展示后端 message。
 */
import { useState } from 'react';
import { App, Button, Popconfirm, Space, Tag } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, DeleteOutlined } from '@ant-design/icons';
import { api } from '@/api';
import { t } from '@/i18n';

export interface BatchBarProps {
  /** 已选数量 */
  count: number;
  /** 实体路径前缀（如 /Admin/User） */
  type: string;
  /** 实体是否存在布尔 Enable 字段（决定是否显示批量启停） */
  hasEnable?: boolean;
  /** 是否可编辑（批量启停需要修改权限） */
  canEdit?: boolean;
  /** 页面是否只读（只读控制器不提供批量启停） */
  readOnly?: boolean;
  /** 是否可删除 */
  canDelete?: boolean;
  /** 已选主键 */
  selectedKeys: React.Key[];
  /** 取消选择 */
  onClear: () => void;
  /** 批量删除 */
  onDelete: () => void | Promise<void>;
  /** 操作成功且已确认后回调（通常清空勾选并刷新列表） */
  onDone?: () => void;
}

export default function BatchBar({
  count,
  type,
  hasEnable = false,
  canEdit = true,
  readOnly = false,
  canDelete = true,
  selectedKeys,
  onClear,
  onDelete,
  onDone,
}: BatchBarProps) {
  const { message, modal } = App.useApp();
  const [pending, setPending] = useState<'enable' | 'disable' | 'delete' | null>(null);
  if (count <= 0) return null;

  // 批量启停只在实体确有布尔 Enable 字段、且具备修改权限的非只读页面出现
  const showEnable = hasEnable && canEdit && !readOnly;

  const setEnable = async (enable: boolean) => {
    if (pending) return;
    const title = enable ? t('批量启用') : t('批量停用');
    const content = t('确定{{action}}选中的 {{count}} 条数据吗？', { action: title, count });
    const ok = await modal.confirm({
      title,
      content,
      okText: t('确定'),
      cancelText: t('取消'),
    });
    if (!ok) return;

    const keys = selectedKeys.map(String).join(',');
    setPending(enable ? 'enable' : 'disable');
    try {
      const res = await api.client.post(`${type}/${enable ? 'enableSelect' : 'disableSelect'}`, null, {
        params: { keys },
      });
      const body = res.data as { code?: number; message?: string } | undefined;
      if (typeof body?.code === 'number' && body.code !== 0) {
        message.error(body.message || (enable ? t('启用失败') : t('停用失败')));
        return;
      }
      message.success(body?.message || t('操作成功'));
      onDone?.();
    } catch (err) {
      // 实体无 Enable 字段/无权限等业务错误：优先后端 message，其次异常消息
      const msg = (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data?.message;
      message.error(msg || (err as Error)?.message || (enable ? t('启用失败') : t('停用失败')));
    } finally {
      setPending(null);
    }
  };

  const removeSelected = async () => {
    if (pending) return;
    setPending('delete');
    try {
      await onDelete?.();
    } finally {
      setPending(null);
    }
  };

  const busy = pending != null;

  return (
    <div className="cube-batch-bar" role="region" aria-label={t('批量操作')}>
      <Space size={12} wrap>
        <Tag color="blue" className="cube-batch-count">
          {t('已选 {{count}} 项', { count })}
        </Tag>
        {showEnable && (
          <>
            <Button
              size="small"
              icon={<CheckCircleOutlined />}
              loading={pending === 'enable'}
              disabled={busy && pending !== 'enable'}
              onClick={() => void setEnable(true)}
            >
              {t('批量启用')}
            </Button>
            <Button
              size="small"
              icon={<CloseCircleOutlined />}
              loading={pending === 'disable'}
              disabled={busy && pending !== 'disable'}
              onClick={() => void setEnable(false)}
            >
              {t('批量停用')}
            </Button>
          </>
        )}
        {canDelete && (
          <Popconfirm
            title={t('确定删除选中的 {{count}} 条数据吗？', { count })}
            okText={t('删除')}
            cancelText={t('取消')}
            onConfirm={removeSelected}
            okButtonProps={{ danger: true, loading: pending === 'delete' }}
            cancelButtonProps={{ disabled: busy }}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              loading={pending === 'delete'}
              disabled={busy && pending !== 'delete'}
            >
              {t('删除选中 ({{count}})', { count })}
            </Button>
          </Popconfirm>
        )}
        <Button size="small" type="link" disabled={busy} onClick={onClear}>
          {t('取消选择')}
        </Button>
      </Space>
    </div>
  );
}
