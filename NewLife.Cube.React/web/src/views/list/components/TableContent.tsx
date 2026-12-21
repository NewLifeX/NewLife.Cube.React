/**
 * 列表表格内容（动态列渲染）
 *
 * 每列按 resolveListControl 解析渲染类型：
 * 链接(resolveUrl)/布尔标签/日期/数值/图片缩略图/颜色色块/图标/LOV 翻译/JSON 摘要等。
 */
import { useMemo, useRef, useState } from 'react';
import { App, Dropdown, Popover, Table, Tag, Tooltip, Button, Popconfirm, Switch } from 'antd';
import type { MenuProps } from 'antd';
import { CheckCircleFilled, CloseCircleFilled, ExpandAltOutlined } from '@ant-design/icons';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { FieldMapping } from '@newlifex/cube';
import { resolveWidthRange } from '@newlifex/cube';
import { resolveListControl, isDateOnlyField } from '@/utils/fieldControl';
import { toFieldMeta, type FieldMeta, type ListControlType } from '@/types/field';
import { getFieldRenderer } from '@/rendering/fieldRenderers';
import { getValueByKey, resolveUrl } from '@/utils/url';
import { formatJsonText, jsonPreview } from '@/utils/json';
import {
  formatDateTimeWithPattern,
  formatDecimal,
  formatGmk,
  formatInteger,
  formatMoney,
  formatPercent,
  formatTimeSpan,
  formatTimeStamp,
  isMinDate,
  parseDecimalScale,
} from '@/utils/numberFormat';
import { buildTreeRows } from '../utils/treeData';
import { api } from '@/api';
import { isEnableField, isEnabledValue } from '../utils/enableStatus';
import LovCell from '@/components/field/LovCell';
import { t } from '@/i18n';
import { auditColumnKind, type AuditColumnKind } from '@/utils/audit';
import { sanitizeRichHtml } from '@/utils/safeLink';
import { hasLinkPlaceholder, linkTemplateHasValue } from '@/utils/linkTemplate';

/** 单个行操作定义（内置动作与页面扩展动作共用） */
export interface TableRowAction {
  key: string;
  label: React.ReactNode;
  className?: string;
  danger?: boolean;
  /** 行级可见性：返回 false 的动作不显示，也不计入「3 个直显」上限 */
  visible?: (row: Record<string, unknown>) => boolean;
  /** 行级禁用：动作仍保留在列表但不可点击 */
  disabled?: (row: Record<string, unknown>) => boolean;
  onClick: (row: Record<string, unknown>) => void;
}

/** 行操作：固定列表或按行计算 */
export type TableRowActions = TableRowAction[] | ((row: Record<string, unknown>) => TableRowAction[]);

/** 操作列最多直接显示的动作数：超出即收起，第 4 个位置让给「更多」 */
export const MAX_DIRECT_ACTIONS = 3;

/**
 * 把一行的动作切成「直接显示」与「收进更多」两段。
 *
 * 收起按行判定：某行过滤后不足 4 个动作时全部直显，不硬塞一个空的「更多」。
 *
 * @param actions 某行的动作列表（已按 visible 过滤）
 * @returns 直显与收起的动作
 */
export function splitRowActions<T>(actions: T[]): { direct: T[]; overflow: T[] } {
  if (actions.length <= MAX_DIRECT_ACTIONS) return { direct: actions, overflow: [] };
  return { direct: actions.slice(0, MAX_DIRECT_ACTIONS), overflow: actions.slice(MAX_DIRECT_ACTIONS) };
}

/**
 * 操作列宽度：按行动作数估算，超过 3 个按「3 个直显 + 更多」封顶，不再无限撑宽。
 *
 * @param maxActions 各行动作数的最大值
 * @param extraSlots 额外占位（如行内重试徽标）
 * @returns 列宽（px）
 */
export function resolveOpsColumnWidth(maxActions: number, extraSlots = 0): number {
  const slots = Math.min(Math.max(maxActions, 0), MAX_DIRECT_ACTIONS + 1) + Math.max(extraSlots, 0);
  return 16 + 60 * slots;
}

