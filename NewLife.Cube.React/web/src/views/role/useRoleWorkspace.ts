/**
 * 角色权限工作区状态编排：
 * - 按 roleId 加载权限树（请求版本号丢弃过期响应，加载中不展示上一角色的矩阵与草稿）
 * - 初始快照 / 草稿分离；切换角色只在外部确认后传入新 roleId，草稿不会自动落库
 * - 恢复草稿、折叠展开、整树/父级快捷（复用 permission.ts 的受限合并口径）
 * - 保存：仅脏且非保存中可提交；保存途中切角色不影响新角色；成功后基线改为本次提交快照，
 *   失败保留草稿与错误，可再次保存重试。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t } from '@/i18n';
import {
  applyQuickGrantToAll,
  applyQuickGrantToBranch,
  isRestrictedFlag,
  serializePermissions,
  type PermissionNode,
  type QuickMode,
} from '@/views/list/utils/permission';
import { fetchRolePermissionTree, saveRolePermission } from './roleApi';
import { roleT } from './roleMessages';
import {
  branchRowIds,
  buildInitialGranted,
  buildPermissionMatrix,
  cloneGrantedMap,
  countGrantedFlags,
  isPermissionDirty,
  setPermissionFlag,
  visiblePermissionRows,
  type RoleGrantedMap,
} from './roleLogic';

/** 提示通道（页面注入 antd message，测试可注入假实现） */
export interface RoleWorkspaceNotify {
  success: (message: string) => void;
  error: (message: string) => void;
}

export interface RoleWorkspaceOptions {
  /** 当前选中的角色编号；null 表示未选择 */
  roleId: number | null;
  /** 当前账号是否可编辑权限（无更新权限 / 只读页为 false） */
  canEdit: boolean;
  /** 读取权限树（默认走 roleApi） */
  fetchTree?: (roleId: number) => Promise<{ tree: PermissionNode[]; restricted?: unknown }>;
  /** 保存权限串（默认走 roleApi） */
  savePermission?: (roleId: number, permission: string) => Promise<void>;
  notify?: RoleWorkspaceNotify;
  /** 保存成功后的回调（刷新左侧角色列表的权限数等） */
  onSaved?: (roleId: number) => void;
}

const NOOP_NOTIFY: RoleWorkspaceNotify = { success: () => {}, error: () => {} };
const EMPTY_TREE: PermissionNode[] = [];
const EMPTY_MAP: RoleGrantedMap = {};

