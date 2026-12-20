/**
 * 角色权限工作区纯逻辑单测：矩阵、计数、草稿脏判定、受限合并（复用 permission.ts）、
 * 折叠可见性、角色摘要与数据范围只读展示数据。
 */
import { describe, expect, it } from 'vitest';
import {
  PERMISSION_ALL,
  applyQuickGrantToAll,
  applyQuickGrantToBranch,
  serializePermissions,
  type PermissionNode,
} from '@/views/list/utils/permission';
import {
  branchRowIds,
  buildInitialGranted,
  buildPermissionMatrix,
  cloneGrantedMap,
  countGrantedFlags,
  countPermissionFlags,
  extractDataScopeOptions,
  isPermissionDirty,
  mergeDataScopeOptions,
  parseDataScope,
  resolveDataScopeValue,
  roleIdOf,
  setPermissionFlag,
  toRoleSummary,
  visiblePermissionRows,
} from '../roleLogic';

/**
 * 与真实后端同形的权限树：
 * - 1 号「系统管理」是只有 flags=[] 的分支，granted=All；
 * - 12 号「应用」flags 只有 查看/修改，但 granted 带 8（模拟受限模式下系统管理员额外授予的位）；
 * - 121「应用日志」带额外权限位 16；2「报表」带 32。
 */
const TREE: PermissionNode[] = [
  {
    id: 1,
    name: 'Admin',
    displayName: '系统管理',
    flags: [],
    granted: PERMISSION_ALL,
    children: [
      {
        id: 11,
        name: 'User',
        displayName: '用户',
        flags: [
          { value: 1, name: '查看' },
          { value: 2, name: '添加' },
          { value: 4, name: '修改' },
          { value: 8, name: '删除' },
        ],
        granted: 1 | 2,
      },
      {
        id: 12,
        name: 'App',
        displayName: '应用',
        flags: [
          { value: 1, name: '查看' },
          { value: 4, name: '修改' },
        ],
        granted: 1 | 8,
        children: [
          {
            id: 121,
            name: 'AppLog',
            displayName: '应用日志',
            flags: [
              { value: 1, name: '查看' },
              { value: 16, name: '审批' },
            ],
            granted: 16,
          },
        ],
      },
    ],
  },
  {
    id: 2,
    name: 'Report',
    displayName: '报表',
    flags: [
      { value: 1, name: '查看' },
      { value: 32, name: '导出' },
    ],
    granted: 0,
  },
];

