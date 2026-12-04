/**
 * 批量操作条（C-10）
 *
 * 勾选行后显示：已选数量、批量启用/停用（实体含 Enable 字段时）、批量删除、取消选择。
 * 批量启停调用后端统一动作 `POST {type}/enableSelect|disableSelect`（keys 逗号分隔）；
 * 实体无 Enable 字段时后端返回业务错误，前端提示不破坏页面。
 */
import { App, Button, Popconfirm, Space, Tag } from 'antd';
import { CheckCircleOutlined, CloseCircleOutlined, DeleteOutlined } from '@ant-design/icons';
import { api } from '@/api';
import { t } from '@/i18n';

export interface BatchBarProps {
  /** 已选数量 */
  count: number;
  /** 实体路径前缀（如 /Admin/User） */
  type: string;
  /** 是否可编辑（批量启停需要修改权限） */
  canEdit?: boolean;
  /** 是否可删除 */
  canDelete?: boolean;
  /** 已选主键 */
  selectedKeys: React.Key[];
  /** 取消选择 */
  onClear: () => void;
  /** 批量删除 */
  onDelete: () => void;
  /** 操作成功后刷新 */
  onDone?: () => void;
}

export default function BatchBar({
  count,
  type,
  canEdit = true,
  canDelete = true,
  selectedKeys,
  onClear,
  onDelete,
  onDone,
}: BatchBarProps) {
  const { message } = App.useApp();
  if (count <= 0) return null;

  const setEnable = async (enable: boolean) => {
    const keys = selectedKeys.map(String).join(',');
    try {
      const res = await api.client.post(`${type}/${enable ? 'enableSelect' : 'disableSelect'}`, null, {
        params: { keys },
      });
      const body = res.data as { code?: number; message?: string } | undefined;
      if (typeof body?.code === 'number' && body.code !== 0) {
        message.error(body.message || t('操作失败'));
        return;
      }
      message.success(body?.message || t('操作成功'));
      onDone?.();
    } catch (err) {
      // 实体无 Enable 字段/无权限等业务错误统一提示，不抛到页面
      message.error((err as Error)?.message || t('操作失败'));
    }
  };

  return (
    <div className="cube-batch-bar" role="region" aria-label={t('批量操作')}>
      <Space size={12} wrap>
        <Tag color="blue" className="cube-batch-count">
          {t('已选 {{count}} 项', { count })}
        </Tag>
        {canEdit && (
          <>
            <Button size="small" icon={<CheckCircleOutlined />} onClick={() => void setEnable(true)}>
              {t('批量启用')}
            </Button>
            <Button size="small" icon={<CloseCircleOutlined />} onClick={() => void setEnable(false)}>
              {t('批量停用')}
            </Button>
          </>
        )}
        {canDelete && (
          <Popconfirm
            title={t('确定删除选中的 {{count}} 条数据吗？', { count })}
            okText={t('删除')}
            okButtonProps={{ danger: true }}
            cancelText={t('取消')}
            onConfirm={onDelete}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>
              {t('删除选中 ({{count}})', { count })}
            </Button>
          </Popconfirm>
        )}
        <Button size="small" type="link" onClick={onClear}>
          {t('取消选择')}
        </Button>
      </Space>
    </div>
  );
}