export interface TableContentProps {
  fields: FieldMapping[];
  data: Record<string, unknown>[];
  loading?: boolean;
  pkField?: string;
  /** 日志审计页（SPA-66r）：结论列居中醒目、详情列给足宽度 */
  auditMode?: boolean;
  canView?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  /** 软删除字段名（如 Deleted/IsDeleted），存在时已删除行操作列显示「恢复」 */
  softDeleteField?: string;
  selectable?: boolean;
  selectedKeys?: React.Key[];
  onSelectChange?: (keys: React.Key[]) => void;
  onView?: (row: Record<string, unknown>) => void;
  onEdit?: (row: Record<string, unknown>) => void;
  onDelete?: (row: Record<string, unknown>) => void;
  onRestore?: (row: Record<string, unknown>) => void;
  /** 树节点上移（LIST-18）；仅在 treeField 生效且后端提供 Up 动作时传入 */
  onMoveUp?: (row: Record<string, unknown>) => void;
  /** 树节点下移（LIST-18） */
  onMoveDown?: (row: Record<string, unknown>) => void;
  /** 操作列扩展按钮（如角色「权限」），渲染在编辑按钮左侧；可为按行计算的函数 */
  rowActions?: TableRowActions;
  onSortChange?: (sort?: string, desc?: boolean) => void;
  /** 当前排序列名（配合 onSortChange 受控显示排序指示，仅排序列显示箭头） */
  sortField?: string;
  /** 当前是否降序 */
  sortDesc?: boolean;
  /** 当前页面查询参数，供单元格链接占位符 {page:参数名} 使用 */
  pageQuery?: Record<string, unknown>;
  /** dataAction=action 的链接点击回调（由页面发请求后刷新列表） */
  onDataAction?: (url: string) => void;
  /** 同页筛选链接点击：返回 true 表示已在本页应用查询条件，不新开窗口 */
  onFilterLink?: (url: string) => boolean;
  /** 删除是否二次确认（pageSetting.doubleDelete !== false） */
  confirmDelete?: boolean;
  /** 将某行标为待处理，例如存在尚未提交的编辑草稿 */
  rowBadge?: (row: Record<string, unknown>) => React.ReactNode;
  /** 是否允许双击行进入编辑/查看（pageSetting.enableTableDoubleClick !== false） */
  doubleClickEdit?: boolean;
  /** 树形列表父字段名（LIST-17）；传入后按该字段重建树并按父级缩进 */
  treeField?: string;
  /** 可点击进入详情/卡片的字段名（大小写不敏感） */
  activateFields?: string[];
  /** 可点击单元格的悬浮提示 */
  activateTitle?: string;
  /** 激活单元格回调（event 用于识别 Ctrl/Cmd 新窗口打开） */
  onActivate?: (field: string, row: Record<string, unknown>, event: React.MouseEvent | React.KeyboardEvent) => void;
  /** 页面扩展追加的自定义列（META-6），渲染在元数据列之后、操作列之前 */
  extraColumns?: ColumnsType<Record<string, unknown>>;
  /** 页面扩展追加的前置自定义列，渲染在元数据列之前 */
  leadingColumns?: ColumnsType<Record<string, unknown>>;
  /** 页面是否只读（只读控制器：Enable 开关退化为只读） */
  readOnly?: boolean;
  /** 实体路径前缀，用于 Enable 开关 `PUT {type}/{id}`；缺省时开关禁用 */
  type?: string;
  /** Enable 开关切换成功后的刷新回调（由页面提供，刷新列表） */
  onToggled?: () => void;
  /** 统计行数据（后端 page.stat 返回的实体字段值），按列对齐渲染在表格底部并冻结 */
  statData?: Record<string, unknown> | null;
  /** 固定列（字段名小写 → left/right），来自列设置 */
  fixedFields?: Record<string, 'left' | 'right'>;
  /** 行样式类（行底色等，来自页面扩展） */
  rowClassName?: (row: Record<string, unknown>, index: number) => string;
  /** 某行待处理状态；与行操作一同渲染，不另加列 */
  /** 空数据自定义内容（设计稿：空态提供新增/导入入口） */
  emptyText?: React.ReactNode;
  onChange?: (pagination: TablePaginationConfig) => void;
}

/**
 * 后端 TextAligns（0 默认/1 左/2 中/3 右，或字符串 left/center/right）→ antd 列对齐
 *
 * @param value 后端 textAlign 属性（数字枚举或字符串）
 * @returns antd 列对齐；默认/未识别返回 undefined（按控件类型推导）
 */
export function resolveTextAlign(value?: string | number | null): 'left' | 'center' | 'right' | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  if (typeof value === 'number') {
    return value === 1 ? 'left' : value === 2 ? 'center' : value === 3 ? 'right' : undefined;
  }
  const text = String(value).trim().toLowerCase();
  if (text === 'left' || text === 'center' || text === 'right') return text;
  const num = Number(text);
  if (Number.isFinite(num)) return resolveTextAlign(num);
  return undefined;
}

/** 列呈现信息：列宽/对齐/标签由字段元数据统一推导，表头与统计行共用 */
interface ColumnPresentation {
  meta: FieldMeta;
  control: ListControlType;
  width?: number;
  align: 'left' | 'center' | 'right';
  label: string;
  /** 列宽区间（后端 MinWidth/MaxWidth）；命中时表格切换为 auto 列宽，交给浏览器按内容在区间内撑开 */
  widthRange?: { min: number; max: number; auto: boolean };
  /** 日志页列角色（SPA-66r）：结论列醒目、详情列给足宽度；非日志页为空 */
  auditKind?: AuditColumnKind;
}

/**
 * 结论类布尔字段的语义分类。
 *
 * ⚠️ 必须按**字段名**判定，不能按 displayName：后端会把 `Success` 的显示名改成 `Result`，
 * 但真实字段名仍是 `Success`（订单类还有 Passed / Valid 这类语义完全不同的布尔列）。
 */
export type OutcomeKind = 'result' | 'passed' | 'valid' | 'enable';

/** 字段名 → 结论语义 */
const OUTCOME_RULES: Array<{ kind: OutcomeKind; pattern: RegExp }> = [
  { kind: 'result', pattern: /^(success|failed?|isok|isokay|ok)$/i },
  { kind: 'passed', pattern: /^(passed|ispass|pass)$/i },
  { kind: 'valid', pattern: /^(valid|isvalid|invalid)$/i },
  { kind: 'enable', pattern: /^(enabled?|isenabled?)$/i },
];

/**
 * 结论字段语义分类（不是结论列返回 undefined）
 *
 * @param field 字段元数据
 * @returns 结论语义；普通布尔列（如 Deleted）返回 undefined
 */
export function resolveOutcomeKind(field: FieldMeta): OutcomeKind | undefined {
  if (field.typeName !== 'Boolean') return undefined;
  const name = (field.name ?? '').trim();
  return OUTCOME_RULES.find((rule) => rule.pattern.test(name))?.kind;
}

/**
 * 是否结论类布尔字段（SPA-66r：日志等审计页面把「成功/失败」做成醒目结论列）
 *
 * @param field 字段元数据
 * @returns 是否结论列
 */
export function isOutcomeField(field: FieldMeta): boolean {
  return resolveOutcomeKind(field) !== undefined;
}

/** 结论语义 → [真, 假] 文案词条 */
const OUTCOME_TEXT: Record<OutcomeKind, [string, string]> = {
  result: ['成功', '失败'],
  passed: ['通过', '未通过'],
  valid: ['有效', '无效'],
  enable: ['是', '否'],
};

/**
 * 结论字段取值 → 文案（按字段语义分派：成功/失败、通过/未通过、有效/无效、是/否）
 *
 * @param value 原始值（布尔或 'true'/'false'/'1'/'0'）
 * @param kind 结论语义；缺省按「成功/失败」
 * @returns 本地化文案
 */