export function useRoleWorkspace(options: RoleWorkspaceOptions) {
  const { roleId, canEdit } = options;

  const fetchRef = useRef(options.fetchTree ?? fetchRolePermissionTree);
  fetchRef.current = options.fetchTree ?? fetchRolePermissionTree;
  const saveRef = useRef(options.savePermission ?? saveRolePermission);
  saveRef.current = options.savePermission ?? saveRolePermission;
  const notifyRef = useRef(options.notify ?? NOOP_NOTIFY);
  notifyRef.current = options.notify ?? NOOP_NOTIFY;
  const onSavedRef = useRef(options.onSaved);
  onSavedRef.current = options.onSaved;

  const [tree, setTree] = useState<PermissionNode[]>([]);
  const [restricted, setRestricted] = useState(false);
  const [initial, setInitial] = useState<RoleGrantedMap>({});
  const [draft, setDraft] = useState<RoleGrantedMap>({});
  const [collapsedIds, setCollapsedIds] = useState<Set<number>>(() => new Set<number>());
  /** 当前 tree/draft 状态属于哪个角色；与 roleId prop 不一致时返回空矩阵与加载态，避免闪现上一角色权限 */
  const [loadedRoleId, setLoadedRoleId] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const versionRef = useRef(0);
  const roleIdRef = useRef<number | null>(roleId);
  const canEditRef = useRef(canEdit);
  const loadingRef = useRef(false);
  const loadErrorRef = useRef(false);
  const savingRef = useRef(false);
  const treeRef = useRef<PermissionNode[]>([]);
  const restrictedRef = useRef(false);
  const initialRef = useRef<RoleGrantedMap>({});
  const draftRef = useRef<RoleGrantedMap>({});

  const loadRole = useCallback((id: number | null) => {
    const version = ++versionRef.current;
    roleIdRef.current = id;

    // 切换角色先清空矩阵/草稿/错误，加载期间不把旧角色权限误显示或误保存到新角色
    treeRef.current = [];
    restrictedRef.current = false;
    initialRef.current = {};
    draftRef.current = {};
    loadingRef.current = id !== null;
    loadErrorRef.current = false;
    savingRef.current = false;
    setLoadedRoleId(null);
    setTree([]);
    setRestricted(false);
    setInitial({});
    setDraft({});
    setCollapsedIds(new Set<number>());
    setLoadError(false);
    setLoading(id !== null);
    setSaving(false);
    setSaveError(null);

    if (id === null) return;

    Promise.resolve()
      .then(() => fetchRef.current(id))
      .then((result) => {
        if (version !== versionRef.current) return;
        const nextTree = Array.isArray(result?.tree) ? result.tree : [];
        const base = buildInitialGranted(nextTree);
        treeRef.current = nextTree;
        restrictedRef.current = isRestrictedFlag(result?.restricted);
        initialRef.current = base;
        draftRef.current = cloneGrantedMap(base);
        setTree(nextTree);
        setRestricted(restrictedRef.current);
        setInitial(base);
        setDraft(cloneGrantedMap(base));
        setCollapsedIds(new Set<number>());
        setLoadedRoleId(id);
        loadErrorRef.current = false;
        setLoadError(false);
      })
      .catch(() => {
        if (version !== versionRef.current) return;
        treeRef.current = [];
        restrictedRef.current = false;
        initialRef.current = {};
        draftRef.current = {};
        loadErrorRef.current = true;
        setTree([]);
        setRestricted(false);
        setInitial({});
        setDraft({});
        setLoadedRoleId(id);
        setLoadError(true);
        notifyRef.current.error(roleT('rolePage.treeLoadFailed'));
      })
      .finally(() => {
        if (version !== versionRef.current) return;
        loadingRef.current = false;
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    loadRole(roleId);
    return () => {
      // 角色变化或卸载时让尚未返回的旧请求失效
      versionRef.current += 1;
    };
  }, [roleId, loadRole]);

  // roleId 刚变化、加载 effect 尚未执行的这一帧：按新角色返回空矩阵/加载态，不展示上一角色数据
  const sameRole = roleId !== null && loadedRoleId === roleId;
  const activeTree = sameRole ? tree : EMPTY_TREE;
  const activeDraft = sameRole ? draft : EMPTY_MAP;
  const activeInitial = sameRole ? initial : EMPTY_MAP;
  const activeRestricted = sameRole && restricted;
  const effectiveLoading = roleId !== null && (!sameRole || loading);
  const effectiveLoadError = sameRole && loadError;
  const effectiveSaveError = sameRole ? saveError : null;

  // 渲染期同步最新 props/有效 state 到 ref，供异步保存与并发保护读取
  roleIdRef.current = roleId;
  canEditRef.current = canEdit;
  loadingRef.current = effectiveLoading;
  loadErrorRef.current = effectiveLoadError;
  treeRef.current = activeTree;
  restrictedRef.current = activeRestricted;
  initialRef.current = activeInitial;
  draftRef.current = activeDraft;

  const matrix = useMemo(() => buildPermissionMatrix(activeTree), [activeTree]);
  const visibleRows = useMemo(
    () => visiblePermissionRows(matrix.rows, collapsedIds),
    [matrix, collapsedIds],
  );
  const dirty = useMemo(() => sameRole && isPermissionDirty(activeDraft, activeInitial), [sameRole, activeDraft, activeInitial]);
  const grantedCount = useMemo(
    () => (sameRole ? countGrantedFlags(activeTree, activeDraft) : 0),
    [sameRole, activeTree, activeDraft],
  );
  const totalFlags = matrix.totalFlags;

  const canModify = canEdit && !effectiveLoading && !effectiveLoadError;

  const updateDraft = useCallback((next: RoleGrantedMap) => {
    draftRef.current = next;
    setDraft(next);
    setSaveError(null);
  }, []);

  /** 切换单个权限位（无编辑权限/加载中/加载失败时不生效） */
  const toggleFlag = useCallback(
    (rowId: number, flagValue: number, on: boolean) => {
      if (!canEditRef.current || loadingRef.current || loadErrorRef.current) return;
      const next = setPermissionFlag(draftRef.current, rowId, flagValue, on);
      updateDraft(next);
    },
    [updateDraft],
  );

  /** 整棵树快捷授权：all / readonly / none（受限模式只合并 flags 内的位） */
  const grantAll = useCallback(
    (mode: QuickMode) => {
      if (!canEditRef.current || loadingRef.current || loadErrorRef.current) return;
      const next = applyQuickGrantToAll(treeRef.current, draftRef.current, mode, restrictedRef.current);
      updateDraft(next);
    },
    [updateDraft],
  );

  /** 父级整组快捷授权：本节点 + 所有子孙（受限模式只合并 flags 内的位） */
  const grantBranch = useCallback(
    (rowId: number, mode: QuickMode) => {
      if (!canEditRef.current || loadingRef.current || loadErrorRef.current) return;
      const next = applyQuickGrantToBranch(
        treeRef.current,
        draftRef.current,
        rowId,
        mode,
        restrictedRef.current,
      );
      updateDraft(next);
    },
    [updateDraft],
  );

  /** 恢复草稿到上次加载/保存的初始快照 */
  const restoreDraft = useCallback(() => {
    if (
      !canEditRef.current ||
      savingRef.current ||
      loadingRef.current ||
      loadErrorRef.current
    ) {
      return;
    }
    const next = cloneGrantedMap(initialRef.current);
    draftRef.current = next;
    setDraft(next);
    setSaveError(null);
  }, []);

  const toggleCollapse = useCallback((rowId: number) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(rowId)) next.delete(rowId);
      else next.add(rowId);
      return next;
    });
  }, []);

  const expandAll = useCallback(() => {
    setCollapsedIds(new Set<number>());
  }, []);

  const collapseAll = useCallback(() => {
    setCollapsedIds(new Set(branchRowIds(matrix.rows)));
  }, [matrix]);

  const retryTree = useCallback(() => {
    if (roleIdRef.current === null) return;
    loadRole(roleIdRef.current);
  }, [loadRole]);

  const isChecked = useCallback(
    (rowId: number, flagValue: number) => sameRole && ((activeDraft[rowId] ?? 0) & flagValue) !== 0,
    [sameRole, activeDraft],
  );

  /** 单个权限位是否禁用：受限模式后端已把 flags 过滤为自己拥有的位，不再按位禁用 */
  const isFlagDisabled = useCallback(
    (_flagValue?: number) => !canEdit || effectiveLoading || effectiveLoadError,
    [canEdit, effectiveLoading, effectiveLoadError],
  );

  const save = useCallback(async (): Promise<boolean> => {
    const id = roleIdRef.current;
    if (
      !canEditRef.current ||
      savingRef.current ||
      id === null ||
      loadingRef.current ||
      loadErrorRef.current
    ) {
      return false;
    }
    const currentDraft = draftRef.current;
    if (!isPermissionDirty(currentDraft, initialRef.current)) return false;

    const payload = serializePermissions(currentDraft);
    const snapshot = cloneGrantedMap(currentDraft);
    const version = versionRef.current;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);

    try {
      await saveRef.current(id, payload);
      // 只把「本次提交的快照」记为基线：保存途中若继续修改草稿，仍保持未保存状态
      if (version === versionRef.current && roleIdRef.current === id) {
        initialRef.current = snapshot;
        setInitial(snapshot);
      }
      notifyRef.current.success(t('权限保存成功'));
      onSavedRef.current?.(id);
      return true;
    } catch (err) {
      if (version === versionRef.current && roleIdRef.current === id) {
        setSaveError((err as Error)?.message || roleT('rolePage.saveFailed'));
      }
      notifyRef.current.error(roleT('rolePage.saveFailed'));
      return false;
    } finally {
      // 已切到别的角色时，由新角色的加载流程管理 saving 状态，旧请求不再回写
      if (version === versionRef.current && roleIdRef.current === id) {
        savingRef.current = false;
        setSaving(false);
      }
    }
  }, []);

  return {
    tree: activeTree,
    matrix,
    visibleRows,
    collapsedIds,
    restricted: activeRestricted,
    loading: effectiveLoading,
    loadError: effectiveLoadError,
    saving,
    saveError: effectiveSaveError,
    dirty,
    grantedCount,
    totalFlags,
    canEdit,
    canModify,
    toggleFlag,
    grantAll,
    grantBranch,
    restoreDraft,
    toggleCollapse,
    expandAll,
    collapseAll,
    retryTree,
    isChecked,
    isFlagDisabled,
    save,
  };
}

export type RoleWorkspaceState = ReturnType<typeof useRoleWorkspace>;