describe('角色权限矩阵（roleLogic）', () => {
  it('多级树按先序铺平行，保留 depth/parentId/isBranch/subtreeIds', () => {
    const matrix = buildPermissionMatrix(TREE);

    expect(matrix.rows.map((row) => [row.id, row.depth, row.parentId])).toEqual([
      [1, 0, null],
      [11, 1, 1],
      [12, 1, 1],
      [121, 2, 12],
      [2, 0, null],
    ]);
    expect(matrix.rows.map((row) => row.isBranch)).toEqual([true, false, true, false, false]);
    expect(matrix.rows[0].subtreeIds).toEqual([1, 11, 12, 121]);
    expect(matrix.rows[2].subtreeIds).toEqual([12, 121]);
    expect(matrix.rows[2].name).toBe('App');
    expect(matrix.rows[2].displayName).toBe('应用');
    expect(matrix.rows[0].displayName).toBe('系统管理');
  });

  it('列 = 所有节点 flags 并集按数值升序；节点缺某权限位时 flagNames 无该键（界面渲染 –），但保留 granted 额外位', () => {
    const matrix = buildPermissionMatrix(TREE);

    expect(matrix.columns).toEqual([
      { value: 1, name: '查看' },
      { value: 2, name: '添加' },
      { value: 4, name: '修改' },
      { value: 8, name: '删除' },
      { value: 16, name: '审批' },
      { value: 32, name: '导出' },
    ]);
    // 首页/应用 都没有「添加」；应用虽 granted 带 8，但自身不提供删除位
    expect(matrix.rows[0].flagNames).toEqual({});
    expect(matrix.rows[2].flagNames[2]).toBeUndefined();
    expect(matrix.rows[2].flagNames[8]).toBeUndefined();
    expect(matrix.rows[2].flagNames[1]).toBe('查看');
    expect(matrix.rows[3].flagNames[16]).toBe('审批');
    expect(matrix.totalFlags).toBe(0 + 4 + 2 + 2 + 2);
  });

  it('容忍空树、缺 flags/children 与重复/非法 id，不伪造权限位', () => {
    expect(buildPermissionMatrix([])).toEqual({ columns: [], rows: [], totalFlags: 0 });

    const broken = [
      { id: 3, name: 'NoFlags' },
      { id: 'x', name: 'BadId' },
      { id: 3, name: 'Duplicate' },
      { id: 4, displayName: 'OnlyDisplay', children: undefined, flags: [{ value: 'bad', name: 'x' }] },
    ] as unknown as PermissionNode[];
    const matrix = buildPermissionMatrix(broken);
    expect(matrix.rows.map((row) => row.id)).toEqual([3, 4]);
    expect(matrix.rows[0].flagNames).toEqual({});
    expect(matrix.rows[1].displayName).toBe('OnlyDisplay');
    expect(matrix.columns).toEqual([]);
    expect(matrix.totalFlags).toBe(0);
  });

  it('折叠父级隐藏全部后代；branchRowIds 只列分支', () => {
    const rows = buildPermissionMatrix(TREE).rows;

    expect(visiblePermissionRows(rows, new Set()).map((row) => row.id)).toEqual([1, 11, 12, 121, 2]);
    expect(visiblePermissionRows(rows, new Set([12])).map((row) => row.id)).toEqual([1, 11, 12, 2]);
    expect(visiblePermissionRows(rows, new Set([1])).map((row) => row.id)).toEqual([1, 2]);
    expect(visiblePermissionRows(rows, new Set([1, 12])).map((row) => row.id)).toEqual([1, 2]);
    expect(branchRowIds(rows)).toEqual([1, 12]);
  });
});

describe('角色权限草稿（roleLogic）', () => {
  it('按 granted 初始化位图并完整保留 flags 之外的位；深拷贝隔离', () => {
    const initial = buildInitialGranted(TREE);
    expect(initial).toEqual({ 1: PERMISSION_ALL, 11: 3, 12: 9, 121: 16 });

    const copy = cloneGrantedMap(initial);
    copy[12] = 0;
    expect(initial[12]).toBe(9);
  });

  it('权限串按菜单 id 升序、All 转 -1，稳定用于脏判定', () => {
    const initial = buildInitialGranted(TREE);
    expect(serializePermissions(initial)).toBe('1#-1,11#3,12#9,121#16');
    expect(isPermissionDirty(cloneGrantedMap(initial), initial)).toBe(false);
  });

  it('切换单个权限位不修改入参；清零删除条目；脏判定可随往返切换恢复', () => {
    const initial = buildInitialGranted(TREE);
    const off = setPermissionFlag(initial, 11, 2, false);
    expect(off[11]).toBe(1);
    expect(initial[11]).toBe(3);
    expect(isPermissionDirty(off, initial)).toBe(true);

    const onAgain = setPermissionFlag(off, 11, 2, true);
    expect(isPermissionDirty(onAgain, initial)).toBe(false);

    const cleared = setPermissionFlag({ 11: 1 }, 11, 1, false);
    expect(cleared).toEqual({});

    // All 位图清一个位再开回来，按保存串比较应恢复干净
    const allOff = setPermissionFlag(initial, 1, 2, false);
    expect(allOff[1]).not.toBe(PERMISSION_ALL);
    expect(isPermissionDirty(allOff, initial)).toBe(true);
    const allBack = setPermissionFlag(allOff, 1, 2, true);
    expect(isPermissionDirty(allBack, initial)).toBe(false);
  });

  it('已选计数只统计节点实际提供的权限位（不把 granted 额外位算进去）', () => {
    const initial = buildInitialGranted(TREE);
    expect(countGrantedFlags(TREE, initial)).toBe(4);
    expect(countGrantedFlags(TREE, setPermissionFlag(initial, 11, 4, true))).toBe(5);
    expect(countGrantedFlags(TREE, {})).toBe(0);

    const all = applyQuickGrantToAll(TREE, initial, 'all', false);
    expect(countGrantedFlags(TREE, all)).toBe(buildPermissionMatrix(TREE).totalFlags);
  });
});