export function resolveOutcomeText(value: unknown, kind: OutcomeKind = 'result'): string {
  const on = value === true || value === 'true' || value === 1 || value === '1';
  const [yes, no] = OUTCOME_TEXT[kind];
  return on ? t(yes) : t(no);
}

/**
 * 列表列宽区间（SPA-21s）。
 *
 * 区间归一已上收到 `@newlifex/cube`：单端补齐默认上下限、写反自动交换；
 * 区间相等即等价固定宽度，无需 auto 布局。
 *
 * @param field 字段元数据
 * @returns 列宽区间；未声明时 undefined
 */
export function resolveColumnWidthRange(field: FieldMeta): { min: number; max: number; auto: boolean } | undefined {
  const range = resolveWidthRange(field as never);
  if (!range) return undefined;
  return { min: range.min, max: range.max, auto: !range.fixed };
}

/** 解析字段的列呈现信息（列宽规范 §7.5、对齐规则 §7.4） */
function resolveColumnPresentation(field: FieldMapping, audit = false): ColumnPresentation {
  const meta = toFieldMeta(field.field);
  const control = resolveListControl(meta);

  // 列宽规范（皮肤设计规范 §7.5）：数字/枚举 ≥80、时间 ≥140、字符串自适应。
  // 主键(Id)列初始宽 64px 且居中（规范 §7.4：主键/Id 居中对齐）：预留排序图标位置；
  // 长 Id（雪花）由 max-content auto 布局按内容撑开（主键列不省略，排序不影响内容展示）。
  // 列多时表格横向滚动，不把各列挤压到无法阅读
  let width: number | undefined;
  if (meta.primaryKey) width = 64;
  else if (control === 'image' || control === 'file') width = 100;
  else if (control === 'color' || control === 'icon') width = 90;
  else if (control === 'boolean') width = 90;
  else if (control === 'number') width = 100;
  else if (control === 'percent' || control === 'money' || control === 'decimal') width = 110;
  else if (control === 'gmk' || control === 'timespan') width = 110;
  else if (control === 'lov') width = 100;
  else if (control === 'date') width = (meta.itemType || '').toLowerCase() === 'date' ? 100 : 140;
  else if (control === 'time' || control === 'timestamp') width = 140;

  // 对齐：控制器 textAlign 优先；否则主键列居中（规范 §7.4）、数字右对齐，其余按类型
  const align =
    resolveTextAlign(meta.textAlign) ??
    (meta.primaryKey
      ? 'center'
      : control === 'number' ||
          control === 'percent' ||
          control === 'money' ||
          control === 'decimal' ||
          control === 'timespan' ||
          control === 'gmk'
        ? 'right'
        : control === 'boolean' || control === 'color' || control === 'icon' || control === 'image'
          ? 'center'
          : 'left');

  // 列头：header 优先于 displayName；headerTitle 以悬浮提示呈现
  const label = meta.header || meta.displayName || meta.name;

  // 列宽区间（SPA-21s）：声明区间的列切换到 auto 列宽，按内容在最小/最大之间撑开
  const widthRange = resolveColumnWidthRange(meta);
  if (widthRange) width = widthRange.auto ? undefined : widthRange.min;

  // 日志页：结论列居中醒目，详情列给足宽度并可换行（SPA-66r）
  const auditKind = audit ? auditColumnKind(meta.name) : '';
  if (auditKind === 'conclusion') {
    return { meta, control, width, align: 'center', label, widthRange, auditKind };
  }
  if (auditKind === 'detail') {
    // 详情至少 320px 起步，未声明区间时按 320~640 自适应，避免像普通列一样被挤到看不全
    return {
      meta,
      control,
      width,
      align,
      label,
      widthRange: widthRange ?? { min: 320, max: 640, auto: true },
      auditKind,
    };
  }

  return { meta, control, width, align, label, widthRange, auditKind };
}

/**
 * 统计行单元格（对齐 MVC _List_Data_Stat）
 *
 * 主键列显示「合计」；日期/布尔/字符串/枚举/外键等列留空；
 * 数值列按字段类型格式化（整数千分位、金额、小数、百分比、时长、容量、时间戳）。
 */
function renderStatValue(p: ColumnPresentation, statByField: Map<string, unknown>): React.ReactNode {
  const { meta, control } = p;
  if (meta.primaryKey) return t('合计');
  // 外键 Id 列求和无业务意义（MVC 同口径）
  if (/id$/i.test(meta.name)) return null;

  const raw = statByField.get(meta.name.toLowerCase());
  if (raw === null || raw === undefined || raw === '') return null;

  switch (control) {
    case 'number':
      return formatInteger(raw);
    case 'money':
      return formatMoney(raw);
    case 'decimal':
      return formatDecimal(raw, parseDecimalScale(meta.itemType, meta.scale));
    case 'percent':
      return formatPercent(raw, meta);
    case 'timespan':
      return formatTimeSpan(raw, meta);
    case 'gmk':
      return formatGmk(raw);
    case 'timestamp':
      return formatTimeStamp(raw, meta);
    default:
      return null;
  }
}

