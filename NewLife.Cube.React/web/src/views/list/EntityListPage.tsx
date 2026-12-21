/**
 * 实体列表页（内层组件，无探测/早退逻辑）
 *
 * 由 DefaultListPage 包装组件探测后调用：确认当前页面为实体 CRUD 页后渲染。
 * 本组件与原始 DefaultListPage 行为一致：从后端 meta 拉取 list/search/addForm/editForm
 * 字段元数据，由 @newlifex/cube zustand store 驱动，分片渲染：
 *   - SearchBar      动态搜索控件（按钮与条件同行）
 *   - Toolbar        新增/删除选中/刷新 + 表格图表视图切换 + 高级菜单
 *   - TableContent   动态列渲染
 *   - ListPagination 分页（统计行由表格底部合计行承担）
 *   - FormDialog     命令式新增/编辑弹窗（FieldControl）
 *   - 图表按钮       按 meta.charts 分组出按钮，点击弹窗看图（不再整页切换）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Card, Empty, Result, Space, Table } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ToolbarItem } from '@newlifex/cube';
import {
  downloadTextFile,
  importErrorsToCsv,
  normalizeImportReport,
  type ImportReport,
  type ImportRowError,
} from '@/utils/importResult';
import { getValueByKey, parseUrlQuery } from '@/utils/url';
import { mapUrlParamsToSearchValues } from '@/utils/fieldControl';
import { toFieldMeta } from '@/types/field';
import { isAuditLogPage } from '@/utils/audit';
import { api } from '@/api';
import { usePageStore } from '@/hooks/usePageStore';
import SearchBar from './components/SearchBar';
import Toolbar from './components/Toolbar';
import BatchBar from './components/BatchBar';
import { findEnableField } from './utils/enableStatus';
import TableContent from './components/TableContent';
import ColumnSetting, { filterVisibleFields } from './components/ColumnSetting';
import { applyColumnPrefs, fixedColumnMap, loadColumnPrefs, type ColumnPrefs } from './utils/columnPrefs';
import { resolveInitialSort } from './utils/sort';
import { resolveVisualSlots } from './utils/visualSlots';
import { subscribeMutations, readMutationSignal, externalMutationSignal, normalizeResourcePath, resolvedRowKey } from './utils/pendingChanges';
import { useSyncExternalStore } from 'react';
import { resolveTreeField } from './utils/treeData';
import { getPageExtension } from '@/rendering/pageExtensions';
import { clearAiListQuery, setAiListQuery } from '@/components/ai/aiContext';
import ListPagination from './components/ListPagination';
import ListChartButton from '@/components/visual/ListChartButton';
import CardRow from '@/components/visual/CardRow';
import ChartBoard from '@/components/visual/ChartBoard';
import FormDialog from '@/views/form/FormDialog';
import DetailDialog from '@/views/form/DetailDialog';
import { t } from '@/i18n';
import PageHeader from '@/components/PageHeader';
import { resolveMenuRemark, resolveMenuTitle, useMenuStore } from '@/stores/menu';
import PermissionDialog from './components/PermissionDialog';
import CustomizeDrawer from './components/CustomizeDrawer';
import { buildShareUrl, copyText } from '@/utils/shareLink';

export interface EntityListPageProps {
  /** 实体路径前缀，如 '/Admin/User'、'/Cube/App' */
  type: string;
  /**
   * 固定查询条件（嵌入其他页面时使用，如用户详情页按 userId 过滤关联数据）
   *
   * 每次请求都会附加，且**优先于**搜索条件与地址栏参数，避免用户改搜索条件绕过宿主过滤。
   */
  baseQuery?: Record<string, unknown>;
  /** 嵌入模式：不渲染页面级 Card、忽略地址栏查询参数、隐藏新增与批量/开发等页面级操作 */
  embedded?: boolean;
  /** 列表加载完成回调（嵌入模式用于宿主页面的 Tab 计数） */
  onLoaded?: (total: number) => void;
}