describe('整树/父级快捷授权（与 PermissionDialog 共用 permission.ts 的受限合并口径）', () => {
  it('非受限整树：全部=All(-1)、只读=1、清空=删除，全串按 id 升序', () => {
    const initial = buildInitialGranted(TREE);

    const all = applyQuickGrantToAll(TREE, initial, 'all', false);
    expect(Object.keys(all).map(Number).sort((a, b) => a - b)).toEqual([1, 2, 11, 12, 121]);
    expect(Object.values(all).every((mask) => mask === PERMISSION_ALL)).toBe(true);
    expect(serializePermissions(all)).toBe('1#-1,2#-1,11#-1,12#-1,121#-1');

    const read = applyQuickGrantToAll(TREE, initial, 'readonly', false);
    expect(serializePermissions(read)).toBe('1#1,2#1,11#1,12#1,121#1');

    expect(applyQuickGrantToAll(TREE, initial, 'none', false)).toEqual({});
  });

  it('非受限父级：只作用于本节点与子孙，不碰兄弟分支', () => {
    const initial = buildInitialGranted(TREE);
    const branchAll = applyQuickGrantToBranch(TREE, initial, 12, 'all', false);
    expect(branchAll[11]).toBe(3);
    expect(branchAll[1]).toBe(PERMISSION_ALL);
    expect(branchAll[12]).toBe(PERMISSION_ALL);
    expect(branchAll[121]).toBe(PERMISSION_ALL);

    const branchNone = applyQuickGrantToBranch(TREE, initial, 12, 'none', false);
    expect(branchNone[11]).toBe(3);
    expect(branchNone[12]).toBeUndefined();
    expect(branchNone[121]).toBeUndefined();
    // 不存在的菜单原样返回
    expect(applyQuickGrantToBranch(TREE, initial, 999, 'all', false)).toEqual(initial);
  });

  it('受限整树：全部只把 flags 内位或入；只读只降级 flags 内可写位；清空只剔除 flags 内位，越权位保留', () => {
    const initial = buildInitialGranted(TREE); // {1:All,11:3,12:9,121:16}

    const all = applyQuickGrantToAll(TREE, initial, 'all', true);
    expect(all[1]).toBe(PERMISSION_ALL); // flags 为空：保持
    expect(all[11]).toBe(15);
    expect(all[12]).toBe(13); // 1|4|8，保留 8
    expect(all[121]).toBe(17);
    expect(all[2]).toBe(33);
    expect(serializePermissions(all)).toBe('1#-1,2#33,11#15,12#13,121#17');

    const read = applyQuickGrantToAll(TREE, initial, 'readonly', true);
    expect(read[11]).toBe(1);
    expect(read[12]).toBe(9); // 保留越权位 8
    expect(read[121]).toBe(1);
    expect(read[2]).toBe(1);
    expect(read[1]).toBe(PERMISSION_ALL); // flags 为空，无查看位可降级，保持原值
    expect(serializePermissions(read)).toBe('1#-1,2#1,11#1,12#9,121#1');

    const none = applyQuickGrantToAll(TREE, initial, 'none', true);
    // 11 的位全在 flags 内 → 清空；12 的 8 在 flags 外 → 保留；121 全在 flags 内 → 清空
    expect(none).toEqual({ 1: PERMISSION_ALL, 12: 8 });
    expect(serializePermissions(none)).toBe('1#-1,12#8');
  });

  it('受限父级「清空/只读/全部」只改子树内 flags 位，兄弟分支与越权位不动', () => {
    const initial = buildInitialGranted(TREE);

    const branchNone = applyQuickGrantToBranch(TREE, initial, 12, 'none', true);
    expect(branchNone).toEqual({ 1: PERMISSION_ALL, 11: 3, 12: 8 });
    expect(branchNone[11]).toBe(3); // 兄弟节点不动

    const branchRead = applyQuickGrantToBranch(TREE, initial, 12, 'readonly', true);
    expect(branchRead[12]).toBe(9);
    expect(branchRead[121]).toBe(1);
    expect(branchRead[11]).toBe(3);
  });
});