/** 日期格式化。dateOnly 输出 yyyy-MM-dd，否则 yyyy-MM-dd HH:mm:ss（规范 §7.4：日期时间到时分秒） */
function formatDate(v: unknown, dateOnly = false): string {
  if (!v) return '';
  // DateTime.MinValue（0001-01-01）表示未填写，列表留空（对齐 MVC 不显示）
  if (isMinDate(v)) return '';
  let d: Date;
  if (v instanceof Date) {
    d = v;
  } else {
    const s = String(v);
    d = new Date(s.includes('T') ? s : s.replace(' ', 'T'));
    if (isNaN(d.getTime())) return s;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const base = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return dateOnly ? base : `${base} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/** 取单元格值。按字段名顺序取第一个非空值（跳过 undefined/null/空串），供 valueField 取值优先使用 */
function getCellValue(row: Record<string, unknown>, names: string[]): unknown {
  for (const n of names) {
    const v = getValueByKey(row, n);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

/** 链接文字：text 模板 > 行值 > 列标签（header/displayName/name），缺原始值时用元数据文案兜底 */
function resolveLinkText(
  meta: ReturnType<typeof toFieldMeta>,
  raw: unknown,
  row: Record<string, unknown>,
  pageQuery?: Record<string, unknown>,
): string {
  const text = meta.text ? resolveUrl(meta.text, row, pageQuery) : '';
  if (text) return text;
  // TraceId 是链接标识而不是给人看的文案：旧版后端 /meta 缺 text 时仍显示本地化的「追踪」，
  // 不把长串 TraceId 直接作为链接文字（新版后端会下发 Text=Trace，优先使用）。
  if (meta.name.toLowerCase() === 'traceid') return t('追踪');
  if (raw !== null && raw !== undefined && raw !== '') return String(raw);
  return meta.header || meta.displayName || meta.name;
}

/** 读取行主键：优先表头声明的主键字段，其次 Id/id/ID */
function resolveRowId(row: Record<string, unknown>, pkField?: string): unknown {
  const names = ['Id', 'id', 'ID'];
  if (pkField && !names.some((n) => n.toLowerCase() === pkField.toLowerCase())) names.unshift(pkField);
  for (const name of names) {
    const v = getValueByKey(row, name);
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

/**
 * Enable 字段的内行开关
 *
 * 只提交 `{ 主键: 主键值, Enable: next }` 到 `PUT {type}/{id}`，避免整行回写覆盖其它字段；
 * 成功后回调刷新列表，失败保留原状态并提示。
 */
function EnableSwitch({
  field,
  row,
  type,
  pkField,
  disabled,
  onToggled,
}: {
  field: string;
  row: Record<string, unknown>;
  type?: string;
  pkField?: string;
  disabled?: boolean;
  onToggled?: () => void;
}) {
  const { message } = App.useApp();
  const [pending, setPending] = useState(false);
  // 请求期间锁定状态，成功后由列表刷新带出真实值
  const [optimistic, setOptimistic] = useState<boolean | undefined>(undefined);
  const checked = optimistic ?? isEnabledValue(getValueByKey(row, field));

  const toggle = async (next: boolean) => {
    const data: Record<string, unknown> = { [field]: next };
    const pkName = pkField || 'Id';
    const id = resolveRowId(row, pkName);
    if (!type || id === undefined) {
      message.error(t('操作失败'));
      return;
    }
    data[pkName] = id;
    setOptimistic(next);
    setPending(true);
    try {
      await api.page.update(type, data, id as number | string);
      onToggled?.();
    } catch {
      setOptimistic(undefined);
    } finally {
      setPending(false);
    }
  };

  return (
    <Switch
      size="small"
      checked={checked}
      disabled={disabled}
      loading={pending}
      onClick={(_: unknown, e: React.MouseEvent | React.KeyboardEvent) => e.stopPropagation()}
      onChange={(next) => void toggle(next)}
    />
  );
}

/**
 * 长 JSON / HTML 单元格：点击或键盘（Enter/Space）打开 Popover 查看全文，Esc 关闭。
 *
 * - JSON 展示格式化后的全文；HTML 展示前必须经 `sanitizeRichHtml` 净化再交给 DOM。
 * - 截断预览仍保留原生 `title`，鼠标悬浮即可看全文；空值不弹层。
 */
function ExpandableCell({ kind, raw, fill = false }: { kind: 'json' | 'html'; raw: unknown; fill?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  if (raw === null || raw === undefined || raw === '') return <span>-</span>;

  const text = String(raw);
  const fullText = kind === 'json' ? formatJsonText(raw) : text;
  const plainText = kind === 'json' ? fullText : text.replace(/<[^>]+>/g, '');
  // 审计日志正文列按列宽显示全文，交给 CSS 在空间不足时才省略；其余页面保留 60 字摘要
  const preview = kind === 'json'
    ? (fill ? fullText.slice(0, 2000) : jsonPreview(raw, 60))
    : (fill ? plainText.slice(0, 2000) : plainText.slice(0, 60));
  const titleText = kind === 'json' ? fullText : plainText;
  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <Popover
      open={open}
      trigger="click"
      placement="bottomLeft"
      destroyOnHidden
      onOpenChange={setOpen}
      content={
        <div
          className="cube-cell-expand-content"
          role="dialog"
          aria-label={t('展开')}
          tabIndex={-1}
          style={{ maxWidth: 520, maxHeight: 420, overflow: 'auto' }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.stopPropagation();
            close();
          }}
        >
          {kind === 'json' ? (
            <pre
              style={{
                margin: 0,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                fontFamily: 'monospace',
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              {fullText}
            </pre>
          ) : (
            <div
              className="cube-cell-expand-rich"
              style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: 13, lineHeight: 1.6 }}
              // 展示前先净化：移除脚本、内联事件与危险容器
              dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(text) }}
            />
          )}
        </div>
      }
    >
      <button
        ref={trigger}
        type="button"
        className="cube-cell-expand"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t('展开')}: ${fill ? preview.slice(0, 200) : preview}`}
        title={titleText}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          maxWidth: '100%',
          // 超长异常文本没有断点：只给 width:100% 时，auto 布局会用整段文本的 max-content
          // 把详细内容列撑到数千像素（rest 列被推到横向滚动区外）。inline-size containment
          // 让按钮不参与列宽的内在尺寸计算，实际宽度交给表格的剩余空间；空间不够时由 span 省略。
          ...(fill ? { width: '100%', minWidth: 0, contain: 'inline-size' } : {}),
          padding: 0,
          border: 0,
          background: 'transparent',
          color: 'inherit',
          font: 'inherit',
          cursor: 'pointer',
          textAlign: 'start',
          verticalAlign: 'middle',
        }}
      >
        <span
          className="cube-cell-expand-preview"
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            ...(fill
              ? { flex: '1 1 auto', minWidth: 0, maxWidth: '100%' }
              : kind === 'json'
                ? {}
                : { maxWidth: 200 }),
            ...(kind === 'json' ? { fontFamily: 'monospace', fontSize: 12 } : {}),
          }}
        >
          {preview}
        </span>
        <ExpandAltOutlined aria-hidden style={{ flexShrink: 0, marginInlineStart: 4, fontSize: 11, opacity: 0.55 }} />
      </button>
    </Popover>
  );
}

