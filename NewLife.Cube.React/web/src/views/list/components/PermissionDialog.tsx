/**
 * 角色权限配置弹窗（对齐 MVC 角色编辑页的「授权」树形表格）
 *
 * 后端 /Admin/Role/PermissionTree 返回菜单树（每项含可用权限位 flags 与当前角色已授权位 granted），
 * 前端树形 Table 逐行配置操作权限（对齐 MVC 授权表格：叶子行渲染全部权限位复选框，父级行提供
 * 只读/全部/无权限级联快捷），默认仅展开一级菜单，避免表单拉长。
 * 保存时收集为 "id#flag,id#flag" 权限字符串（与后端 Role.LoadPermission 解析格式一致）提交保存。
 *
 * SPA-49r：弹窗顶部提供「全部权限 / 只读权限 / 清空权限」整菜单快捷操作；
 * 后端返回 `restricted=true`（租户管理员）时只能改动自己拥有的权限位，并给出说明。
 */
import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Modal, Space, Table, Tooltip, Typography } from 'antd';
import { api } from '@/api';
import { t } from '@/i18n';
import {
  buildQuickGranted,
  collectSubtreeIds,
  editableFlags,
  flattenPermissionTree,
  serializePermissions,
  type PermissionNode,
  type QuickMode,
} from '@/views/list/utils/permission';

interface PermissionDialogProps {
  open: boolean;
  roleId?: number;
  roleName?: string;
  onClose: () => void;
  onSaved?: () => void;
}