describe('角色摘要与数据范围只读展示', () => {
  it('角色摘要大小写不敏感读取字段，缺字段不造值', () => {
    const summary = toRoleSummary({
      id: 7,
      name: '审计员',
      remark: '只读审计',
      isSystem: false,
      enable: false,
      type: '2',
      dataScope: '3',
      permission: '1#3,2#8',
    });
    expect(summary).toEqual({
      id: 7,
      name: '审计员',
      remark: '只读审计',
      isSystem: false,
      enabled: false,
      type: 2,
      dataScope: 3,
      permissionCount: 3,
    });

    const empty = toRoleSummary(null);
    expect(empty.id).toBe(0);
    expect(empty.enabled).toBe(true);
    expect(empty.permissionCount).toBeNull();
    expect(empty.dataScope).toBeNull();
    expect(roleIdOf(undefined)).toBe(0);
  });

  it('权限串统计按无符号 32 位计数：All(-1) 不再显示为 0', () => {
    expect(countPermissionFlags('1#-1')).toBe(32);
    expect(countPermissionFlags('1#3,2#8')).toBe(3);
    expect(countPermissionFlags('')).toBe(0);
    expect(countPermissionFlags('1#0,x#bad')).toBe(0);
    expect(countPermissionFlags(null)).toBeNull();
    expect(countPermissionFlags(undefined)).toBeNull();
  });

  it('DataScope 解析兼容 0..4、数字串；未知/越界/null 返回 null 不造默认值', () => {
    expect([0, 1, 2, 3, 4].map((value) => parseDataScope(value))).toEqual([0, 1, 2, 3, 4]);
    expect(parseDataScope('2')).toBe(2);
    expect(parseDataScope(' 4 ')).toBe(4);
    expect(parseDataScope(-1)).toBeNull();
    expect(parseDataScope(5)).toBeNull();
    expect(parseDataScope(2.5)).toBeNull();
    expect(parseDataScope('')).toBeNull();
    expect(parseDataScope('all')).toBeNull();
    expect(parseDataScope(null)).toBeNull();
    expect(parseDataScope(undefined)).toBeNull();
  });

  it('优先读取后端 DataScope.dataSource；非法项过滤；缺档由本地兜底补齐为五档', () => {
    const remote = extractDataScopeOptions([
      { name: 'Name', dataSource: { 0: '名字' } },
      {
        name: 'dataScope',
        dataSource: { 0: '后端-全部', 2: '后端-本部门', 9: '越界', x: '非法', 4: '' },
      },
    ]);
    expect(remote).toEqual([
      { value: 0, label: '后端-全部' },
      { value: 2, label: '后端-本部门' },
      { value: 4, label: '' },
    ]);
    expect(extractDataScopeOptions(undefined)).toEqual([]);
    expect(extractDataScopeOptions([{ name: 'DataScope', dataSource: undefined }])).toEqual([]);

    const fallback = (value: number) => `本地-${value}`;
    expect(mergeDataScopeOptions(remote, fallback)).toEqual([
      { value: 0, label: '后端-全部' },
      { value: 1, label: '本地-1' },
      { value: 2, label: '后端-本部门' },
      { value: 3, label: '本地-3' },
      { value: 4, label: '本地-4' },
    ]);
    expect(mergeDataScopeOptions([], fallback).map((item) => item.label)).toEqual([
      '本地-0',
      '本地-1',
      '本地-2',
      '本地-3',
      '本地-4',
    ]);
  });

  it('DataScope 行值兼容数字、数字串与本地化标签；未知返回 null', () => {
    const options = mergeDataScopeOptions([], (value) => `范围${value}`);
    expect(resolveDataScopeValue(3, options)).toBe(3);
    expect(resolveDataScopeValue('4', options)).toBe(4);
    expect(resolveDataScopeValue('范围2', options)).toBe(2);
    expect(resolveDataScopeValue(' 范围1 ', options)).toBe(1);
    expect(resolveDataScopeValue('未知范围', options)).toBeNull();
    expect(resolveDataScopeValue(null, options)).toBeNull();
    expect(resolveDataScopeValue(undefined, options)).toBeNull();
  });
});