export default function EntityListPage({ type, baseQuery, embedded = false, onLoaded }: EntityListPageProps) {
  const { message, modal } = App.useApp();
  const store = usePageStore(type);
  const location = useLocation();
  const navigate = useNavigate();
  // 嵌入模式下地址栏属于宿主页面（如 ?tab=logs），不能当作列表查询条件
  const urlSearch = embedded ? '' : location.search;
  // 外部跳转携带的查询参数（如工作台指标卡跳转日志页 ?dtStart=...&success=false）
  const urlQuery = useMemo(() => parseUrlQuery(urlSearch), [urlSearch]);
  // 除关键字 q 外，地址栏带入的条件都是本次列表会话的固定范围：
  // 搜索/重置/翻页/导出/工具栏动作必须一直携带，仅 q 由搜索框自由改写。
  const lockedQuery = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(urlQuery).filter(([key]) => key.toLowerCase() !== 'q'),
      ),
    [urlQuery],
  );
  const freeUrlQuery = useMemo(
    () => Object.fromEntries(Object.entries(urlQuery).filter(([key]) => key.toLowerCase() === 'q')),
    [urlQuery],
  );
  const fixedQuery = useMemo(() => {
    if (!baseQuery) return null;
    const entries = Object.entries(baseQuery).filter(([, v]) => v !== undefined && v !== null && v !== '');
    return entries.length ? Object.fromEntries(entries) : null;
  }, [baseQuery]);
  /** 合并固定查询条件：宿主过滤条件覆盖同名搜索参数 */
  const withFixed = useCallback(
    (params?: Record<string, unknown>) => {
      const next = { ...(params ?? {}) };
      Object.assign(next, lockedQuery);
      if (fixedQuery) Object.assign(next, fixedQuery);
      return next;
    },
    [fixedQuery, lockedQuery],
  );

  // 订阅 store 状态
  const listFields = store((s) => s.listFields);
  const searchFields = store((s) => s.searchFields);
  const addFields = store((s) => s.addFields);
  const editFields = store((s) => s.editFields);
  const detailFields = store((s) => s.detailFields);
  const pageSetting = store((s) => s.pageSetting);
  const tableData = store((s) => s.tableData);
  const statData = store((s) => s.statData);
  const pagination = store((s) => s.pagination);
  const loading = store((s) => s.loading);
  const formLoading = store((s) => s.formLoading);
  const pkField = store((s) => s.pkField);
  const canAdd = store((s) => s.canAdd);
  const canEdit = store((s) => s.canEdit);
  const canDelete = store((s) => s.canDelete);
  const canExport = store((s) => s.canExport);
  const canImport = store((s) => s.canImport);
  const canDevelop = store((s) => s.canDevelop);
  // 后端声明的自定义工具栏按钮（meta.toolbar，服务端已按权限过滤）
  const toolbar = store((s) => s.toolbar);
  // 页面呈现配置（列宽/分组/条件显隐等）
  const pagePreset = store((s) => s.preset);
  // 可视化声明：/meta 顶层下发，列表上方挂指标卡与图表，下方挂次级摘要卡
  const cards = store((s) => s.cards);
  const charts = store((s) => s.charts);
  const visual = useMemo(() => resolveVisualSlots(cards, charts), [cards, charts]);

  // 查看权限：只读控制器或无可编辑权限时提供「查看」（规范 §7.9）
  const canView = !!pageSetting?.isReadOnly || !canEdit;

  // 页面标题：菜单名（与多标签同源），菜单未就绪时回退到路径末段
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const pageTitle = useMemo(
    () => resolveMenuTitle(flatMenus, location.pathname, decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '')),
    [flatMenus, location.pathname],
  );
  // 页头右侧菜单描述：取 /Cube/MenuTree 的 remark，无描述时不展示
  const pageRemark = useMemo(() => resolveMenuRemark(flatMenus, location.pathname), [flatMenus, location.pathname]);

  // 页面能力开关（呈现架构 §4.1 规则7）：与动作权限分离，只控制 UI 能力不代行权限
  const enableToolbar = pageSetting?.enableToolbar !== false;
  const enableSelect = pageSetting?.enableSelect !== false;
  const confirmDelete = pageSetting?.doubleDelete !== false;
  const doubleClickEdit = pageSetting?.enableTableDoubleClick !== false;

  // 列偏好（浏览器 localStorage）：用户列序/显隐覆盖 /meta 的 visible=false
  const [columnPrefs, setColumnPrefs] = useState<ColumnPrefs | null>(() => loadColumnPrefs(type));

  // 渲染列：先应用用户列序与显隐，再过滤默认隐藏列（新字段沿用 meta.visible）
  const orderedFields = useMemo(() => applyColumnPrefs(listFields, columnPrefs), [listFields, columnPrefs]);
  const displayFields = useMemo(() => filterVisibleFields(orderedFields), [orderedFields]);
  const visibleFieldNames = useMemo(
    () => displayFields.map((f) => toFieldMeta(f.field).name),
    [displayFields],
  );
  // 固定列映射（列设置保存的左右固定）
  const fixedFields = useMemo(() => fixedColumnMap(columnPrefs), [columnPrefs]);

  // 软删除字段：列表字段含 Deleted/IsDelete/IsDeleted 布尔字段时启用「恢复」（规范 §7.9）
  const softDeleteField = useMemo(() => {
    const hit = listFields.find((f) => {
      const meta = toFieldMeta(f.field);
      return /^(deleted|isdelete|isdeleted)$/i.test(meta.name) && meta.typeName === 'Boolean';
    });
    return hit ? toFieldMeta(hit.field).name : undefined;
  }, [listFields]);

  // 启用状态字段（行内开关与批量启停共用）：仅布尔 Enable 字段可操作
  const enableField = useMemo(() => findEnableField(listFields), [listFields]);

  // 树形列表父字段（LIST-17）：只有后端 setting.tree=true 的树控制器，或 preset.treeBy 显式指定时才建树。
  // 普通分页实体（如地区）即使有 ParentId，也不能拿当前页的局部行拼层级，否则会误显示缩进与上移/下移。
  const treeField = useMemo(() => {
    const treeSetting = (pageSetting as { tree?: boolean } | null)?.tree;
    return resolveTreeField(listFields, pkField, treeSetting, pagePreset?.treeBy);
  }, [pagePreset, pageSetting, listFields, pkField]);

  // 页面扩展点（META-6 M2 混合页）：未注册时全部为 undefined，走默认渲染
  const extension = useMemo(() => getPageExtension(type), [type]);

  const [searchParams, setSearchParams] = useState<Record<string, unknown>>(() => ({ ...freeUrlQuery }));
  // 同页筛选链接（如地区页「下级」）带回的搜索值：回填到搜索区但不锁定，可继续编辑或重置
  const [linkSearchValues, setLinkSearchValues] = useState<Record<string, unknown> | null>(null);
  // 当前是否有搜索条件：有搜索时隐藏高级菜单「清空数据表」，防误删筛选后的数据（对齐 MVC page.Params.Count==0）
  const hasSearch = Object.keys(searchParams).length > 0;
  const [selectedKeys, setSelectedKeys] = useState<React.Key[]>([]);
  // 当前排序状态：驱动表头排序箭头受控显示（仅排序列显示）
  const [sortState, setSortState] = useState<{ field?: string; desc: boolean }>({ desc: false });
  const [dialog, setDialog] = useState<{ open: boolean; mode: 'add' | 'edit'; row?: Record<string, unknown> | null }>({
    open: false,
    mode: 'add',
  });
  const [detailDialog, setDetailDialog] = useState<{ open: boolean; row?: Record<string, unknown> | null }>({
    open: false,
    row: null,
  });
  // 角色页权限配置弹窗（操作列「权限」按钮，对齐 MVC 角色授权）
  const isRole = type.toLowerCase().endsWith('/role');
  /** 日志审计页：结论列醒目、详情列给足宽度（SPA-66r） */
  const auditMode = useMemo(() => isAuditLogPage(undefined, type), [type]);
  const [permDialog, setPermDialog] = useState<{ open: boolean; row?: Record<string, unknown> | null }>({
    open: false,
    row: null,
  });
  const [metaError, setMetaError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const loadRevision = useRef(0);
  const ownerResource = useRef(normalizeResourcePath(type));
  ownerResource.current = normalizeResourcePath(type);
  const pending = extension?.pendingChanges;
  const [pendingRevision, setPendingRevision] = useState(0);
  const pendingOwner = useRef(extension);
  if (pendingOwner.current !== extension) {
    pendingOwner.current = extension;
    if (pendingRevision !== 0) setPendingRevision(0);
  }

  // 页面加载：拉字段元数据 + 列表数据（携带 URL 查询参数，如工作台指标卡跳转）
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await store.getState().loadFields();
      } catch (err) {
        if (!cancelled) setMetaError((err as Error)?.message || t('加载失败'));
        return;
      }
      if (cancelled) return;
      setMetaError(null);
      try {
        // orderByKey：数字主键默认降序。必须同时发送 desc=true，
        // 只发 sort 会被后端理解为升序，覆盖默认降序（对齐 MVC PageSetting.OrderByKey）
        const state = store.getState();
        const keySort = resolveInitialSort(state.pageSetting?.orderByKey, state.pkField);
        if (keySort) setSortState(keySort);
        await state.loadData(
          withFixed({
            ...urlQuery,
            ...(keySort ? { sort: keySort.field, desc: keySort.desc } : {}),
          }),
        );
      } catch (err) {
        if (!cancelled) setPageError((err as Error)?.message || t('加载失败'));
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, urlSearch]);

  // URL 查询参数变化（外部跳转携带新条件）时同步 searchParams，驱动 hasSearch/刷新等
  useEffect(() => {
    searchRef.current = { ...freeUrlQuery };
    setSearchParams({ ...freeUrlQuery });
    setLinkSearchValues(null);
    if (Object.keys(urlQuery).length) void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSearch]);

  // AI 助手数据上下文：把当前筛选条件登记给全局助手（搜索条件在本地状态中，不在 URL）
  useEffect(() => {
    if (!embedded) setAiListQuery(type, withFixed(searchParams));
    return () => {
      if (!embedded) clearAiListQuery(type);
    };
  }, [embedded, type, searchParams, withFixed]);

  // 加载完成后回报总数（嵌入模式：父页面 Tab 标题显示条数）
  const prevLoadingRef = useRef(loading);
  useEffect(() => {
    if (prevLoadingRef.current && !loading) onLoaded?.(pagination.totalCount);
    prevLoadingRef.current = loading;
  }, [loading, onLoaded, pagination.totalCount]);

  const searchRef = useRef(searchParams);
  searchRef.current = searchParams;
  const refresh = useCallback(() => {
    const revision = ++loadRevision.current;
    // 保留当前排序参数，刷新/删除后列表排序与表头箭头保持一致
    return store
      .getState()
      .loadData(withFixed({ ...searchRef.current, sort: sortState.field, desc: sortState.desc }))
      .then(() => {
        if (revision === loadRevision.current) setPageError(null);
      })
      .catch((err: unknown) => {
        if (revision === loadRevision.current) setPageError((err as Error)?.message || t('加载失败'));
      });
  }, [store, sortState, withFixed]);

  /** 错误重试：元数据未就绪（首次加载失败）时先重取字段，再重取数据 */
  const retryLoad = useCallback(() => {
    setMetaError(null);
    setPageError(null);
    if (!store.getState().listFields.length) {
      store
        .getState()
        .loadFields()
        .then(() => refresh())
        .catch((err: unknown) => setMetaError((err as Error)?.message || t('加载失败')));
      return;
    }
    void refresh();
  }, [store, refresh]);

  // 扩展点上下文与行内跳转（META-6）：未注册 rowLink 时 openRowLink 为空操作
  const extensionCtx = useMemo(
    () => ({
      type,
      query: searchParams,
      selectedKeys,
      reload: () => void refresh(),
      loadState: { loading, error: metaError || pageError },
      open: (mode: 'add' | 'edit', row?: Record<string, unknown>) => { setDialog({ open: true, mode, row }); externalMutationSignal(type); },
    }),
    [type, searchParams, selectedKeys, refresh, loading, metaError, pageError],
  );
  const pendingCtx = { ...extensionCtx, resource: type };
  const pendingRead = useRef<{ key: string; snapshot: string } | null>(null);
  const pendingStateKey = `${type}:${selectedKeys.join(',')}`;
  const pendingNow = pending ? pending.inspect(pendingCtx, pendingRevision) : [];
  const pendingNowSnapshot = pendingNow.map((entry) => entry.id).join(',');
  const dirtyState = useSyncExternalStore(subscribeMutations, readMutationSignal, readMutationSignal);
  useEffect(() => { setPendingRevision((n) => n + 1); }, [dirtyState]);
  useEffect(() => {
    loadRevision.current++;
  }, [urlSearch]);
  useEffect(() => {
    if (!pending) return;
    if (pendingRead.current && pendingRead.current.key === pendingStateKey && pendingRead.current.snapshot !== pendingNowSnapshot) {
      setPendingRevision((n) => n + 1);
    }
    // 选中行只改变页面上下文，与待处理集合无关。
    pendingRead.current = { key: `${type}:${pendingCtx.selectedKeys.join(',')}`, snapshot: pendingNowSnapshot };
    // 页面切换、选中上下文或显式变更才重新读取。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending, type, pendingStateKey, pendingRevision]);
  const pendingEntries = pendingNow;
  const pendingCount = pendingEntries.length;
  const pendingIds = useMemo(() => new Set(pendingEntries.map((item) => item.id)), [pendingEntries]);
  const pendingForRow = useCallback((row: Record<string, unknown>) => pendingIds.has(resolvedRowKey(row) ?? ''), [pendingIds]);
  const openRowLink = useCallback(
    (row: Record<string, unknown>, event?: React.MouseEvent | React.KeyboardEvent) => {
      const link = extension?.rowLink;
      if (!link) return;

      const url = link.to(row, extensionCtx);
      if (!url) return;

      // Ctrl/Cmd 点击保持浏览器习惯：新标签打开
      if (event && (event.ctrlKey || event.metaKey)) {
        window.open(url, '_blank', 'noopener,noreferrer');
        return;
      }
      navigate(url);
    },
    [extension, extensionCtx, navigate],
  );

  // 切换实体时重新读取该页面的列偏好
  useEffect(() => {
    setColumnPrefs(loadColumnPrefs(type));
  }, [type]);

  // 列设置保存/恢复默认后：重新读取本地偏好（不重取元数据）
  const reloadColumnPrefs = useCallback(() => setColumnPrefs(loadColumnPrefs(type)), [type]);

  // ── 事件处理 ─────────────────────────────────────────
  const handleSearch = (params: Record<string, unknown>) => {
    loadRevision.current++;
    searchRef.current = params;
    setSearchParams(params);
    // 搜索/重置时清空排序状态，避免表头箭头与后端排序参数不一致
    setSortState({ desc: false });
    store.getState().setPagination(1);
    void store.getState().loadData(withFixed(params));
  };

  /**
   * 点击列表里的同页筛选链接（如地区页「下级」→ /Cube/Area?parentId={Id}）：
   * 不新开窗口，把链接上的查询参数转换成搜索区字段值并立即查询。
   * 例如 parentId=110000 会回填「上级地区」并刷新列表。
   *
   * @param href 字段链接地址
   * @returns 是否已在当前页处理；不能映射为当前页搜索条件时返回 false，保留链接原有行为
   */
  const handleFilterLink = (href: string): boolean => {
    try {
      const url = new URL(href, window.location.origin);
      if (url.origin !== window.location.origin) return false;
      const currentPath = location.pathname.replace(/\/+$/, '').toLowerCase();
      const targetPath = url.pathname.replace(/\/+$/, '').toLowerCase();
      if (currentPath !== targetPath) return false;

      const values = mapUrlParamsToSearchValues(
        parseUrlQuery(url.search),
        searchFields.map((f) => toFieldMeta(f.field)),
      );
      if (Object.keys(values).length === 0) return false;

      setLinkSearchValues(values);
      handleSearch(values);
      return true;
    } catch {
      return false;
    }
  };

  const handleReset = () => {
    loadRevision.current++;
    searchRef.current = {};
    setSearchParams({});
    setSortState({ desc: false });
    store.getState().setPagination(1);
    const fixed = withFixed();
    void store.getState().loadData(fixed && Object.keys(fixed).length ? fixed : undefined);
  };

  const handleNew = () => setDialog({ open: true, mode: 'add' });

  const handleEditRow = (row: Record<string, unknown>) => setDialog({ open: true, mode: 'edit', row });

  const handleDeleteRow = (row: Record<string, unknown>) => {
    const id = getValueByKey(row, pkField) ?? getValueByKey(row, 'id');
    void store
      .getState()
      .remove(String(id))
      .then(() => {
        message.success(t('删除成功'));
        void refresh();
      })
      .catch((err) => {
        // 业务错误已由 api-core 统一提示，这里兜底
        message.error((err as Error)?.message || t('删除失败'));
      });
  };

  const handleViewRow = (row: Record<string, unknown>) => setDetailDialog({ open: true, row });

  /**
   * 树节点上移/下移（LIST-18）
   *
   * 调用后端 `EntityTreeApiController` 约定的 `POST {type}/Up|Down?id=` 动作；
   * 后端未继承该基类时返回 404/405，提示不支持而不影响页面。
   */
  const handleMoveNode = (row: Record<string, unknown>, direction: 'Up' | 'Down') => {
    const id = getValueByKey(row, pkField) ?? getValueByKey(row, 'id');
    void api.client
      .post(`${type}/${direction}`, null, { params: { id: Number(id) } })
      .then((res) => {
        const code = (res as { code?: number } | undefined)?.code;
        if (typeof code === 'number' && code !== 0) {
          message.warning(t('当前实体不支持排序'));
          return;
        }
        message.success(t('操作成功'));
        void refresh();
      })
      .catch(() => {
        // 无该动作（404/405）时优雅降级：不影响列表其它操作
        message.warning(t('当前实体不支持排序'));
      });
  };

  /** 角色页：打开权限配置弹窗（编辑按钮左侧「权限」） */
  const handlePermRow = (row: Record<string, unknown>) => setPermDialog({ open: true, row });

  // 行操作：内置（角色页「权限」/用户页「详情」）+ 页面扩展追加（META-6）
  // base 的 onClick 统一接收行数据，由下面的按行封装透传（TableContent 调用时只传行，不传事件）
  const rowActions = useMemo(() => {
    const base: Array<{
      key: string;
      label: React.ReactNode;
      className?: string;
      onClick: (row: Record<string, unknown>) => void;
    }> = [
      ...(isRole
        ? [
            {
              key: 'permission',
              label: t('权限'),
              className: 'cube-op-btn-op-perm',
              onClick: handlePermRow,
            },
          ]
        : []),
      ...(extension?.rowLink && extension.rowLink.showAction !== false
        ? [
            {
              key: 'detail',
              label: t('详情'),
              className: 'cube-op-btn-op-detail',
              onClick: openRowLink,
            },
          ]
        : []),
    ];
    const ext = (row: Record<string, unknown>) => {
      const actions = extension?.rowActions?.({ ...extensionCtx, row }) ?? [];
      if (pendingForRow(row) && !actions.some((a) => a.key === 'pending-edit')) {
        return [...actions, { key: 'pending-edit', label: t('继续编辑'), className: 'cube-pending-edit', onClick: () => extensionCtx.open?.('edit', row) }];
      }
      return actions;
    };
    // 内置按钮的 onClick 直接接收 row；扩展按钮的 onClick 是行无关回调，
    // 这里统一封装成按行函数，否则「成员」「详情」等入口拿到的是事件对象而不是行数据
    const mapBase = (row: Record<string, unknown>) =>
      base.map((item) => ({ ...item, onClick: () => item.onClick(row) }));
    return (row: Record<string, unknown>) => [...mapBase(row), ...ext(row)];
    // pendingForRow 已随 pendingIds 更新；openRowLink 只由行点击调用。
  }, [isRole, extension, extensionCtx, openRowLink, pendingForRow]);

  const handleRestoreRow = (row: Record<string, unknown>) => {
    const id = getValueByKey(row, pkField) ?? getValueByKey(row, 'id');
    void store
      .getState()
      .restore(String(id))
      .then(() => {
        message.success(t('恢复成功'));
        void refresh();
      })
      .catch((err: unknown) => {
        message.error((err as Error)?.message || t('恢复失败'));
      });
  };

  const handleDeleteSelected = async () => {
    const keys = selectedKeys.map(String);
    if (!keys.length) return;
    try {
      await store.getState().deleteSelect(keys);
      message.success(t('删除成功'));
      setSelectedKeys([]);
      void refresh();
    } catch (err) {
      message.error((err as Error)?.message || t('删除失败'));
    }
  };

  /** 导出：axios 携带 token 获取文件流后触发浏览器下载（对齐 Vue exportData，window.open 无法携带 Bearer 头）。
   *  携带当前搜索条件与排序，后端基于查询条件全量导出（ExportData 全页拉取），而非整表或仅当前页 */
  const handleExport = async (format: string) => {
    try {
      const res = await api.client.get(`${type}/export`, {
        params: withFixed({ format, ...searchParams, sort: sortState.field, desc: sortState.desc }),
        responseType: 'blob',
      });
      const blob = res.data as Blob;
      const name = type.split('/').filter(Boolean).pop() || 'export';
      downloadBlob(blob, `${name}_${dateStamp()}${blobExt(blob.type)}`);
      message.success(t('导出成功'));
    } catch (err) {
      message.error((err as Error)?.message || t('导出失败'));
    }
  };

  const handleImport = () => importInputRef.current?.click();

  /** 分享当前查询条件（K-01/SPA-61）：复制含查询参数的站内链接；后端未提供限时分享接口时如实说明 */
  const [customizeOpen, setCustomizeOpen] = useState(false);
  const handleShare = async () => {
    const url = buildShareUrl(location.pathname, withFixed(searchParams));
    const ok = await copyText(url);
    if (!ok) {
      modal.info({
        title: t('分享当前查询'),
        content: (
          <div>
            <div style={{ marginBottom: 8 }}>{t('复制失败，请手动复制下面的地址：')}</div>
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all', fontSize: 12 }}>{url}</pre>
          </div>
        ),
      });
      return;
    }
    message.success(t('已复制分享链接'));
    // 现有接口不支持限时失效，明确告知适用范围，避免被误解为可公开访问的临时链接
    modal.info({
      title: t('分享当前查询'),
      content: t('链接沿用当前查询条件，仅对具备该页面权限的登录用户有效；当前后端未提供限时失效能力。'),
      okText: t('确定'),
    });
  };

  /** dataAction=action 的链接点击：发请求后刷新列表（对齐 MVC data-action），业务错误由 api-core 统一提示 */
  const handleDataAction = useCallback(
    async (url: string) => {
      try {
        try {
          await api.client.get(url);
        } catch (err) {
          // WebAPI 的动作（如 /Cube/CronJob/ExecuteNow）只接受 POST：GET 得到 405 时改投 POST，
          // 参数仍保留在 URL 查询串上；其它错误照常上抛。
          const status = (err as { response?: { status?: number } })?.response?.status;
          if (status !== 405) throw err;
          await api.client.post(url, new URLSearchParams());
        }
        message.success(t('操作成功'));
        void refresh();
      } catch (err) {
        message.error((err as Error)?.message || t('操作失败'));
      }
    },
    [message, refresh],
  );

  /**
   * 执行 meta.toolbar 自定义按钮（link/request/upload）
   *
   * 响应沿用 MVC onActionComplete 约定：`message` 提示、`data.refresh` 刷新、
   * `data.url` 跳转（`[refresh]` 等价刷新）、`data.time` 延迟秒数。
   */
  const handleMetaAction = useCallback(
    async (item: ToolbarItem, payload: Record<string, unknown>, file?: File) => {
      const url = item.url || (item.action ? `${type}/${item.action}` : '');
      if (!url) return;

      if (item.confirm) {
        const ok = await new Promise<boolean>((resolve) => {
          modal.confirm({
            title: item.confirm,
            okText: t('确定'),
            cancelText: t('取消'),
            onOk: () => resolve(true),
            onCancel: () => resolve(false),
          });
        });
        if (!ok) return;
      }

      try {
        const method = (item.method || (file ? 'POST' : 'GET')).toUpperCase();
        let res: { data?: { message?: string; data?: Record<string, unknown> } } | undefined;
        if (file) {
          const form = new FormData();
          form.append('file', file);
          for (const [k, v] of Object.entries(payload)) {
            if (v !== null && v !== undefined) form.append(k, String(v));
          }
          res = await api.client.post(url, form);
        } else if (method === 'GET') {
          res = await api.client.get(url, { params: payload });
        } else {
          // 与 MVC data-action 的表单提交一致：简单参数走 form-urlencoded，后端无需 [FromBody]
          const form = new URLSearchParams();
          for (const [k, v] of Object.entries(payload)) {
            if (v !== null && v !== undefined) form.append(k, String(v));
          }
          res = await api.client.post(url, form);
        }

        const envelope = res?.data ?? {};
        if (envelope.message) message.success(envelope.message);
        const body = envelope.data ?? {};
        const delay = Number(body.time ?? 0) > 0 ? Number(body.time) * 1000 : 0;
        const target = body.url as string | undefined;

        if (target === '[refresh]' || body.refresh === true) {
          if (delay > 0) window.setTimeout(() => void refresh(), delay);
          else void refresh();
          return;
        }
        if (target) {
          window.setTimeout(() => {
            window.location.href = target;
          }, delay);
        }
      } catch (err) {
        message.error((err as Error)?.message || t('操作失败'));
      }
    },
    [message, modal, refresh, type],
  );

  /** 导入结果弹窗：汇总（总计/成功/无效/失败）+ 可滚动失败明细 + 失败行 CSV（C-07） */
  const showImportResult = useCallback(
    (fileName: string, format: string, report: ImportReport) => {
      const downloadCsv = () => {
        const name = `${fileName.replace(/\.[^.\\/]+$/, '') || 'import'}-errors.csv`;
        downloadTextFile(name, importErrorsToCsv(report.errors));
      };
      const content = (
        <div className="cube-import-result">
          <div className="cube-import-file">
            {t('文件')}：{fileName}
            {format ? `（${t('格式')}：${format}）` : ''}
          </div>
          <div className="cube-import-summary">
            <span>
              {t('总计')}：<b>{report.total}</b>
            </span>
            <span className="cube-import-stat is-success">
              {t('成功')}：<b>{report.success}</b>
            </span>
            <span className="cube-import-stat">
              {t('无效')}：<b>{report.invalid}</b>
            </span>
            <span className={report.failed ? 'cube-import-stat is-danger' : 'cube-import-stat'}>
              {t('失败')}：<b>{report.failed}</b>
            </span>
          </div>
          {report.errors.length > 0 ? (
            <>
              <div className="cube-import-errors-head">
                <span>
                  {t('失败')}：{report.errors.length}
                </span>
                <Button size="small" type="link" onClick={downloadCsv}>
                  {t('下载失败行 CSV')}
                </Button>
              </div>
              <div className="cube-import-error-table">
                <Table<ImportRowError>
                  size="small"
                  bordered
                  pagination={false}
                  dataSource={report.errors}
                  rowKey={(_row, index) => String(index)}
                  columns={[
                    {
                      title: t('行号'),
                      dataIndex: 'row',
                      key: 'row',
                      width: 80,
                      align: 'right',
                      render: (value: number) => (value > 0 ? value : '—'),
                    },
                    {
                      title: t('来源'),
                      dataIndex: 'sheet',
                      key: 'sheet',
                      width: 140,
                      ellipsis: true,
                      render: (value?: string) => value || '—',
                    },
                    {
                      title: t('原因'),
                      dataIndex: 'message',
                      key: 'message',
                      render: (value?: string) => <span className="cube-import-error-msg">{value || '—'}</span>,
                    },
                  ]}
                />
              </div>
            </>
          ) : (
            <div className="cube-import-result-tip">
              {report.zeroRows
                ? t('没有导入任何行，请检查表头和字段名')
                : report.message || t('操作成功')}
            </div>
          )}
        </div>
      );
      const options = {
        title: report.zeroRows ? t('没有导入任何行') : t('导入完成'),
        content,
        okText: t('确定'),
        width: 640,
      };
      if (report.failedAll) {
        modal.error({ ...options, title: t('导入失败') });
      } else if (report.failed > 0 || report.invalid > 0 || report.zeroRows) {
        modal.warning(options);
      } else {
        modal.success(options);
      }
    },
    [modal],
  );

  const onImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const format = resolveImportFormat(file.name);
    void store
      .getState()
      .importFile(file)
      .then((res) => {
        showImportResult(file.name, format, normalizeImportReport(res));
        void refresh();
      })
      .catch((err: unknown) => {
        // 业务失败也可能带逐行明细（如批次保存失败 row=0），优先展示明细弹窗
        const response = (err as { response?: unknown })?.response;
        const report = response ? normalizeImportReport(response) : null;
        if (report?.errors.length) {
          showImportResult(file.name, format, report);
          // 批次中途失败时可能已保存部分行，刷新列表避免界面与库不一致
          if (report.success > 0) void refresh();
          return;
        }
        const fieldErrors = (err as { fieldErrors?: { field?: string; message?: string }[] })?.fieldErrors;
        modal.error({
          title: t('导入失败'),
          content: (
            <div className="cube-import-result">
              <div>
                {t('文件')}：{file.name}
              </div>
              <div>
                {t('格式')}：{format}
              </div>
              <div>{(err as Error)?.message || t('导入失败')}</div>
              {fieldErrors?.length ? (
                <ul className="cube-import-errors">
                  {fieldErrors.map((e, i) => (
                    <li key={i}>{e.field ? `${e.field}: ${e.message ?? ''}` : e.message}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ),
          okText: t('确定'),
        });
      });
  };


  /** 删除当前查询条件下的全部数据（高级菜单，二次确认；无条件时禁用，C-08） */
  const handleDeleteAll = () => {
    if (!hasSearch) {
      message.warning(t('请先设置查询条件再进行批量删除'));
      return;
    }
    modal.confirm({
      title: t('删除全部'),
      content: t('确定删除当前查询条件下的所有数据吗？此操作不可恢复！'),
      okText: t('删除'),
      okButtonProps: { danger: true },
      cancelText: t('取消'),
      onOk: async () => {
        try {
          await store.getState().deleteAll(withFixed(searchParams));
          message.success(t('删除成功'));
          setSelectedKeys([]);
          void refresh();
        } catch (err) {
          message.error((err as Error)?.message || t('删除失败'));
        }
      },
    });
  };

  /** 备份全表到服务器（高级菜单，开发模式。对齐 MVC Develop?act=Backup） */
  const handleBackup = async () => {
    try {
      const res = await api.client.get(`${type}/Develop`, { params: { act: 'Backup' } });
      message.success((res.data as { message?: string })?.message || t('备份成功'));
    } catch (err) {
      message.error((err as Error)?.message || t('备份失败'));
    }
  };

  /** 从服务器备份目录还原（高级菜单，开发模式。对齐 MVC Develop?act=Restore） */
  const handleRestore = async () => {
    try {
      const res = await api.client.get(`${type}/Develop`, { params: { act: 'Restore' } });
      message.success((res.data as { message?: string })?.message || t('还原成功'));
    } catch (err) {
      message.error((err as Error)?.message || t('还原失败'));
    }
  };

  /** 备份全表并下载 gz 文件（高级菜单，开发模式。对齐 MVC Develop?act=BackupAndExport） */
  const handleBackupExport = async () => {
    try {
      const res = await api.client.get(`${type}/Develop`, {
        params: { act: 'BackupAndExport' },
        responseType: 'blob',
      });
      const blob = res.data as Blob;
      const name = type.split('/').filter(Boolean).pop() || 'export';
      downloadBlob(blob, `${name}_${dateStamp()}.gz`);
      message.success(t('备份导出成功'));
    } catch (err) {
      message.error((err as Error)?.message || t('备份导出失败'));
    }
  };

  /** 清空数据表全部数据（高级菜单，开发模式+无搜索条件，二次确认。对齐 MVC Develop?act=Clear） */
  const handleClear = () => {
    modal.confirm({
      title: t('清空数据表'),
      content: t('确定删除数据表所有数据并不可恢复？确认清空？'),
      okText: t('清空'),
      okButtonProps: { danger: true },
      cancelText: t('取消'),
      onOk: async () => {
        try {
          const res = await api.client.get(`${type}/Develop`, { params: { act: 'Clear' } });
          message.success((res.data as { message?: string })?.message || t('清空成功'));
          setSelectedKeys([]);
          void refresh();
        } catch (err) {
          message.error((err as Error)?.message || t('清空失败'));
        }
      },
    });
  };

  const handlePageChange = (page: number, pageSize?: number) => {
    store.getState().setPagination(page, pageSize);
    // 翻页保留当前排序参数，列表数据与表头箭头保持一致
    void store.getState().loadData(withFixed({ ...searchParams, sort: sortState.field, desc: sortState.desc }));
  };

  const handleSortChange = (sort?: string, desc?: boolean) => {
    setSortState({ field: sort, desc: !!desc });
    void store.getState().loadData(withFixed({ ...searchParams, sort, desc }));
  };

  const handleFormSubmit = async (data: Record<string, unknown>) => {
    // 保存失败向上抛给表单层：保留草稿/表单值并由统一入口提示错误。
    if (dialog.mode === 'edit') {
      await store.getState().update(data);
    } else {
      await store.getState().add(data);
    }
    message.success(dialog.mode === 'edit' ? t('更新成功') : t('新增成功'));
    setDialog({ open: false, mode: 'add', row: null });
    void refresh();
  };

  const editFieldsForDialog = editFields.length ? editFields : addFields;
  const formFields = dialog.mode === 'edit' ? editFieldsForDialog : addFields;

  // 外部 URL 查询参数 → 搜索控件值（回显到搜索区），如工作台指标卡跳转日志页 ?dtStart=...&success=false
  const searchInitialValues = useMemo(
    () => ({
      ...mapUrlParamsToSearchValues(urlQuery, searchFields.map((f) => toFieldMeta(f.field))),
      ...(linkSearchValues ?? {}),
    }),
    [urlQuery, searchFields, linkSearchValues],
  );

  // 扩展点插槽内容（META-6）。未注册扩展时全部为 undefined
  const searchExtraNode = useMemo(
    () =>
      extension?.searchExtra
        ? extension.searchExtra({ ...extensionCtx, fields: searchFields.map((f) => toFieldMeta(f.field)) })
        : undefined,
    [extension, extensionCtx, searchFields],
  );
  const toolbarExtraNode = useMemo(() => extension?.toolbarExtra?.(extensionCtx), [extension, extensionCtx]);
  const extraColumns = useMemo(() => extension?.extraColumns?.(extensionCtx), [extension, extensionCtx]);
  const leadingColumns = useMemo(() => extension?.leadingColumns?.(extensionCtx), [extension, extensionCtx]);
  const closeDialog = () => setDialog({ open: false, mode: 'add', row: null });

  const content = (
    <>
      <SearchBar
        fields={searchFields}
        onSearch={handleSearch}
        onReset={handleReset}
        initialValues={searchInitialValues}
        lockedQuery={lockedQuery}
        extra={searchExtraNode}
      />
      {enableToolbar && (
        <Toolbar
          // 新增只保留表格工具栏最左侧的主入口，页面标题栏不重复；嵌入模式不提供新增
          canAdd={canAdd && !embedded}
          canDelete={canDelete && !embedded}
          canExport={canExport}
          canImport={canImport && !embedded}
          canDevelop={canDevelop && !embedded}
          hasSearch={hasSearch}
          selectedCount={selectedKeys.length}
          onNew={handleNew}
          onDelete={handleDeleteSelected}
          onDeleteAll={handleDeleteAll}
          onExport={handleExport}
          onShare={() => void handleShare()}
          onCustomize={() => setCustomizeOpen(true)}
          onImport={handleImport}
          onBackup={handleBackup}
          onRestore={handleRestore}
          onBackupExport={handleBackupExport}
          onClear={handleClear}
          onRefresh={() => void refresh()}
          metaToolbar={toolbar}
          pageQuery={searchParams}
          selectedKeys={selectedKeys}
          onMetaAction={handleMetaAction}
          columnSetting={
            <ColumnSetting type={type} allFields={orderedFields} visibleFields={visibleFieldNames} onChanged={reloadColumnPrefs} />
          }
          extra={
            <>
              {visual.toolbarCharts.length > 0 && (
                <ListChartButton api={type} items={visual.toolbarCharts} query={withFixed(searchParams)} />
              )}
              {toolbarExtraNode}
            </>
          }
          notice={(pageError || pendingCount > 0) && <Button type="link" danger={!!pageError} onClick={() => {
            if (pageError) void refresh();
            else {
              pending?.reload(pendingCtx);
              setPendingRevision((n) => n + 1);
            }
          }}>{t('重试')}{pendingCount > 0 && !pageError ? ` (${pendingCount})` : ''}</Button>}
          inlineCards={
            enableToolbar && !embedded ? (
              <CardRow
                compact
                items={visual.toolbarCards}
                charts={charts}
                api={type}
                query={withFixed(searchParams)}
              />
            ) : undefined
          }
        />
      )}
      {pending && pendingCount > 0 && (
        <Button className="cube-pending-hint" onClick={() => { pending.reload(pendingCtx); setPendingRevision((n) => n + 1); }}>
          {t('重试') + ' (' + pendingCount + ')'}
        </Button>
      )}
      {!embedded && (
        <BatchBar
          count={selectedKeys.length}
          type={type}
          hasEnable={!!enableField}
          canEdit={canEdit}
          readOnly={!!pageSetting?.isReadOnly}
          canDelete={canDelete}
          selectedKeys={selectedKeys}
          onClear={() => setSelectedKeys([])}
          onDelete={handleDeleteSelected}
          onDone={() => {
            setSelectedKeys([]);
            void refresh();
          }}
        />
      )}
      {metaError && !loading ? (
        <Result
          status="error"
          title={t('加载失败')}
          subTitle={metaError}
          extra={
            <Space>
              <Button type="primary" onClick={() => retryLoad()}>
                {t('重试')}
              </Button>
              <Button onClick={() => navigate('/')}>{t('返回首页')}</Button>
            </Space>
          }
        />
      ) : pageError && !loading && tableData.length === 0 ? (
        <Result
          status="error"
          title={t('加载失败')}
          subTitle={pageError}
          extra={
            <Space>
              <Button type="primary" onClick={() => retryLoad()}>
                {t('重试')}
              </Button>
              <Button onClick={() => navigate('/')}>{t('返回首页')}</Button>
            </Space>
          }
        />
      ) : (
        <>
          {pageError && !loading && tableData.length > 0 && (
            <Alert
              type="error"
              showIcon
              role="alert"
              message={t('刷新列表失败，当前仍显示上次的数据')}
              description={pageError}
              action={
                <Button size="small" onClick={() => void refresh()}>
                  {t('重试')}
                </Button>
              }
              style={{ marginBottom: 12 }}
            />
          )}
          <TableContent
            auditMode={auditMode}
            fields={displayFields}
            data={tableData}
            loading={loading}
            pkField={pkField}
            treeField={treeField}
            leadingColumns={leadingColumns}
            extraColumns={extraColumns}
            canView={canView}
            canEdit={canEdit}
            canDelete={canDelete}
            softDeleteField={softDeleteField}
            selectable={enableSelect}
            pageQuery={searchParams}
            type={type}
            readOnly={!!pageSetting?.isReadOnly}
            onToggled={() => void refresh()}
            activateFields={extension?.rowLink?.fields}
            activateTitle={extension?.rowLink?.title}
            onActivate={(_field, row, event) => openRowLink(row, event)}
            onDataAction={handleDataAction}
            onFilterLink={handleFilterLink}
            confirmDelete={confirmDelete}
            doubleClickEdit={doubleClickEdit}
            selectedKeys={selectedKeys}
            onSelectChange={setSelectedKeys}
            onView={handleViewRow}
            onEdit={handleEditRow}
            onDelete={handleDeleteRow}
            onRestore={handleRestoreRow}
            onMoveUp={(row) => handleMoveNode(row, 'Up')}
            onMoveDown={(row) => handleMoveNode(row, 'Down')}
            rowActions={rowActions}
            onSortChange={handleSortChange}
            sortField={sortState.field}
            sortDesc={sortState.desc}
            statData={statData}
            fixedFields={fixedFields}
            rowClassName={extension?.rowClassName}
            rowBadge={(row) => (pendingForRow(row) ? t('重试') : undefined)}
            emptyText={
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('暂无数据')}>
                {canImport && !embedded ? (
                  <Button onClick={handleImport}>{t('导入')}</Button>
                ) : undefined}
              </Empty>
            }
          />
          <div className="cube-table-footer">
            <ListPagination
              total={pagination.totalCount}
              current={pagination.pageIndex}
              pageSize={pagination.pageSize}
              onChange={handlePageChange}
            />
          </div>
        </>
      )}

      {/* 导入：隐藏文件选择框 */}
      <input ref={importInputRef} type="file" accept=".xls,.xlsx,.csv,.json,.zip" style={{ display: 'none' }} onChange={onImportFileChange} />

      {/* 页面开发与定制（K-07/SPA-67）：仅开发模式 + 系统管理员可用 */}
      {canDevelop && !embedded && <CustomizeDrawer open={customizeOpen} type={type} onClose={() => setCustomizeOpen(false)} />}

      {/* 新增/编辑弹窗：页面扩展提供自定义表单体时替换默认内容（META-6 M2） */}
      {dialog.open && extension?.renderForm ? (
        extension.renderForm({
          ...extensionCtx,
          row: dialog.mode === 'edit' ? (dialog.row ?? null) : null,
          fields: formFields,
          preset: pagePreset,
          charts,
          reload: () => void refresh(),
          onSubmit: handleFormSubmit,
          onCancel: closeDialog,
        })
      ) : (
        <FormDialog
          open={dialog.open}
          title={dialog.mode === 'edit' ? t('编辑') : t('新增')}
          mode={dialog.mode}
          fields={formFields}
          row={dialog.row}
          apiPrefix={type}
          formPreset={pagePreset?.form}
          renderFooter={(info) => (
            <Space align="center" wrap>
              <Button onClick={info.onCancel} disabled={formLoading || info.loading}>
                {info.cancelText}
              </Button>
              <Button
                type="primary"
                htmlType="submit"
                form={info.submitForm}
                loading={formLoading || info.loading}
                disabled={info.loading}
              >
                {info.okText}
              </Button>
            </Space>
          )}
          // 新增弹窗用地址栏参数预填（如 ?tenantId=5 进入租户关系新增，SPA-63r）
          initialQuery={dialog.mode === 'add' ? urlQuery : undefined}
          submitting={formLoading}
          onSubmit={handleFormSubmit}
          onCancel={closeDialog}
        />
      )}

      {/* 详情弹窗（操作列「查看」） */}
      <DetailDialog
        open={detailDialog.open}
        apiPrefix={type}
        id={
          detailDialog.row
            ? ((getValueByKey(detailDialog.row, pkField) ?? getValueByKey(detailDialog.row, 'id')) as string | number | null)
            : null
        }
        fields={detailFields.length ? detailFields : listFields}
        linkFields={listFields}
        row={detailDialog.row}
        onClose={() => setDetailDialog({ open: false, row: null })}
      />

      {/* 角色页：权限配置弹窗（操作列「权限」按钮） */}
      {isRole && (
        <PermissionDialog
          open={permDialog.open}
          roleId={
            permDialog.row
              ? ((getValueByKey(permDialog.row, pkField) ?? getValueByKey(permDialog.row, 'id')) as number)
              : undefined
          }
          roleName={permDialog.row ? String(getValueByKey(permDialog.row, 'Name') ?? '') : undefined}
          onClose={() => setPermDialog({ open: false, row: null })}
          onSaved={() => void refresh()}
        />
      )}
    </>
  );

  // 嵌入模式：宿主页面（用户详情 Tab 等）已有卡片容器，这里只渲染列表本体
  if (embedded) return <div className="cube-entity-embedded">{content}</div>;

  return (
    <>
      <PageHeader
        title={pageTitle}
        remark={pageRemark}
        description={pagination.totalCount > 0 ? t('共 {{count}} 条', { count: pagination.totalCount }) : undefined}
      />
      {/* 列表上方：指标卡 + 常驻图表，声明来自 meta.cards / meta.charts。
          卡片绑定 chart 时点卡片打开对应图表（与 Vue 侧一致） */}
      <CardRow
        items={visual.boardCards}
        charts={charts}
        api={type}
        query={withFixed(searchParams)}
      />
      <ChartBoard items={visual.boardCharts} api={type} query={withFixed(searchParams)} />
      <Card className="cube-entity-card" size="small" styles={{ body: { paddingTop: 8 } }}>
        {content}
      </Card>
      {/* 列表下方：次级摘要卡，如分类构成 */}
      <CardRow items={visual.bottomCards} charts={charts} api={type} query={withFixed(searchParams)} />
      <ChartBoard items={visual.chartsByZone.bottom} api={type} query={withFixed(searchParams)} />
    </>
  );
}

// ── 导出辅助（对齐 Vue core/views/index.vue）──────────────────────

/** 触发浏览器下载 Blob */
function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** 根据响应 content-type 推断导出文件扩展名 */
function blobExt(contentType: string): string {
  if (contentType.includes('csv')) return '.csv';
  if (contentType.includes('json')) return '.json';
  if (contentType.includes('zip')) return '.zip';
  // xlsx 的 content-type 为 ...openxmlformats...spreadsheetml.sheet，内含 "xml" 子串，必须在 xml 之前识别
  if (contentType.includes('spreadsheetml') || contentType.includes('excel')) return '.xlsx';
  if (contentType.includes('xml')) return '.xml';
  return '.bin';
}

/** 根据文件扩展名识别导入格式（C-07：一个入口自动识别 Excel/Csv/Json/Zip） */
export function resolveImportFormat(fileName: string): string {
  const ext = (fileName.split('.').pop() ?? '').toLowerCase();
  switch (ext) {
    case 'xls':
    case 'xlsx':
      return 'Excel';
    case 'csv':
      return 'Csv';
    case 'json':
      return 'Json';
    case 'zip':
      return 'Zip';
    default:
      return ext ? ext.toUpperCase() : '-';
  }
}

/** 生成时间戳文件名片段（yyyyMMddHHmmss） */
function dateStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
