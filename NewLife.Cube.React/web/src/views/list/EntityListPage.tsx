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
 *   - ChartView      图表视图（表格/图表 Segmented 切换，规范 §7.6）
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Card } from 'antd';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ToolbarItem } from '@newlifex/cube';
import { getValueByKey, parseUrlQuery } from '@/utils/url';
import { mapUrlParamsToSearchValues } from '@/utils/fieldControl';
import { toFieldMeta } from '@/types/field';
import { api } from '@/api';
import { usePageStore } from '@/hooks/usePageStore';
import SearchBar from './components/SearchBar';
import Toolbar, { type ListViewMode } from './components/Toolbar';
import TableContent from './components/TableContent';
import ColumnSetting, { filterVisibleFields } from './components/ColumnSetting';
import { applyColumnPrefs, loadColumnPrefs, type ColumnPrefs } from './utils/columnPrefs';
import { resolveInitialSort } from './utils/sort';
import { detectTreeField } from './utils/treeData';
import { getPageExtension } from '@/rendering/pageExtensions';
import { clearAiListQuery, setAiListQuery } from '@/components/ai/aiContext';
import ListPagination from './components/ListPagination';
import ChartView from './components/ChartView';
import FormDialog from '@/views/form/FormDialog';
import DetailDialog from '@/views/form/DetailDialog';
import { t } from '@/i18n';
import PermissionDialog from './components/PermissionDialog';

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
  const fixedQuery = useMemo(() => {
    if (!baseQuery) return null;
    const entries = Object.entries(baseQuery).filter(([, v]) => v !== undefined && v !== null && v !== '');
    return entries.length ? Object.fromEntries(entries) : null;
  }, [baseQuery]);
  /** 合并固定查询条件：宿主过滤条件覆盖同名搜索参数 */
  const withFixed = useCallback(
    (params?: Record<string, unknown>) => {
      const next = { ...(params ?? {}) };
      if (fixedQuery) Object.assign(next, fixedQuery);
      return next;
    },
    [fixedQuery],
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
  // 图表数据。必须在组件顶部无条件订阅（zustand selector 是 hook），
  // 不能在 JSX 条件分支内调用，否则切到图表视图时 hooks 数量变化触发 React #310
  const chartList = store((s) => s.chartList);

  // 查看权限：只读控制器或无可编辑权限时提供「查看」（规范 §7.9）
  const canView = !!pageSetting?.isReadOnly || !canEdit;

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

  // 软删除字段：列表字段含 Deleted/IsDelete/IsDeleted 布尔字段时启用「恢复」（规范 §7.9）
  const softDeleteField = useMemo(() => {
    const hit = listFields.find((f) => {
      const meta = toFieldMeta(f.field);
      return /^(deleted|isdelete|isdeleted)$/i.test(meta.name) && meta.typeName === 'Boolean';
    });
    return hit ? toFieldMeta(hit.field).name : undefined;
  }, [listFields]);

  // 树形列表父字段（LIST-17）：preset.treeBy 显式指定（false 关闭），否则按 ParentId 等命名自动识别
  const treeField = useMemo(() => {
    const presetTreeBy = pagePreset?.treeBy;
    if (presetTreeBy === false) return undefined;
    if (typeof presetTreeBy === 'string' && presetTreeBy) return presetTreeBy;
    return detectTreeField(listFields, pkField);
  }, [pagePreset, listFields, pkField]);

  // 页面扩展点（META-6 M2 混合页）：未注册时全部为 undefined，走默认渲染
  const extension = useMemo(() => getPageExtension(type), [type]);

  const [searchParams, setSearchParams] = useState<Record<string, unknown>>(() => ({ ...urlQuery }));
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
  const [permDialog, setPermDialog] = useState<{ open: boolean; row?: Record<string, unknown> | null }>({
    open: false,
    row: null,
  });
  const [view, setView] = useState<ListViewMode>('table');
  const [canChart, setCanChart] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);

  // 页面加载：拉字段元数据 + 列表数据（携带 URL 查询参数，如工作台指标卡跳转）
  useEffect(() => {
    let cancelled = false;
    store
      .getState()
      .loadFields()
      .then(() => {
        if (cancelled) return;
        // orderByKey：数字主键默认降序。必须同时发送 desc=true，
        // 只发 sort 会被后端理解为升序，覆盖默认降序（对齐 MVC PageSetting.OrderByKey）
        const state = store.getState();
        const keySort = resolveInitialSort(state.pageSetting?.orderByKey, state.pkField);
        if (keySort) setSortState(keySort);
        return state.loadData(
          withFixed({
            ...urlQuery,
            ...(keySort ? { sort: keySort.field, desc: keySort.desc } : {}),
          }),
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, urlSearch]);

  // URL 查询参数变化（外部跳转携带新条件）时同步 searchParams，驱动 hasSearch/刷新等
  useEffect(() => {
    setSearchParams(Object.keys(urlQuery).length ? { ...urlQuery } : {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlSearch]);

  // AI 助手数据上下文：把当前筛选条件登记给全局助手（搜索条件在本地状态中，不在 URL）
  useEffect(() => {
    if (!embedded) setAiListQuery(type, searchParams);
    return () => {
      if (!embedded) clearAiListQuery(type);
    };
  }, [embedded, type, searchParams]);

  // 加载完成后回报总数（嵌入模式：父页面 Tab 标题显示条数）
  const prevLoadingRef = useRef(loading);
  useEffect(() => {
    if (prevLoadingRef.current && !loading) onLoaded?.(pagination.totalCount);
    prevLoadingRef.current = loading;
  }, [loading, onLoaded, pagination.totalCount]);

  // 图表能力探测：加载一次，无图表数据的页面不显示 表格/图表 视图切换（§7.6）
  useEffect(() => {
    let cancelled = false;
    store
      .getState()
      .loadChart()
      .then((list) => {
        if (!cancelled) setCanChart(list.length > 0);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const refresh = useCallback(() => {
    // 保留当前排序参数，刷新/删除后列表排序与表头箭头保持一致
    return store
      .getState()
      .loadData(withFixed({ ...searchParams, sort: sortState.field, desc: sortState.desc }))
      .catch(() => {});
  }, [store, searchParams, sortState, withFixed]);

  // 扩展点上下文与行内跳转（META-6）：未注册 rowLink 时 openRowLink 为空操作
  const extensionCtx = useMemo(
    () => ({ type, query: searchParams, selectedKeys, reload: () => void refresh() }),
    [type, searchParams, selectedKeys, refresh],
  );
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
    setSearchParams(params);
    // 搜索/重置时清空排序状态，避免表头箭头与后端排序参数不一致
    setSortState({ desc: false });
    store.getState().setPagination(1);
    void store.getState().loadData(withFixed(params));
  };

  const handleReset = () => {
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
  const rowActions = useMemo(() => {
    const base = [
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
    const ext = extension?.rowActions;
    if (!ext) return base.length ? base : undefined;
    return (row: Record<string, unknown>) => [
      ...base,
      ...(ext({ ...extensionCtx, row }) ?? []),
    ];
  }, [isRole, extension, extensionCtx, openRowLink]);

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

  const handleDeleteSelected = () => {
    const keys = selectedKeys.map(String);
    if (!keys.length) return;
    void store
      .getState()
      .deleteSelect(keys)
      .then(() => {
        message.success(t('删除成功'));
        setSelectedKeys([]);
        void refresh();
      })
      .catch((err) => {
        message.error((err as Error)?.message || t('删除失败'));
      });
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

  /** dataAction=action 的链接点击：发请求后刷新列表（对齐 MVC data-action），业务错误由 api-core 统一提示 */
  const handleDataAction = useCallback(
    async (url: string) => {
      try {
        await api.client.get(url);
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

  const onImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    void store
      .getState()
      .importFile(file)
      .then(() => {
        message.success(t('导入成功'));
        void refresh();
      });
  };

  /** 切换表格/图表视图：切到图表时重新拉取图表数据 */
  const handleViewChange = (v: ListViewMode) => {
    setView(v);
    if (v === 'chart') {
      void store.getState().loadChart().then((list) => {
        if (list.length) setCanChart(true);
        else setCanChart(false);
      });
    }
  };

  /** 删除当前查询条件下的全部数据（高级菜单，二次确认） */
  const handleDeleteAll = () => {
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
    try {
      if (dialog.mode === 'edit') {
        await store.getState().update(data);
      } else {
        await store.getState().add(data);
      }
      message.success(dialog.mode === 'edit' ? t('更新成功') : t('新增成功'));
      setDialog({ open: false, mode: 'add', row: null });
      void refresh();
    } catch (err) {
      message.error((err as Error)?.message || t('保存失败'));
    }
  };

  const editFieldsForDialog = editFields.length ? editFields : addFields;
  const formFields = dialog.mode === 'edit' ? editFieldsForDialog : addFields;

  // 外部 URL 查询参数 → 搜索控件值（回显到搜索区），如工作台指标卡跳转日志页 ?dtStart=...&success=false
  const searchInitialValues = useMemo(
    () => mapUrlParamsToSearchValues(urlQuery, searchFields.map((f) => toFieldMeta(f.field))),
    [urlQuery, searchFields],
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
  const closeDialog = () => setDialog({ open: false, mode: 'add', row: null });

  const content = (
    <>
      <SearchBar
        fields={searchFields}
        onSearch={handleSearch}
        onReset={handleReset}
        initialValues={searchInitialValues}
        extra={searchExtraNode}
      />
      {enableToolbar && (
        <Toolbar
          // 嵌入模式由宿主页面提供上下文：不提供新增/批量删除/导入/开发等页面级操作
          canAdd={canAdd && !embedded}
          canDelete={canDelete && !embedded}
          canExport={canExport}
          canImport={canImport && !embedded}
          canDevelop={canDevelop && !embedded}
          hasSearch={hasSearch}
          canChart={canChart}
          view={view}
          selectedCount={selectedKeys.length}
          onNew={handleNew}
          onDelete={handleDeleteSelected}
          onDeleteAll={handleDeleteAll}
          onExport={handleExport}
          onImport={handleImport}
          onBackup={handleBackup}
          onRestore={handleRestore}
          onBackupExport={handleBackupExport}
          onClear={handleClear}
          onViewChange={handleViewChange}
          onRefresh={() => void refresh()}
          metaToolbar={toolbar}
          pageQuery={searchParams}
          selectedKeys={selectedKeys}
          onMetaAction={handleMetaAction}
          columnSetting={
            <ColumnSetting type={type} allFields={orderedFields} visibleFields={visibleFieldNames} onChanged={reloadColumnPrefs} />
          }
          extra={toolbarExtraNode}
        />
      )}
      {view === 'chart' ? (
        <ChartView charts={chartList} />
      ) : (
        <>
          <TableContent
            fields={displayFields}
            data={tableData}
            loading={loading}
            pkField={pkField}
            treeField={treeField}
            extraColumns={extraColumns}
            canView={canView}
            canEdit={canEdit}
            canDelete={canDelete}
            softDeleteField={softDeleteField}
            selectable={enableSelect}
            pageQuery={searchParams}
            activateFields={extension?.rowLink?.fields}
            activateTitle={extension?.rowLink?.title}
            onActivate={(_field, row, event) => openRowLink(row, event)}
            onDataAction={handleDataAction}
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

      {/* 新增/编辑弹窗：页面扩展提供自定义表单体时替换默认内容（META-6 M2） */}
      {dialog.open && extension?.renderForm ? (
        extension.renderForm({
          ...extensionCtx,
          row: dialog.mode === 'edit' ? (dialog.row ?? null) : null,
          fields: formFields,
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
    // 页面名由顶栏面包屑/多标签承担，Card 不再重复标题（避免搜索区上方冗余占位）
    <Card className="cube-entity-card" size="small" styles={{ body: { paddingTop: 8 } }}>
      {content}
    </Card>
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

/** 生成时间戳文件名片段（yyyyMMddHHmmss） */
function dateStamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}
