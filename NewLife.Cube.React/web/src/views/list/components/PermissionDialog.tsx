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
 *
 * 受限模式的判定口径（实测后端）：响应里没有 `owned`，可授予集合就是预过滤后的 `flags`；
 * 快捷操作一律以当前 `grantedMap` 为基线合并，**绝不整体替换为空**，否则会把
 * 系统管理员授予的权限位一并清掉。
 */
import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Modal, Space, Table, Typography } from 'antd';
import { api } from '@/api';
import { t } from '@/i18n';
import {
  PERMISSION_ALL,
  applyRestrictedGrant,
  buildQuickGranted,
  collectSubtreeIds,
  flattenPermissionTree,
  isRestrictedFlag,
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
    // 换角色时先清空上一角色的树与勾选，避免半秒内看到旧数据或误存到新角色
    setTree([]);
    setGrantedMap({});
    setRestricted(false);
    api.client
      .get('/Admin/Role/PermissionTree', { params: { roleId } })
      .then((res) => {
        // api.client 为原始 axios（不解包），后端返回 { code, data: { role, restricted, tree } }
        // 实测：restricted 是 JSON 布尔；tree 节点只有 id/name/displayName/flags/granted/children（没有 owned）
        const body = res.data as { data?: { tree?: PermissionNode[]; restricted?: unknown } };
        const data = body?.data?.tree ?? [];
        setTree(data);
        setRestricted(isRestrictedFlag(body?.data?.restricted));
        // 扁平化收集已授权位；展开键保持空（默认折叠仅显示一级菜单）。
        // ⚠️ 受限模式也必须保留完整 granted：保存会被后端按「只改自己拥有的位」处理，
        // 前端一旦提前裁剪，会把系统管理员授予的位从保存串里丢掉（下次保存即被清除）。
        const map: Record<number, number> = {};
        const walk = (nodes: PermissionNode[]) => {
          for (const n of nodes) {
            if (n.granted) map[n.id] = n.granted;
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

  /**
   * 将一次快捷操作的「目标授权位」应用到一个菜单条目
   *
   * 统一口径：受限模式只改 flags 内的位，flags 外的位原样保留；非受限模式整体覆盖。
   *
   * @param current 当前已授权位
   * @param target 目标位（受限模式已按基线合并）
   * @param emptyAsDelete 目标为 0 时是否删除条目
   * @returns 新授权位（0 表示删除）
   */
  const mergeEntry = (current: number, target: number, emptyAsDelete: boolean): number => {
    if (restricted) return target;
    return emptyAsDelete && !target ? 0 : target;
  };

  /** 快捷设置：只读=查看(1)、全部=全部权限位(0xFFFFFFFF)、无权限=0。父级级联到当前+所有子孙，叶子仅自身 */
  const handleQuick = (row: PermissionNode, mode: QuickMode) => {
    setGrantedMap((prev) => {
      const copy = { ...prev };
      const granted = buildQuickGranted(tree, row.id, mode, restricted, prev);
      for (const id of collectSubtreeIds(tree, row.id)) {
        // 未出现在结果里 = 该菜单无可授予位（受限）或非受限清空 → 保持原值/删除
        const target = granted[id] ?? (restricted ? (prev[id] ?? 0) : 0);
        const next = mergeEntry(prev[id] ?? 0, target, mode === 'none');
        if (next) copy[id] = next;
        else delete copy[id];
      }
      return copy;
    });
  };

  /**
   * 整菜单快捷操作（SPA-49r）：对全部菜单做「全部权限 / 只读权限 / 清空权限」
   *
   * 受限模式以现有 grantedMap 为基线逐菜单合并，绝不清空整体——
   * flags 之外的位（系统管理员授予的）必须原样保留。
   *
   * @param mode 快捷模式
   */
  const handleGlobal = (mode: QuickMode) => {
    setGrantedMap((prev) => {
      const next: Record<number, number> = { ...prev };
      for (const node of flattenPermissionTree(tree)) {
        const current = prev[node.id] ?? 0;
        if (restricted) {
          const merged = applyRestrictedGrant(node, current, mode);
          if (merged) next[node.id] = merged;
          else delete next[node.id];
          continue;
        }
        if (mode === 'all') next[node.id] = PERMISSION_ALL;
        else if (mode === 'readonly') next[node.id] = 1;
        else delete next[node.id];
      }
      return next;
    });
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
    /** 子树上已授予 / 可授予的位数，给父级行一个「还没配全」的直观提示 */
    const subtreeSummary = (row: PermissionNode) => {
      let granted = 0;
      let total = 0;
      for (const id of collectSubtreeIds(tree, row.id)) {
        const node = flattenPermissionTree(tree).find((n) => n.id === id);
        if (!node) continue;
        const current = grantedMap[node.id] ?? 0;
        for (const f of node.flags ?? []) {
          total += 1;
          if ((current & f.value) === f.value) granted += 1;
        }
      }
      return { granted, total };
    };

    /** 操作权限单元格：父级行显示 只读/全部/无权限 级联快捷；叶子行渲染全部权限位复选框 + 单行快捷 */
    const renderPerm = (_: unknown, row: PermissionNode) => {
      const quick = (
        <Space size={6}>
          <a onClick={() => handleQuick(row, 'readonly')}>{t('只读')}</a>
          <a onClick={() => handleQuick(row, 'all')}>{t('全部')}</a>
          <a onClick={() => handleQuick(row, 'none')}>{t('无权限')}</a>
        </Space>
      );
      // 父级行（含子菜单）：提供「只读/全部/无权限」级联快捷，一次授完该节点及其所有子菜单。
      // 与 ACE 一致，批量授权放在每个父级菜单上，不必再逐层点到叶子。
      if (row.children?.length) {
        const summary = subtreeSummary(row);
        return (
          <Space size={12} wrap>
            <Typography.Text type="secondary" style={{ fontSize: 12, fontVariantNumeric: 'tabular-nums' }}>
              {summary.granted}/{summary.total}
            </Typography.Text>
            {quick}
          </Space>
        );
      }
      if (!row.flags?.length) return <span className="cube-perm-na">-</span>;
      // 受限模式后端已把 flags 预过滤成「当前用户拥有的位」，这些位全部可勾选；
      // 不再需要（也不能）用不存在的 owned 做二次禁用，否则所有复选框都会变灰。
      return (
        <Space size={12} wrap>
          <Space size={8}>
            {row.flags.map((f) => (
              <Checkbox
                key={f.value}
                checked={((grantedMap[row.id] ?? 0) & f.value) === f.value}
                onChange={() => toggle(row.id, f.value)}
              >
                {f.name}
              </Checkbox>
            ))}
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
      {/* 整菜单快捷操作（SPA-49r）：全部 / 只读 / 清空一次到位，不必逐行勾选。
          受限模式下三项都可用，但只会作用于自己拥有的权限位（以现有授权为基线合并）。 */}
      <Space size={8} wrap style={{ marginBottom: 12 }}>
        <Button size="small" onClick={() => handleGlobal('all')} data-testid="perm-grant-all">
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
          description={t('当前账号是租户管理员，「全部/只读/清空」只改动你拥有的权限位，系统管理员授予的其它权限位保持原样。')}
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
