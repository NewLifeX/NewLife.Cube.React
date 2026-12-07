/**
 * 页面开发与定制（K-07 / SPA-67）
 *
 * 清单要求「开发模式下为列表、表单、搜索和批量操作提供可定制的页面或扩展生成能力；
 * 结果可供开发者修改和接入」。
 *
 * 本皮肤的做法：
 * - 运行时扩展：`rendering/pageExtensions.ts` 的注册表已提供列表页插槽（自定义列/行操作/工具栏/搜索区/表单体/行样式），
 *   本模块负责把「零散注册」收敛为可选的 preset 集合，并给出当前页面生效的扩展说明；
 * - 代码骨架生成：按当前页面的 `/meta` 元数据生成可直接落盘的扩展文件草案（注册扩展 + 声明定制项），
 *   开发者修改后加入 `rendering/builtin.ts` 即可生效；
 * - 权限：入口仅对系统管理员且后端开发模式（`meta.canDevelop`）可见。
 */
import type { PageMeta } from '@newlifex/cube';
import { getFieldValue } from '@/utils/caseInsensitive';
import { getPageExtension } from '@/rendering/pageExtensions';

/** 列表页扩展点种类（与 PageExtension 的键一一对应） */
export type ExtensionKind =
  | 'rowLink'
  | 'extraColumns'
  | 'searchExtra'
  | 'toolbarExtra'
  | 'rowActions'
  | 'rowClassName'
  | 'renderForm';

/** 定制项说明 */
export interface ExtensionKindInfo {
  /** 扩展点键 */
  kind: ExtensionKind;
  /** 显示名 */
  label: string;
  /** 说明（中文原文，界面经 t() 翻译） */
  description: string;
  /** 骨架代码片段 */
  snippet: string;
}

/** 列表页可用扩展点（按开发常见程度排序） */
export const EXTENSION_KINDS: ExtensionKindInfo[] = [
  {
    kind: 'extraColumns',
    label: '自定义列',
    description: '在元数据列之后、操作列之前追加列，可自由渲染单元格。',
    snippet: `extraColumns: () => [
  {
    title: '自定义列',
    key: 'custom',
    width: 120,
    render: (_, row) => <span>{String((row as Record<string, unknown>).Id ?? '')}</span>,
  },
],`,
  },
  {
    kind: 'rowActions',
    label: '行操作',
    description: '在每行编辑按钮左侧追加操作按钮（自定义业务动作）。',
    snippet: `rowActions: ({ row, reload }) => [
  {
    key: 'custom-action',
    label: '自定义动作',
    onClick: async () => {
      await api.client.post('/Admin/YourEntity/CustomAction', { id: row.Id });
      reload();
    },
  },
],`,
  },
  {
    kind: 'toolbarExtra',
    label: '工具栏区块',
    description: '在工具栏右侧追加按钮/提示等区块。',
    snippet: `toolbarExtra: () => <Button>自定义工具</Button>,`,
  },
  {
    kind: 'searchExtra',
    label: '搜索区区块',
    description: '在搜索按钮右侧追加查询控件（不替换默认搜索项）。',
    snippet: `searchExtra: ({ query }) => <span>当前关键字：{String(query.q ?? '')}</span>,`,
  },
  {
    kind: 'rowLink',
    label: '行内跳转',
    description: '指定字段可点击跳转（如昵称进入详情页）。',
    snippet: `rowLink: {
  fields: ['Name'],
  to: (row) => \`/Admin/YourEntity/Detail?id=\${String(row.Id ?? '')}\`,
},`,
  },
  {
    kind: 'rowClassName',
    label: '行样式',
    description: '按行数据返回样式类（警示行、斑马纹等）。',
    snippet: `rowClassName: (row) => (row.Enable === false ? 'cube-row-disabled' : ''),`,
  },
  {
    kind: 'renderForm',
    label: '表单体替换',
    description: '替换默认弹窗表单内容，保留页面级的提交与刷新流程。',
    snippet: `renderForm: ({ row, fields, onSubmit, onCancel }) => (
  <CustomForm row={row} fields={fields} onSubmit={onSubmit} onCancel={onCancel} />
),`,
  },
];

/** 扩展注册文件名（从实体路径推导） */
export function extensionFileName(type: string): string {
  const name = type
    .split('/')
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join('');
  return `${name}.extension.tsx`;
}

/**
 * 生成页面扩展骨架代码
 *
 * @param type 实体路径，如 `Admin/User`
 * @param kinds 选中的扩展点
 * @param _meta 页面元数据（保留参数位：后续按字段元数据生成更具体的示例）
 * @returns 可直接保存为 `.tsx` 的骨架源码
 * @example
 * generateExtensionSkeleton('Admin/User', ['extraColumns'])
 */
export function generateExtensionSkeleton(type: string, kinds: ExtensionKind[], _meta?: PageMeta | null): string {
  const effective = kinds.length ? kinds : EXTENSION_KINDS.map((k) => k.kind);
  const selected = EXTENSION_KINDS.filter((k) => effective.includes(k.kind));
  const body = selected.map((k) => `  ${k.snippet.replace(/\n/g, '\n  ')}`).join('\n');
  const fileName = extensionFileName(type);

  return `/**
 * 页面扩展：${type}
 *
 * 由「页面开发与定制」（SPA-67）生成，修改后请：
 * 1. 在 src/rendering/builtin.ts 中 import './views/.../${fileName}';
 * 2. 运行 pnpm type-check 与 pnpm test:unit 验证。
 */
import { registerPageExtension } from '@/rendering/pageExtensions';

registerPageExtension('${type}', {
${body}
});
`;
}

/**
 * 读取指定页面已注册的扩展点
 *
 * @param type 实体路径
 * @returns 已注册的扩展点键列表（按固定顺序）
 */
export function registeredKinds(type: string): ExtensionKind[] {
  const ext = getPageExtension(type);
  if (!ext) return [];
  return EXTENSION_KINDS.map((k) => k.kind).filter((kind) => {
    const value = (ext as unknown as Record<string, unknown>)[kind];
    return value != null;
  });
}

/**
 * 是否允许打开页面定制入口
 *
 * 后端 `/meta` 的 `canDevelop` 同时代表「开发模式 + 系统管理员」，与列表开发操作（备份/还原/清空）同一门禁。
 *
 * @param meta 页面元数据
 * @returns 可定制返回 true
 */
export function canCustomizePage(meta: PageMeta | null | undefined): boolean {
  if (!meta) return false;
  return getFieldValue(meta as unknown as Record<string, unknown>, 'canDevelop') === true;
}
