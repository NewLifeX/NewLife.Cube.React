/**
 * 角色权限工作区（/Admin/Role 静态路由接管）。
 *
 * 左侧：角色列表（关键字搜索、分页、选择、新建/编辑/删除，沿用既有 /Admin/Role 实体接口）；
 * 右侧：当前角色的权限矩阵（列 = 所有节点 flags 并集、行 = 先序树、整树/父级快捷、
 * 全部展开/收起、数据范围只读展示、草稿/恢复/保存/失败重试）。
 *
 * - 角色 CRUD 复用 usePageStore('/Admin/Role') 的元数据、权限判定与 add/update/remove；
 *   表单弹窗仍用 FormDialog（不修改 DefaultEntity / EntityListPage / 表单实现）。
 * - 权限读取与保存沿用 /Admin/Role/PermissionTree、/Admin/Role/SavePermission，无新接口。
 * - 旧 PermissionDialog 保留给非角色或兼容入口；快捷授权合并口径与它共用 permission.ts。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Empty, Input, Popconfirm, Space, Spin } from 'antd';
import {
  ArrowDownOutlined,
  ArrowRightOutlined,
  DeleteOutlined,
  EditOutlined,
  LockOutlined,
  PlusOutlined,
  ReloadOutlined,
  SearchOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useLocation } from 'react-router-dom';
import PageHeader from '@/components/PageHeader';
import { usePageStore } from '@/hooks/usePageStore';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { resolveMenuRemark, resolveMenuTitle, useMenuStore } from '@/stores/menu';
import FormDialog from '@/views/form/FormDialog';
import DetailDialog from '@/views/form/DetailDialog';
import { t } from '@/i18n';
import { getValueByKey } from '@/utils/url';
import { toFieldMeta } from '@/types/field';
import { useRoleWorkspace } from './useRoleWorkspace';
import { confirmDiscardChanges } from './roleConfirm';
import { roleT } from './roleMessages';
import {
  extractDataScopeOptions,
  mergeDataScopeOptions,
  resolveDataScopeValue,
  roleIdOf,
  toRoleSummary,
} from './roleLogic';
import './role.css';

const ROLE_API = '/Admin/Role';
/** 新角色业务默认值：普通角色 + 默认数据范围 + 排序/扩展数值列（与后端 CLR 默认值一致） */
const ROLE_CREATE_DEFAULTS: Record<string, unknown> = {
  Type: 2,
  DataScope: -1,
  Sort: 0,
  Ex1: 0,
  Ex2: 0,
  Ex3: 0,
};
const ROLE_PAGE_SIZE = 50;
const SCOPE_MESSAGE_KEYS = [
  'rolePage.scope.0',
  'rolePage.scope.1',
  'rolePage.scope.2',
  'rolePage.scope.3',
  'rolePage.scope.4',
] as const;

interface RoleDialogState {
  open: boolean;
  mode: 'add' | 'edit';
  row?: Record<string, unknown> | null;
}