export default function PermissionDialog({ open, roleId, roleName, onClose, onSaved }: PermissionDialogProps) {
  const { message } = App.useApp();
  const [tree, setTree] = useState<PermissionNode[]>([]);
  const [grantedMap, setGrantedMap] = useState<Record<number, number>>({});
  /** 展开键（受控）。默认折叠：仅显示一级菜单，点击展开箭头查看子级 */
  const [expandedKeys, setExpandedKeys] = useState<React.Key[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  /** 受限模式（租户管理员）：后端返回 restricted=true 时只能改动自己拥有的权限位（SPA-49r） */
  const [restricted, setRestricted] = useState(false);

  // 打开时加载权限树
  useEffect(() => {
    if (!open || !roleId) return;
    setLoading(true);
    api.client
      .get('/Admin/Role/PermissionTree', { params: { roleId } })
      .then((res) => {
        // api.client 为原始 axios（不解包），后端返回 { code, data: { role, restricted, tree } }
        const body = res.data as { data?: { tree?: PermissionNode[]; restricted?: boolean } };
        const data = body?.data?.tree ?? [];
        setTree(data);
        setRestricted(body?.data?.restricted === true);
        // 扁平化收集已授权位；展开键保持空（默认折叠仅显示一级菜单）。
        // 受限模式只保留自己拥有的权限位，避免越权位被带到保存串里
        const map: Record<number, number> = {};
        const restrict = body?.data?.restricted === true;
        const walk = (nodes: PermissionNode[]) => {
          for (const n of nodes) {
            const owned = restrict ? (n.owned ?? 0) : -1;
            const granted = restrict ? (n.granted ?? 0) & (owned | 0) : (n.granted ?? 0);
            if (granted) map[n.id] = granted;
            if (n.children?.length) walk(n.children);
          }
        };
        walk(data);
        setGrantedMap(map);
        setExpandedKeys([]);
      })
      .catch(() => message.error(t('加载权限树失败')))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, roleId]);

  /** 勾选/取消单个权限位 */
  const toggle = (id: number, flag: number) => {
    setGrantedMap((prev) => {
      const cur = prev[id] ?? 0;
      const next = cur & flag ? cur & ~flag : cur | flag;
      const copy = { ...prev };
      if (next) copy[id] = next;
      else delete copy[id];
      return copy;
    });
  };

  /** 快捷设置：只读=查看(1)、全部=全部权限位(0xFFFFFFFF)、无权限=0。父级级联到当前+所有子孙，叶子仅自身 */
  const handleQuick = (row: PermissionNode, mode: QuickMode) => {
    const granted = buildQuickGranted(tree, row.id, mode, restricted);
    const ids = Object.keys(granted).map(Number);
    setGrantedMap((prev) => {
      const copy = { ...prev };
      if (mode === 'none') {
        // 清空只作用于当前菜单子树；受限模式下同样只清自己拥有的位（非自有位本就不在字典里）
        for (const id of collectSubtreeIds(tree, row.id)) delete copy[id];
      } else {
        Object.assign(copy, granted);
      }
      return copy;
    });
    // 受限模式下「全部/只读」可能因没有对应权限位而什么都不做，给出明确提示而不是静默
    if (restricted && mode !== 'none' && ids.length === 0) message.info(t('受限模式下没有可授予的权限位'));
  };

  /**
   * 整菜单快捷操作（SPA-49r）：对全部菜单做「全部权限 / 只读权限 / 清空权限」
   *
   * @param mode 快捷模式
   */
  const handleGlobal = (mode: QuickMode) => {
    const nodes = flattenPermissionTree(tree);
    if (mode === 'none') {
      setGrantedMap({});
      return;
    }
    const next: Record<number, number> = {};
    for (const node of nodes) {
      if (mode === 'all') {
        const owned = restricted ? (node.owned ?? 0) : 0xffffffff;
        if (owned) next[node.id] = owned;
        continue;
      }
      // 只读：仅在该菜单支持「查看」时授予查看位
      const flags = editableFlags(node, restricted);
      if (flags.includes(1) || (!restricted && (node.flags ?? []).length === 0)) next[node.id] = 1;
    }
    setGrantedMap(next);
  };

  const handleSave = async () => {
    if (!roleId) return;
    setSaving(true);
    try {
      const permission = serializePermissions(grantedMap);
      await api.client.post('/Admin/Role/SavePermission', { roleId, permission });
      message.success(t('权限保存成功'));
      onSaved?.();
      onClose();
    } catch {
      message.error(t('权限保存失败'));
    } finally {
      setSaving(false);
    }
  };

  const columns = useMemo(() => {
    /** 操作权限单元格：父级行显示 只读/全部/无权限 级联快捷；叶子行渲染全部权限位复选框 + 单行快捷 */
    const renderPerm = (_: unknown, row: PermissionNode) => {
      const quick = (
        <Space size={6}>
          <a onClick={() => handleQuick(row, 'readonly')}>{t('只读')}</a>
          <a onClick={() => handleQuick(row, 'all')}>{t('全部')}</a>
          <a onClick={() => handleQuick(row, 'none')}>{t('无权限')}</a>
        </Space>
      );
      // 父级行（含子菜单）：仅提供级联快捷，避免表单拉长
      if (row.children?.length) return quick;
      if (!row.flags?.length) return <span className="cube-perm-na">-</span>;
      const editable = editableFlags(row, restricted);
      return (
        <Space size={12} wrap>
          <Space size={8}>
            {row.flags.map((f) => {
              // 受限模式：非自有权限位禁用并说明原因，避免用户勾了却保存不进去
              const locked = restricted && !editable.includes(f.value);
              const box = (
                <Checkbox
                  key={f.value}
                  checked={((grantedMap[row.id] ?? 0) & f.value) === f.value}
                  disabled={locked}
                  onChange={() => toggle(row.id, f.value)}
                >
                  {f.name}
                </Checkbox>
              );
              return locked ? (
                <Tooltip key={f.value} title={t('租户管理员只能授予自己拥有的权限')}>
                  <span>{box}</span>
                </Tooltip>
              ) : (
                box
              );
            })}
          </Space>
          {quick}
        </Space>
      );
    };

    return [
      {
        title: t('菜单'),
        key: 'menu',
        render: (_: unknown, row: PermissionNode) => (
          <Space size={8}>
            <Typography.Text strong>{row.displayName || row.name}</Typography.Text>
            {row.displayName && <Typography.Text type="secondary">{row.name}</Typography.Text>}
          </Space>
        ),
      },
      {
        title: t('操作权限'),
        key: 'permission',
        render: renderPerm,
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grantedMap, tree, restricted]);

  return (
    <Modal
      open={open}
      title={t('角色权限') + (roleName ? ` - ${roleName}` : '')}
      width={820}
      onCancel={onClose}
      onOk={handleSave}
      confirmLoading={saving}
      okText={t('保存')}
      cancelText={t('取消')}
      destroyOnHidden
    >
      {/* 整菜单快捷操作（SPA-49r）：全部 / 只读 / 清空一次到位，不必逐行勾选 */}
      <Space size={8} wrap style={{ marginBottom: 12 }}>
        <Button size="small" disabled={restricted} onClick={() => handleGlobal('all')} data-testid="perm-grant-all">
          {t('全部权限')}
        </Button>
        <Button size="small" onClick={() => handleGlobal('readonly')} data-testid="perm-grant-read">
          {t('只读权限')}
        </Button>
        <Button size="small" danger onClick={() => handleGlobal('none')} data-testid="perm-clear">
          {t('清空权限')}
        </Button>
      </Space>
      {restricted && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          data-testid="perm-restricted"
          title={t('受限模式：只能授予自己拥有的权限位')}
          description={t('当前账号是租户管理员，系统管理员授予的其它权限位会保持原样。')}
        />
      )}
      <Table<PermissionNode>
        rowKey="id"
        columns={columns}
        dataSource={tree}
        loading={loading}
        size="small"
        pagination={false}
        expandable={{ expandedRowKeys: expandedKeys, onExpandedRowsChange: (keys) => setExpandedKeys(keys as React.Key[]) }}
      />
    </Modal>
  );
}