/** 渲染单元格 */
function CellRenderer({
  field,
  row,
  pageQuery,
  onDataAction,
  onFilterLink,
  type,
  pkField,
  canEdit,
  readOnly,
  onToggled,
  fillPreview = false,
}: {
  field: FieldMapping;
  row: Record<string, unknown>;
  pageQuery?: Record<string, unknown>;
  onDataAction?: (url: string) => void;
  onFilterLink?: (url: string) => boolean;
  type?: string;
  pkField?: string;
  canEdit?: boolean;
  readOnly?: boolean;
  onToggled?: () => void;
  /** 审计日志正文列：预览按列宽铺满，不截 60 字、不设 200px 预览上限 */
  fillPreview?: boolean;
}) {
  const meta = toFieldMeta(field.field);
  const control = resolveListControl(meta);
  // 取值字段：优先取 valueField 指向的字段值（跳过空值），为空回退本字段（如名称列优先显示昵称）
  const raw = meta.valueField ? getCellValue(row, [meta.valueField, meta.name]) : getCellValue(row, [meta.name]);

  // 字段级渲染器优先（后端下发 view，前端注册组件）；未注册时降级内置控件
  const external = getFieldRenderer(meta.view);
  if (external) {
    const Comp = external.component;
    return <Comp field={meta} value={raw} row={row} />;
  }

  switch (control) {
    case 'boolean':
      // 布尔 Enable 列渲染为行内开关；只读页面/无修改权限时禁用，其它布尔字段保持标签展示
      if (isEnableField(field)) {
        return (
          <EnableSwitch
            field={meta.name}
            row={row}
            type={type}
            pkField={pkField}
            disabled={readOnly || !canEdit}
            onToggled={onToggled}
          />
        );
      }
      // 结论列：按字段语义给文案（成功/失败、通过/未通过、有效/无效），醒目着色便于审计扫读；
      // 启用列保持「是/否」标签
      {
        const kind = resolveOutcomeKind(meta);
        if (kind === 'result' || kind === 'passed' || kind === 'valid') {
          const succeeded = isEnabledValue(raw);
          return (
            <span
              className={`cube-outcome-badge cube-outcome-badge--${succeeded ? 'success' : 'error'}`}
              data-testid="cube-outcome"
            >
              <span className="cube-outcome-badge-icon" aria-hidden="true">
                {succeeded ? <CheckCircleFilled /> : <CloseCircleFilled />}
              </span>
              <span>{resolveOutcomeText(raw, kind)}</span>
            </span>
          );
        }
      }
      return <Tag color={isEnabledValue(raw) ? 'success' : 'default'}>{isEnabledValue(raw) ? t('是') : t('否')}</Tag>;
    case 'date': {
      // 纯日期字段（ItemType=date 或字段名以 Date/day 结尾）只显示日期，其余显示完整时间
      const dateOnly = isDateOnlyField(meta);
      // ItemType=`time-<格式>`：按声明的 .NET 格式输出（对齐 MVC _List_Data_Item，ITYPE-5）
      const custom = /^time-(.+)$/i.exec((meta.itemType ?? '').trim());
      if (custom) return <span>{formatDateTimeWithPattern(raw, custom[1])}</span>;
      return <span>{formatDate(raw, dateOnly)}</span>;
    }
    case 'time':
      return <span>{formatDate(raw)}</span>;
    // 时长（TimeSpan / TimeSpan:<格式>，按描述单位换算，ITYPE-3）
    case 'timespan':
      return (
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatTimeSpan(raw, meta)}</span>
      );
    // Unix 秒时间戳（数值列 Time / Time:<格式>，ITYPE-4）
    case 'timestamp':
      return <span>{formatTimeStamp(raw, meta)}</span>;
    // 容量（GMK，1024 进制，ITYPE-6）
    case 'gmk':
      return (
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatGmk(raw)}</span>
      );
    case 'number':
      return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{String(raw ?? '')}</span>;
    case 'percent':
      return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatPercent(raw, meta)}</span>;
    case 'money':
      return <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatMoney(raw)}</span>;
    case 'decimal':
      return (
        <span style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatDecimal(raw, parseDecimalScale(meta.itemType, meta.scale))}
        </span>
      );
    case 'color':
      return raw ? (
        <Tooltip title={String(raw)}>
          <span style={{ display: 'inline-block', width: 18, height: 18, borderRadius: 4, background: String(raw), border: '1px solid var(--cube-border-soft)', verticalAlign: 'middle' }} />
        </Tooltip>
      ) : (
        '-'
      );
    case 'icon':
      return raw ? <span style={{ fontSize: 16 }}>{String(raw)}</span> : '-';
    case 'image':
      return raw ? <img src={String(raw)} alt="" style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4 }} /> : '-';
    case 'json':
      return <ExpandableCell kind="json" raw={raw} fill={fillPreview} />;
    case 'html':
      return <ExpandableCell kind="html" raw={raw} fill={fillPreview} />;
    case 'lov':
      return <LovCell value={raw} lovCode={meta.lovCode} dataSource={meta.dataSource} />;
    case 'file':
      return raw ? (
        <a href={String(raw)} target="_blank" rel="noreferrer">
          {t('查看文件')}
        </a>
      ) : (
        '-'
      );
    case 'readonly':
    case 'text':
    default: {
      // 链接字段（支持 {字段} 与 {page:参数} 占位符）。
      // 静态 URL 保持原行为：有原始值才显示链接；模板 URL 的行占位符必须全部有值，
      // 文字取 text > 行值 > 列标签，虚拟入口列（如租户成员）缺原始值时不至于退化成 '-'
      if (meta.url) {
        const templated = hasLinkPlaceholder(meta.url);
        const linkable = templated
          ? linkTemplateHasValue(meta.url, row)
          : raw !== null && raw !== undefined && raw !== '';
        if (linkable) {
          const href = resolveUrl(meta.url, row, pageQuery);
          const title = meta.title ? resolveUrl(meta.title, row, pageQuery) : undefined;
          const text = resolveLinkText(meta, raw, row, pageQuery);
          // dataAction=action：点击走 AJAX 请求后刷新列表（对齐 MVC data-action），不跳页
          if (meta.dataAction === 'action') {
            return (
              <a
                href={href}
                title={title}
                onClick={(e) => {
                  e.preventDefault();
                  onDataAction?.(href);
                }}
              >
                {text}
              </a>
            );
          }
          return (
            <a
              href={href}
              target={meta.target || '_blank'}
              title={title}
              rel="noreferrer"
              onClick={(e) => {
                // 同页筛选链接（如地区页「下级」）：普通左键点击原地过滤；Ctrl/Cmd/中键仍保留新窗口打开
                if (!meta.target && e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                  if (onFilterLink?.(href)) e.preventDefault();
                }
              }}
            >
              {text}
            </a>
          );
        }
        return <span>-</span>;
      }
      return <span title={meta.title ? resolveUrl(meta.title, row, pageQuery) : undefined}>{String(raw ?? '')}</span>;
    }
  }
}