export default function RolePage() {
  const { message, modal } = App.useApp();
  const location = useLocation();
  const store = usePageStore(ROLE_API);

  const tableData = store((s) => s.tableData);
  const storeLoading = store((s) => s.loading);
  const formLoading = store((s) => s.formLoading);
  const pagination = store((s) => s.pagination);
  const pageSetting = store((s) => s.pageSetting);
  const searchFields = store((s) => s.searchFields);
  const addFields = store((s) => s.addFields);
  const editFields = store((s) => s.editFields);
  const detailFields = store((s) => s.detailFields);
  const pkField = store((s) => s.pkField);
  const canAddStore = store((s) => s.canAdd);
  const canEditStore = store((s) => s.canEdit);
  const canDeleteStore = store((s) => s.canDelete);

  const flatMenus = useMenuStore((s) => s.flatMenus);
  const pageTitle = useMemo(
    () =>
      resolveMenuTitle(
        flatMenus,
        location.pathname,
        decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || ''),
      ) || t('角色权限'),
    [flatMenus, location.pathname],
  );
  const pageRemark = useMemo(() => resolveMenuRemark(flatMenus, location.pathname), [flatMenus, location.pathname]);

  // 只读页/无更新权限：权限矩阵可看不可改，且不出现保存按钮
  const readOnlyPage = pageSetting?.isReadOnly === true;
  const [metaReady, setMetaReady] = useState(false);
  const canAddRole = canAddStore && !readOnlyPage;
  const canEditRole = canEditStore && !readOnlyPage;
  const canDeleteRole = canDeleteStore && !readOnlyPage;
  const canEditPermissions = canEditRole && metaReady;

  const [keyword, setKeyword] = useState('');
  const queryRef = useRef<Record<string, unknown>>({});
  const listRevision = useRef(0);
  const [listBusy, setListBusy] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [selectedRow, setSelectedRow] = useState<Record<string, unknown> | null>(null);
  const [dialog, setDialog] = useState<RoleDialogState>({ open: false, mode: 'add', row: null });
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailRow, setDetailRow] = useState<Record<string, unknown> | null>(null);

  /** 刷新角色列表（沿用 store 的 loadData，错误写进内联可重试状态） */
  const refreshList = useCallback(
    async (params?: Record<string, unknown>) => {
      if (params) queryRef.current = params;
      const revision = ++listRevision.current;
      setListBusy(true);
      try {
        await store.getState().loadData(queryRef.current);
        if (revision === listRevision.current) setListError(null);
      } catch (err) {
        if (revision === listRevision.current) {
          setListError((err as Error)?.message || roleT('rolePage.loadListFailed'));
        }
      } finally {
        if (revision === listRevision.current) setListBusy(false);
      }
    },
    [store],
  );

  /** 首次加载：取 /Admin/Role 元数据与列表；元数据失败可重试，不渲染空表单 */
  const bootstrap = useCallback(async () => {
    const revision = ++listRevision.current;
    setListBusy(true);
    setListError(null);
    try {
      const state = store.getState();
      state.setPagination(1, ROLE_PAGE_SIZE);
      await state.loadFields();
      if (revision !== listRevision.current) return;
      setMetaReady(true);
      await state.loadData(queryRef.current);
      if (revision === listRevision.current) setListError(null);
    } catch (err) {
      if (revision === listRevision.current) {
        setListError((err as Error)?.message || roleT('rolePage.loadListFailed'));
      }
    } finally {
      if (revision === listRevision.current) setListBusy(false);
    }
  }, [store]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const retryList = useCallback(() => {
    if (!metaReady) {
      void bootstrap();
      return;
    }
    void refreshList();
  }, [bootstrap, metaReady, refreshList]);

  // 列表刷新后：保持当前选中角色并同步最新行摘要；没有选中时自动选第一个
  useEffect(() => {
    if (!tableData.length) return;
    if (selectedId === null) {
      const first = tableData[0];
      const firstId = roleIdOf(first);
      if (firstId) {
        setSelectedId(firstId);
        setSelectedRow(first);
      }
      return;
    }
    const hit = tableData.find((row) => roleIdOf(row) === selectedId);
    if (hit) setSelectedRow(hit);
  }, [tableData, selectedId]);

  const confirmDiscard = useCallback(() => confirmDiscardChanges(modal), [modal]);
  const notify = useMemo(
    () => ({
      success: (text: string) => message.success(text),
      error: (text: string) => message.error(text),
    }),
    [message],
  );
  const handlePermissionSaved = useCallback(() => {
    // 只刷新列表（更新侧栏权限计数），不重载权限树，保存后的草稿基线由 hook 自己维护
    void refreshList();
  }, [refreshList]);

  const workspace = useRoleWorkspace({
    roleId: selectedId,
    canEdit: canEditPermissions,
    notify,
    onSaved: handlePermissionSaved,
  });

  // 路由离开/浏览器刷新有未保存修改时确认
  useUnsavedChanges(workspace.dirty);

  const selectors = useMemo(
    () =>
      tableData.map((row) => ({
        row,
        id: roleIdOf(row),
        summary: toRoleSummary(row),
      })),
    [tableData],
  );
  const summary = useMemo(() => toRoleSummary(selectedRow), [selectedRow]);

  // 数据范围：选项优先用后端 /meta (DataScope.dataSource) 标签，缺档回退本地五档词条
  const dataScopeOptions = useMemo(() => {
    const remote = extractDataScopeOptions(searchFields.map((field) => toFieldMeta(field.field)));
    return mergeDataScopeOptions(remote, (value) => {
      const key = SCOPE_MESSAGE_KEYS[value];
      return key ? roleT(key) : String(value);
    });
  }, [searchFields]);
  const dataScopeValue = useMemo(
    () =>
      resolveDataScopeValue(
        selectedRow ? getValueByKey(selectedRow, 'DataScope') : undefined,
        dataScopeOptions,
      ),
    [selectedRow, dataScopeOptions],
  );

  const pageCount = Math.max(
    1,
    Math.ceil((pagination?.totalCount ?? 0) / (pagination?.pageSize || ROLE_PAGE_SIZE)),
  );
  const currentPage = pagination?.pageIndex ?? 1;
  const totalCount = pagination?.totalCount ?? tableData.length;
  const listBusyNow = listBusy || storeLoading;

  /** 选择角色：有未保存权限草稿时先确认是否放弃；取消保持当前角色与草稿 */
  const handleSelectRole = async (row: Record<string, unknown>) => {
    const id = roleIdOf(row);
    if (!id || id === selectedId) return;
    if (workspace.dirty) {
      const discard = await confirmDiscard();
      if (!discard) return;
    }
    setSelectedId(id);
    setSelectedRow(row);
  };

  const handleSearch = () => {
    const q = keyword.trim();
    store.getState().setPagination(1, ROLE_PAGE_SIZE);
    void refreshList(q ? { q } : {});
  };

  const handleReset = () => {
    setKeyword('');
    store.getState().setPagination(1, ROLE_PAGE_SIZE);
    void refreshList({});
  };

  const goPage = (page: number) => {
    if (page < 1 || page > pageCount || page === currentPage) return;
    store.getState().setPagination(page);
    void refreshList();
  };

  const openCreate = () => {
    if (!canAddRole || !addFields.length) return;
    setDialog({ open: true, mode: 'add', row: null });
  };

  const openEditSelected = () => {
    if (!selectedRow) return;
    if (canEditRole) {
      setDialog({ open: true, mode: 'edit', row: selectedRow });
    } else {
      // 无更新权限走只读详情
      setDetailRow(selectedRow);
      setDetailOpen(true);
    }
  };

  const closeDialog = () => setDialog({ open: false, mode: 'add', row: null });

  const handleFormSubmit = async (data: Record<string, unknown>) => {
    const mode = dialog.mode;
    try {
      let createdId = 0;
      if (mode === 'edit') {
        await store.getState().update(data);
        message.success(t('更新成功'));
      } else {
        const res = await store.getState().add(data);
        const created = res?.data && typeof res.data === 'object' ? (res.data as Record<string, unknown>) : undefined;
        createdId = roleIdOf(created);
        message.success(t('新增成功'));
      }
      closeDialog();
      await refreshList();
      if (mode === 'add' && createdId) {
        const hit = store.getState().tableData.find((row) => roleIdOf(row) === createdId);
        // 当前角色有未保存权限草稿时不自动切走，避免丢草稿
        if (hit && (!workspace.dirty || selectedId === null)) {
          setSelectedId(createdId);
          setSelectedRow(hit);
        }
      }
    } catch (err) {
      // 失败保留弹窗与输入；业务错误提示由 api-core 弹出，这里兜底
      message.error((err as Error)?.message || t('保存失败'));
    }
  };

  const handleDeleteSelected = async () => {
    const row = selectedRow;
    const id = row ? roleIdOf(row) : 0;
    if (!row || !id || !canDeleteRole) return;
    const wasSelected = selectedId === id;
    try {
      await store.getState().remove(String(id));
      message.success(t('删除成功'));
      await refreshList();
      if (wasSelected) {
        const remaining = store.getState().tableData.filter((item) => roleIdOf(item) !== id);
        const next = remaining[0] ?? null;
        setSelectedId(next ? roleIdOf(next) : null);
        setSelectedRow(next);
      }
    } catch (err) {
      message.error((err as Error)?.message || t('删除失败'));
    }
  };

  const roleTag = !selectedRow
    ? ''
    : summary.isSystem
      ? roleT('rolePage.system')
      : summary.type === 3
        ? roleT('rolePage.type.tenant')
        : summary.type === 2
          ? roleT('rolePage.type.ordinary')
          : '';
  const showDisabledTag = !!selectedRow && !summary.isSystem && !summary.enabled;
  const hasBranches = workspace.matrix.rows.some((row) => row.isBranch);
  const showBranchColumn = hasBranches && workspace.canEdit;
  const editFieldsForDialog = editFields.length ? editFields : addFields;
  const formFields = dialog.mode === 'edit' ? editFieldsForDialog : addFields;
  const detailFieldsForDialog = detailFields.length
    ? detailFields
    : editFieldsForDialog.length
      ? editFieldsForDialog
      : addFields;

  return (
    <>
      <PageHeader
        title={pageTitle}
        remark={pageRemark}
        description={roleT('rolePage.total', { count: totalCount })}
      />
      <div className="role-workspace" data-testid="role-workspace">
        <aside className="role-sidebar" aria-label={roleT('rolePage.roleListLabel')}>
          <header className="role-list-head">
            <strong>{t('角色')}</strong>
            <span>{roleT('rolePage.roleCount', { count: totalCount })}</span>
          </header>
          <div className="role-search">
            <Input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              onPressEnter={handleSearch}
              placeholder={roleT('rolePage.searchPlaceholder')}
              aria-label={roleT('rolePage.searchPlaceholder')}
              prefix={<SearchOutlined />}
              allowClear
              data-testid="role-search-input"
            />
            <Space size={6}>
              <Button type="primary" icon={<SearchOutlined />} onClick={handleSearch} data-testid="role-search-btn">
                {roleT('rolePage.search')}
              </Button>
              <Button onClick={handleReset} data-testid="role-search-reset">
                {roleT('rolePage.reset')}
              </Button>
            </Space>
          </div>

          {listError && (
            <Alert
              type="error"
              showIcon
              title={roleT('rolePage.loadListFailed')}
              description={listError}
              action={
                <Button size="small" onClick={retryList} data-testid="role-list-retry">
                  {roleT('rolePage.retry')}
                </Button>
              }
            />
          )}

          {listBusyNow && !selectors.length ? (
            <div className="role-list-state" data-testid="role-list-loading">
              <Spin size="small" />
            </div>
          ) : !selectors.length && !listError ? (
            <div className="role-list-empty" data-testid="role-list-empty">
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={roleT('rolePage.empty')} />
            </div>
          ) : (
            <div className="role-items" role="listbox" aria-label={roleT('rolePage.roleListLabel')} data-testid="role-list">
              {selectors.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={item.id === selectedId}
                  className={`role-item${item.id === selectedId ? ' is-active' : ''}`}
                  data-testid={`role-item-${item.id}`}
                  onClick={() => void handleSelectRole(item.row)}
                >
                  <span className="role-mark" aria-hidden="true">
                    {item.summary.isSystem ? <LockOutlined /> : <UserOutlined />}
                  </span>
                  <span className="role-main">
                    <span className="role-name">
                      <strong>{item.summary.name || `#${item.id}`}</strong>
                      {item.summary.isSystem ? (
                        <small>{roleT('rolePage.system')}</small>
                      ) : !item.summary.enabled ? (
                        <small>{roleT('rolePage.disabled')}</small>
                      ) : null}
                    </span>
                    <small className="role-desc">{item.summary.remark || roleT('rolePage.noRemark')}</small>
                  </span>
                  {item.summary.permissionCount !== null && (
                    <span
                      className="role-count"
                      title={roleT('rolePage.permissionCountTitle', { count: item.summary.permissionCount })}
                    >
                      {item.summary.permissionCount}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}

          {pageCount > 1 && (
            <div className="role-pager" data-testid="role-pager">
              <Button
                size="small"
                type="text"
                disabled={currentPage <= 1 || listBusyNow}
                onClick={() => goPage(currentPage - 1)}
                aria-label={roleT('rolePage.prevPage')}
                data-testid="role-prev"
              >
                ‹
              </Button>
              <span>{roleT('rolePage.pageInfo', { page: currentPage, pages: pageCount })}</span>
              <Button
                size="small"
                type="text"
                disabled={currentPage >= pageCount || listBusyNow}
                onClick={() => goPage(currentPage + 1)}
                aria-label={roleT('rolePage.nextPage')}
                data-testid="role-next"
              >
                ›
              </Button>
            </div>
          )}

          <footer className="role-list-foot">
            {canAddRole ? (
              <Button
                type="link"
                size="small"
                icon={<PlusOutlined />}
                onClick={openCreate}
                data-testid="role-create"
                className="role-create-btn"
              >
                {roleT('rolePage.newRole')}
              </Button>
            ) : (
              <span />
            )}
            <span className="role-list-hint">{roleT('rolePage.saveHint')}</span>
          </footer>
        </aside>

        <section className="role-panel" aria-label={roleT('rolePage.roleListLabel')}>
          {selectedRow ? (
            <>
              <header className="role-panel-head">
                <div className="role-panel-title-wrap">
                  <span className="role-panel-mark" aria-hidden="true">
                    {summary.isSystem ? <LockOutlined /> : <UserOutlined />}
                  </span>
                  <div className="role-panel-title-copy">
                    <h2 data-testid="role-panel-title">
                      {summary.name || `#${summary.id}`}
                      {roleTag && <span className="role-tag">{roleTag}</span>}
                      {showDisabledTag && <span className="role-tag is-off">{roleT('rolePage.disabled')}</span>}
                    </h2>
                    <p>{summary.remark || roleT('rolePage.noRemark')}</p>
                  </div>
                </div>
                <Space size={6} className="role-panel-actions">
                  <Button size="small" icon={<EditOutlined />} onClick={openEditSelected} data-testid="role-edit">
                    {canEditRole ? t('编辑') : t('查看')}
                  </Button>
                  {canDeleteRole && (
                    <Popconfirm
                      title={roleT('rolePage.deleteConfirmTitle', { name: summary.name })}
                      description={roleT('rolePage.deleteConfirmDesc')}
                      okText={t('删除')}
                      cancelText={t('取消')}
                      okButtonProps={{ danger: true }}
                      onConfirm={() => void handleDeleteSelected()}
                    >
                      <Button size="small" danger icon={<DeleteOutlined />} data-testid="role-delete">
                        {t('删除')}
                      </Button>
                    </Popconfirm>
                  )}
                </Space>
              </header>

              <div className="role-summary-bar">
                <span className="role-summary-count" data-testid="role-permission-summary">
                  {roleT('rolePage.permissionSummary', {
                    granted: workspace.grantedCount,
                    total: workspace.totalFlags,
                  })}
                </span>
                <span className="role-summary-hint">{roleT('rolePage.permissionHint')}</span>
              </div>

              <div className="role-toolbar">
                <span className="role-toolbar-label">{roleT('rolePage.batchAll')}</span>
                {workspace.canEdit && (
                  <Space size={6} wrap>
                    <Button size="small" onClick={() => workspace.grantAll('all')} data-testid="role-grant-all">
                      {roleT('rolePage.grantAll')}
                    </Button>
                    <Button size="small" onClick={() => workspace.grantAll('readonly')} data-testid="role-grant-read">
                      {roleT('rolePage.grantRead')}
                    </Button>
                    <Button size="small" danger onClick={() => workspace.grantAll('none')} data-testid="role-grant-none">
                      {roleT('rolePage.grantNone')}
                    </Button>
                  </Space>
                )}
                <div className="role-toolbar-tail">
                  <Button size="small" type="link" onClick={workspace.expandAll} data-testid="role-expand-all">
                    {roleT('rolePage.expandAll')}
                  </Button>
                  <Button size="small" type="link" onClick={workspace.collapseAll} data-testid="role-collapse-all">
                    {roleT('rolePage.collapseAll')}
                  </Button>
                </div>
              </div>

              {workspace.restricted && (
                <Alert
                  className="role-restricted"
                  type="warning"
                  showIcon
                  data-testid="role-restricted"
                  title={roleT('rolePage.restrictedTitle')}
                  description={roleT('rolePage.restrictedDesc')}
                />
              )}

              {workspace.loadError ? (
                <div className="role-panel-state" role="alert" data-testid="role-tree-error">
                  <span>{roleT('rolePage.treeLoadFailed')}</span>
                  <Button
                    size="small"
                    icon={<ReloadOutlined />}
                    onClick={workspace.retryTree}
                    data-testid="role-tree-retry"
                  >
                    {t('重试')}
                  </Button>
                </div>
              ) : workspace.loading ? (
                <div className="role-panel-state" data-testid="role-tree-loading">
                  <Spin size="small" />
                </div>
              ) : !workspace.matrix.rows.length ? (
                <div className="role-panel-state" data-testid="role-matrix-empty">
                  {roleT('rolePage.emptyMatrix')}
                </div>
              ) : (
                <div className="role-matrix-scroll" data-testid="role-permission-matrix">
                  <table className="role-matrix-table" aria-label={roleT('rolePage.matrixLabel')}>
                    <thead>
                      <tr>
                        <th scope="col" className="role-matrix-module">
                          {roleT('rolePage.module')}
                        </th>
                        {workspace.matrix.columns.map((column) => (
                          <th scope="col" key={column.value} className="role-matrix-flag">
                            {column.name}
                          </th>
                        ))}
                        {showBranchColumn && (
                          <th scope="col" className="role-matrix-branch">
                            {roleT('rolePage.branchGrant')}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {workspace.visibleRows.map((row) => (
                        <tr key={row.id} data-testid={`role-matrix-row-${row.id}`}>
                          <th scope="row" className="role-matrix-module">
                            <div className="role-module" style={{ paddingInlineStart: row.depth * 16 }}>
                              {row.isBranch ? (
                                <button
                                  type="button"
                                  className="role-toggle"
                                  aria-expanded={!workspace.collapsedIds.has(row.id)}
                                  aria-label={roleT(
                                    workspace.collapsedIds.has(row.id) ? 'rolePage.expand' : 'rolePage.collapse',
                                  )}
                                  onClick={() => workspace.toggleCollapse(row.id)}
                                  data-testid={`role-toggle-${row.id}`}
                                >
                                  {workspace.collapsedIds.has(row.id) ? <ArrowRightOutlined /> : <ArrowDownOutlined />}
                                </button>
                              ) : (
                                <span className="role-toggle role-toggle-leaf" aria-hidden="true" />
                              )}
                              <span className="role-module-copy">
                                <strong title={row.displayName}>{row.displayName}</strong>
                                {row.name !== row.displayName && <small title={row.name}>{row.name}</small>}
                              </span>
                            </div>
                          </th>
                          {workspace.matrix.columns.map((column) => {
                            const flagName = row.flagNames[column.value];
                            if (flagName === undefined) {
                              return (
                                <td key={column.value} className="role-matrix-cell">
                                  <span className="role-matrix-blank" aria-hidden="true">
                                    –
                                  </span>
                                </td>
                              );
                            }
                            return (
                              <td key={column.value} className="role-matrix-cell">
                                <Checkbox
                                  checked={workspace.isChecked(row.id, column.value)}
                                  disabled={workspace.isFlagDisabled(column.value)}
                                  aria-label={roleT('rolePage.flagLabel', {
                                    menu: row.displayName,
                                    flag: flagName,
                                  })}
                                  data-testid={`role-flag-${row.id}-${column.value}`}
                                  onChange={(event) =>
                                    workspace.toggleFlag(row.id, column.value, event.target.checked)
                                  }
                                />
                              </td>
                            );
                          })}
                          {showBranchColumn && (
                            <td className="role-matrix-branch">
                              {row.isBranch && (
                                <span className="role-branch-actions">
                                  <Button
                                    type="link"
                                    size="small"
                                    onClick={() => workspace.grantBranch(row.id, 'all')}
                                    data-testid={`role-branch-all-${row.id}`}
                                  >
                                    {roleT('rolePage.grantAll')}
                                  </Button>
                                  <Button
                                    type="link"
                                    size="small"
                                    onClick={() => workspace.grantBranch(row.id, 'readonly')}
                                    data-testid={`role-branch-read-${row.id}`}
                                  >
                                    {roleT('rolePage.grantRead')}
                                  </Button>
                                  <Button
                                    type="link"
                                    size="small"
                                    danger
                                    onClick={() => workspace.grantBranch(row.id, 'none')}
                                    data-testid={`role-branch-none-${row.id}`}
                                  >
                                    {roleT('rolePage.grantNone')}
                                  </Button>
                                </span>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="role-scope" data-testid="role-data-scope">
                <div className="role-scope-head">
                  <strong>{roleT('rolePage.dataScope')}</strong>
                  <span>{roleT('rolePage.dataScopeHint')}</span>
                </div>
                <div className="role-scope-options" role="radiogroup" aria-label={roleT('rolePage.dataScopeGroup')}>
                  {dataScopeOptions.map((option) => {
                    const active = option.value === dataScopeValue;
                    return (
                      <div
                        key={option.value}
                        className={`role-scope-option${active ? ' is-active' : ''}`}
                        role="radio"
                        aria-checked={active}
                        aria-disabled="true"
                        aria-current={active ? 'true' : undefined}
                        data-testid={`role-scope-${option.value}`}
                      >
                        <span className="role-scope-radio" aria-hidden="true">
                          <i />
                        </span>
                        <strong>{option.label}</strong>
                      </div>
                    );
                  })}
                </div>
                <p className="role-scope-note">
                  {summary.isSystem ? roleT('rolePage.dataScopeSystem') : roleT('rolePage.dataScopeReadonly')}
                  {dataScopeValue === null ? ` ${roleT('rolePage.dataScopeUnset')}` : ''}
                </p>
              </div>

              {workspace.saveError && workspace.canEdit && (
                <Alert
                  className="role-save-error"
                  type="error"
                  showIcon
                  data-testid="role-save-error"
                  title={`${roleT('rolePage.saveFailed')} ${roleT('rolePage.saveErrorHint')}`}
                  description={workspace.saveError}
                  action={
                    <Button size="small" onClick={() => void workspace.save()} data-testid="role-save-retry">
                      {roleT('rolePage.retry')}
                    </Button>
                  }
                />
              )}

              <footer className="role-foot">
                <span className="role-foot-note">
                  <LockOutlined /> {roleT('rolePage.footNote')}
                </span>
                {workspace.canEdit ? (
                  <div className="role-foot-actions">
                    <span
                      className={`role-status${workspace.dirty ? ' is-dirty' : ''}`}
                      role="status"
                      data-testid="role-permission-status"
                    >
                      {workspace.dirty ? roleT('rolePage.dirty') : roleT('rolePage.saved')}
                    </span>
                    <Button
                      disabled={!workspace.dirty || workspace.saving}
                      onClick={workspace.restoreDraft}
                      data-testid="role-restore"
                    >
                      {roleT('rolePage.restore')}
                    </Button>
                    <Button
                      type="primary"
                      loading={workspace.saving}
                      disabled={!workspace.dirty || workspace.loading || workspace.saving}
                      onClick={() => void workspace.save()}
                      data-testid="role-save-permission"
                    >
                      {roleT('rolePage.savePermission')}
                    </Button>
                  </div>
                ) : (
                  <span className="role-status" role="status" data-testid="role-permission-status">
                    {roleT('rolePage.readonlyHint')}
                  </span>
                )}
              </footer>
            </>
          ) : (
            <div className="role-panel-empty" data-testid="role-panel-empty">
              {listBusyNow ? (
                <Spin />
              ) : (
                <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={roleT('rolePage.selectHint')} />
              )}
            </div>
          )}
        </section>
      </div>

      <FormDialog
        open={dialog.open}
        title={dialog.mode === 'edit' ? t('编辑') : t('新增')}
        mode={dialog.mode}
        fields={formFields}
        row={dialog.row}
        apiPrefix={ROLE_API}
        defaultValues={dialog.mode === 'add' ? ROLE_CREATE_DEFAULTS : undefined}
        submitting={formLoading}
        onSubmit={handleFormSubmit}
        onCancel={closeDialog}
      />

      <DetailDialog
        open={detailOpen}
        apiPrefix={ROLE_API}
        id={
          detailRow
            ? ((getValueByKey(detailRow, pkField) ?? getValueByKey(detailRow, 'id')) as string | number | null)
            : null
        }
        fields={detailFieldsForDialog}
        row={detailRow}
        onClose={() => {
          setDetailOpen(false);
          setDetailRow(null);
        }}
      />
    </>
  );
}