export default function TableContent({
  fields,
  data,
  loading,
  pkField = 'id',
  canView = false,
  canEdit = true,
  canDelete = true,
  softDeleteField,
  selectable = true,
  selectedKeys,
  onSelectChange,
  onView,
  onEdit,
  onDelete,
  onRestore,
  onMoveUp,
  onMoveDown,
  rowActions,
  onSortChange,
  sortField,
  sortDesc,
  pageQuery,
  onDataAction,
  onFilterLink,
  confirmDelete = true,
  doubleClickEdit = true,
  treeField,
  activateFields,
  activateTitle,
  onActivate,
  leadingColumns,
  extraColumns,
  statData,
  fixedFields,
  rowClassName,
  rowBadge,
  emptyText,
  onChange,
  type,
  readOnly = false,
  onToggled,
  auditMode = false,
}: TableContentProps) {
  // 收进「更多」的删除走确认弹窗（直显的删除仍用 Popconfirm）
  const { modal } = App.useApp();
  // 表头与统计行共用同一套列呈现信息，保证统计值严格对齐到对应列
  const presentations = fields.map((f) => resolveColumnPresentation(f, auditMode));
  // 存在列宽区间的列时切到 auto 表格布局：固定布局会把 width 当成硬约束，内容无法按区间撑开
  const hasWidthRange = presentations.some((p) => !!p.widthRange?.auto);
  const tableLayout = hasWidthRange ? 'auto' : undefined;
  const fieldColumns: ColumnsType<Record<string, unknown>> = presentations.map(({ meta, control, width, align, label, widthRange, auditKind }, i) => {
    const field = fields[i];
    // 审计日志只有正文详情列（Remark/Detail/Message 等）是页面主体；TraceId 也属详情角色，但保持窄列
    const detailFillsWidth = auditMode && auditKind === 'detail' && meta.name.toLowerCase() !== 'traceid';
    // 行内跳转：仅对未自带链接的字段生效，避免 <a> 嵌套交互元素；JSON/HTML 自带展开按钮，不再套一层 role=button
    const expandable = control === 'json' || control === 'html';
    const activatable =
      !!onActivate &&
      !meta.url &&
      !expandable &&
      !!activateFields?.some((name) => name.toLowerCase() === meta.name.toLowerCase());

    return {
      title: meta.headerTitle ? <Tooltip title={meta.headerTitle}>{label}</Tooltip> : label,
      dataIndex: meta.name,
      key: meta.name,
      width,
      align,
      className:
        [meta.class, ...(isOutcomeField(meta) ? ['cube-outcome-cell', meta.class ? `cube-outcome-${meta.class}` : ''] : [])]
          .filter(Boolean)
          .join(' ') || undefined,
      // 列设置固定列（C-04）：固定左侧/右侧，固定列背景由表格样式保证
      fixed: fixedFields?.[meta.name.toLowerCase()],
      // 宽度约束（SPA-21s）：
      // - 声明区间的列同时设置 style.width（下限）与 min/max：auto 布局下 style.width 作为首选宽度，
      //   内容短时不会缩到下限以下，长内容到上限后省略，悬浮由 ellipsis 显示全文；
      // - 最大宽度（对齐 MVC ListField.MaxWidth）：字符宽度截断。
      onCell: () =>
        widthRange
          ? {
              style: {
                // 审计日志的详细信息列是页面主体：用 100% 吸收剩余宽度，
                // 避免像固定 width=320 那样把富余空间让给用户名等非主体列；
                // maxWidth 仍取后端上限，内容区另用 inline-size containment 防止长文本撑破 auto 布局
                width: detailFillsWidth ? '100%' : widthRange.min,
                minWidth: widthRange.min,
                maxWidth: widthRange.max,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              },
            }
          : meta.maxWidth
            ? { style: { maxWidth: meta.maxWidth } }
            : {},
      // 主键列同样可排序（自增 Id 常用：新数据 Id 更大）；不省略，雪花 ID 按内容自适应列宽。
      // 虚拟字段（头像/快捷链接等 AddListField 列）没有实体字段，后端无法按它排序
      ellipsis: meta.primaryKey ? false : true,
      sorter: !!onSortChange && !meta.virtual,
      // 排序箭头仅当前排序列显示（受控）：其余列 sortOrder 置 null 复位，配合 CSS 隐藏默认箭头
      sortOrder: meta.name === sortField ? (sortDesc ? 'descend' : 'ascend') : null,
      render: (_: unknown, row: Record<string, unknown>) => {
        const content = (
          <CellRenderer
            field={field}
            row={row}
            pageQuery={pageQuery}
            onDataAction={onDataAction}
            onFilterLink={onFilterLink}
            type={type}
            pkField={pkFieldName}
            canEdit={canEdit}
            readOnly={readOnly}
            onToggled={onToggled}
            fillPreview={detailFillsWidth}
          />
        );
        if (!activatable) return content;

        return (
          <span
            className="cube-cell-activate"
            role="button"
            tabIndex={0}
            title={activateTitle}
            onClick={(e) => {
              // 阻止冒泡，避免触发行双击编辑
              e.stopPropagation();
              onActivate?.(meta.name, row, e);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              e.stopPropagation();
              onActivate?.(meta.name, row, e);
            }}
          >
            {content}
          </span>
        );
      },
    };
  });

  // 前置扩展列（如用户列表的复合身份列）排在元数据列之前、勾选列之后
  const columns: ColumnsType<Record<string, unknown>> = [...(leadingColumns ?? []), ...fieldColumns];
  // 操作列：查看（只读/无编辑权限时）+ 编辑 + 删除（软删除行显示「恢复」）
  if (extraColumns?.length) columns.push(...extraColumns);
  const isSoftDeleted = (row: Record<string, unknown>) => {
    if (!softDeleteField) return false;
    const v = getValueByKey(row, softDeleteField);
    return v === true || v === 'true' || v === 1;
  };

  const hasRowActions = typeof rowActions === 'function' ? true : !!rowActions?.length;
  // 树节点排序（LIST-18）：树形表 + 有编辑权限时渲染上移/下移
  const canMove = !!treeField && !!canEdit && (!!onMoveUp || !!onMoveDown);
  const hasOpsColumn = canView || canEdit || canDelete || hasRowActions || canMove;
  if (hasOpsColumn) {
    /** 某行的全部行操作（内置在前、扩展在后；行级 visible=false 的剔除） */
    const actionsForRow = (row: Record<string, unknown>): TableRowAction[] => {
      const actions: TableRowAction[] = [];
      if (canView) {
        actions.push({ key: '__view', label: t('查看'), className: 'cube-op-btn-op-view', onClick: (r) => onView?.(r) });
      }
      // 操作列扩展按钮（如角色「权限」），保持渲染在编辑按钮左侧
      const extra = typeof rowActions === 'function' ? (rowActions(row) ?? []) : (rowActions ?? []);
      for (const action of extra) {
        if (action.visible && !action.visible(row)) continue;
        actions.push(action);
      }
      // 树节点排序（LIST-18）：调用后端 EntityTreeApiController 的 Up/Down
      if (canMove) {
        actions.push({ key: '__up', label: t('上移'), className: 'cube-op-btn-op-up', onClick: (r) => onMoveUp?.(r) });
        actions.push({ key: '__down', label: t('下移'), className: 'cube-op-btn-op-down', onClick: (r) => onMoveDown?.(r) });
      }
      if (canEdit) {
        actions.push({ key: '__edit', label: t('编辑'), className: 'cube-op-btn-op-edit', onClick: (r) => onEdit?.(r) });
      }
      if (canDelete) {
        if (isSoftDeleted(row)) {
          actions.push({ key: '__restore', label: t('恢复'), className: 'cube-op-btn-op-restore', onClick: (r) => onRestore?.(r) });
        } else {
          actions.push({ key: '__delete', label: t('删除'), className: 'cube-op-btn-op-delete', danger: true, onClick: (r) => onDelete?.(r) });
        }
      }
      return actions;
    };

    // 列宽取当前页各行动作数的最大值（最多按「3 个直显 + 更多」4 格封顶），
    // 少数行动作不足 4 个时全部直显、不硬塞「更多」。空列表按能力上限估算。
    const staticActionCount =
      (canView ? 1 : 0) +
      (canEdit ? 1 : 0) +
      (canDelete ? 1 : 0) +
      (canMove ? 2 : 0) +
      (typeof rowActions === 'function' ? 1 : (rowActions?.length ?? 0));
    const maxActions = data.reduce((max, row) => Math.max(max, actionsForRow(row).length), 0);
    const hasBadge = canView && data.some((row) => Boolean(rowBadge?.(row)));
    const opsWidth = resolveOpsColumnWidth(maxActions || staticActionCount, hasBadge ? 1 : 0);

    columns.push({
      title: t('操作'),
      key: '__ops',
      width: opsWidth,
      fixed: 'right',
      render: (_, row) => {
        const actions = actionsForRow(row);
        const { direct, overflow } = splitRowActions(actions);
        const badge = canView ? rowBadge?.(row) : undefined;
        const menuItems: NonNullable<MenuProps['items']> = overflow.map((action, index) => ({
          key: String(index),
          label: action.label,
          danger: action.danger,
          disabled: action.disabled ? action.disabled(row) : false,
        }));
        const runMenuAction = (index: number) => {
          const action = overflow[index];
          if (!action || action.disabled?.(row)) return;
          if (action.key === '__delete' && confirmDelete) {
            // 收进「更多」的删除同样要二次确认（直显时仍用原来的 Popconfirm）
            modal.confirm({
              title: t('确定删除该行数据吗？'),
              okText: t('删除'),
              okButtonProps: { danger: true },
              onOk: () => action.onClick(row),
            });
            return;
          }
          action.onClick(row);
        };
        return (
          <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'nowrap', whiteSpace: 'nowrap' }}>
            {badge && <span className="cube-row-badge" title={String(badge)}>{badge}</span>}
            {direct.map((action) => {
              const disabled = action.disabled ? action.disabled(row) : false;
              const className = ['cube-op-btn', action.className].filter(Boolean).join(' ');
              if (action.key === '__delete' && confirmDelete && !disabled) {
                return (
                  <Popconfirm
                    key={action.key}
                    title={t('确定删除该行数据吗？')}
                    okText={t('删除')}
                    okButtonProps={{ danger: true }}
                    onConfirm={() => action.onClick(row)}
                  >
                    <Button type="link" size="small" className={className} danger={action.danger}>
                      {action.label}
                    </Button>
                  </Popconfirm>
                );
              }
              return (
                <Button
                  key={action.key}
                  type="link"
                  size="small"
                  className={className}
                  danger={action.danger}
                  disabled={disabled}
                  onClick={() => action.onClick(row)}
                >
                  {action.label}
                </Button>
              );
            })}
            {overflow.length > 0 && (
              <Dropdown
                trigger={['click']}
                menu={{
                  items: menuItems,
                  onClick: ({ key }) => runMenuAction(Number(key)),
                }}
              >
                <Button
                  type="link"
                  size="small"
                  className="cube-op-btn cube-op-btn-more"
                  aria-label={t('更多')}
                  aria-haspopup="menu"
                >
                  {t('更多')}
                </Button>
              </Dropdown>
            )}
          </span>
        );
      },
    });
  }

  // 统计行：后端 page.stat 的键为实体字段小驼峰，按字段名忽略大小写对齐到列
  const statByField = useMemo(() => {
    const map = new Map<string, unknown>();
    if (statData) {
      for (const [key, value] of Object.entries(statData)) map.set(key.toLowerCase(), value);
    }
    return map;
  }, [statData]);
  const hasStatData = statByField.size > 0;

  let summaryNode: React.ReactNode = null;
  if (hasStatData) {
    // 汇总单元格顺序必须与表格实际列一致：展开列 → 勾选列 → 字段列 → 扩展列 → 操作列
    const cells: React.ReactNode[] = [];
    let index = 0;
    if (treeField) cells.push(<Table.Summary.Cell key="__stat-expand" index={index++} />);
    if (selectable) cells.push(<Table.Summary.Cell key="__stat-select" index={index++} />);
    for (let i = 0; i < (leadingColumns?.length ?? 0); i++) {
      cells.push(<Table.Summary.Cell key={`__stat-leading-${i}`} index={index++} />);
    }
    presentations.forEach((p) => {
      cells.push(
        <Table.Summary.Cell key={`__stat-${p.meta.name}`} index={index++} align={p.align} className={p.meta.class}>
          {renderStatValue(p, statByField)}
        </Table.Summary.Cell>,
      );
    });
    for (let i = 0; i < (extraColumns?.length ?? 0); i++) {
      cells.push(<Table.Summary.Cell key={`__stat-extra-${i}`} index={index++} />);
    }
    if (hasOpsColumn) cells.push(<Table.Summary.Cell key="__stat-ops" index={index++} />);

    summaryNode = (
      <Table.Summary fixed>
        <Table.Summary.Row className="cube-stat-row">{cells}</Table.Summary.Row>
      </Table.Summary>
    );
  }

  const pkFieldName = useMemo(() => presentations.find((p) => p.meta.primaryKey)?.meta.name, [presentations]);
  const pkName = pkFieldName;

  return (
    <Table<Record<string, unknown>>
      rowKey={(row) => String(getValueByKey(row, pkField) ?? JSON.stringify(row))}
      columns={columns}
      dataSource={treeField ? buildTreeRows(data, pkField, treeField) : data}
      loading={loading}
      size="medium"
      scroll={{ x: 'max-content' }}
      // 列宽区间（SPA-21s）：有声明区间的列时切 auto 布局，未声明的列仍按 width 定宽
      tableLayout={tableLayout}
      rowClassName={rowClassName ? (row, index) => rowClassName(row, index) : undefined}
      // 有统计行时启用 antd sticky：表头随内容区滚动固定，统计行固定在表格底部（不随行滚动）
      sticky={hasStatData}
      summary={() => summaryNode}
      // 树形列表默认全展开（对齐全展开的树视图习惯），仍可手动收起
      expandable={treeField ? { defaultExpandAllRows: true } : undefined}
      locale={emptyText ? { emptyText } : undefined}
      // 双击行进入编辑（对齐 MVC：编辑链接 title「双击本行任意地方也可以进入编辑表单页」）；
      // 无编辑权限时可查看，两者都无则无操作。title 悬浮提示双击能力
      onRow={(row) => ({
        title: doubleClickEdit ? (canEdit ? t('双击行进入编辑') : canView ? t('双击行查看详情') : undefined) : undefined,
        onDoubleClick: () => {
          if (!doubleClickEdit) return;
          if (canEdit) onEdit?.(row);
          else if (canView) onView?.(row);
        },
      })}
      rowSelection={
        selectable
          ? {
              selectedRowKeys: selectedKeys,
              onChange: onSelectChange,
            }
          : undefined
      }
      pagination={false}
      onChange={(pagination, _filters, sorter) => {
        if (onSortChange && sorter && !Array.isArray(sorter)) {
          if (sorter.order) {
            const fieldName = String(sorter.field ?? sorter.columnKey ?? '');
            onSortChange(fieldName, sorter.order === 'descend');
          } else if (sortField && pkName && sortField.toLowerCase() === pkName.toLowerCase()) {
            // 主键默认就是降序，AntD 点击已排序列会先给出“取消排序”（sorter 为空对象）。
            // 对 Id 这种常用默认排序，直接切成相反方向，避免第一次点击看起来没反应
            onSortChange(sortField, !sortDesc);
          } else {
            onSortChange(undefined, false);
          }
        } else if (onSortChange) {
          onSortChange(undefined, false);
        }
        onChange?.(pagination);
      }}
    />
  );
}
