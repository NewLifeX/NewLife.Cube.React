/**
 * 审计日志详情的视图模型。
 *
 * 日志详情不按普通实体的「字段表」阅读：先给结论（成功/失败）与动作，再读详细信息正文，
 * 空间足够时从右侧看调用链和上下文。这里把字段元数据与行数据整理成这一阅读顺序，
 * 组件只负责渲染，纯函数便于单测。
 */
import type { FieldMeta } from '@/types/field';
import { getValueByKey, resolveUrl } from '@/utils/url';
import { linkTemplateHasValue } from '@/utils/linkTemplate';

/** 审计结论：布尔值或 'true'/'1' 视为成功 */
export type AuditOutcome = 'success' | 'failure' | 'unknown';

/** 上下文信息项（除结论/动作/正文/调用链之外的日志字段） */
export interface AuditDetailFact {
  name: string;
  label: string;
  meta: FieldMeta;
  value: unknown;
}

/** 审计日志详情展示模型 */
export interface AuditDetailModel {
  id: string;
  category: string;
  action: string;
  outcome: AuditOutcome;
  userName: string;
  timeMeta?: FieldMeta;
  timeValue: unknown;
  remarkMeta?: FieldMeta;
  remark: string;
  traceId: string;
  traceHref?: string;
  traceTitle?: string;
  traceTarget: string;
  facts: AuditDetailFact[];
}

const HEADER_FIELDS = new Set(['category', 'action', 'success', 'username', 'createtime']);
const REMARK_FIELDS = ['remark', 'detail', 'message', 'content', 'error'];

/** 字段名统一小写，后端驼峰/PascalCase 在元数据与行数据里可能混用 */
function norm(name: string | undefined | null): string {
  return (name ?? '').trim().toLowerCase();
}

function textOf(value: unknown): string {
  return value === null || value === undefined ? '' : String(value);
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

function outcomeOf(value: unknown): AuditOutcome {
  if (isBlank(value)) return 'unknown';
  const lower = String(value).trim().toLowerCase();
  if (value === true || value === 1 || lower === 'true' || lower === '1') return 'success';
  if (value === false || value === 0 || lower === 'false' || lower === '0') return 'failure';
  return 'unknown';
}

/**
 * 由详情数据与元数据生成审计日志详情模型。
 *
 * @param data 详情接口返回的行数据（失败时为列表行兜底）
 * @param metas 详情字段元数据
 * @param linkMetas 列表字段元数据：TraceId 的星尘链接由 /meta.list 下发，详情字段不重复生成
 */
export function buildAuditDetailModel(
  data: Record<string, unknown>,
  metas: FieldMeta[],
  linkMetas: FieldMeta[] = [],
): AuditDetailModel {
  const findMeta = (names: string[]) => metas.find((meta) => names.includes(norm(meta.name)));
  const valueOf = (names: string[], meta?: FieldMeta): unknown => {
    if (meta) return getValueByKey(data, meta.name);
    for (const name of names) {
      const value = getValueByKey(data, name);
      if (!isBlank(value)) return value;
    }
    return undefined;
  };

  const categoryMeta = findMeta(['category']);
  const actionMeta = findMeta(['action']);
  const outcomeMeta = findMeta(['success', 'succeeded', 'result']);
  const userMeta = findMeta(['username', 'user']);
  const timeMeta = findMeta(['createtime', 'time']);
  const remarkMeta = findMeta(REMARK_FIELDS);

  const traceMeta = linkMetas.find((meta) => norm(meta.name) === 'traceid') ?? metas.find((meta) => norm(meta.name) === 'traceid');
  const traceId = textOf(valueOf(['traceid'], traceMeta)).trim();
  const traceHref =
    traceId && traceMeta?.url && linkTemplateHasValue(traceMeta.url, data)
      ? resolveUrl(traceMeta.url, data)
      : undefined;

  const handled = new Set(HEADER_FIELDS);
  handled.add('traceid');
  if (remarkMeta) handled.add(norm(remarkMeta.name));

  const facts: AuditDetailFact[] = [];
  const seen = new Set<string>();
  for (const meta of metas) {
    const key = norm(meta.name);
    if (handled.has(key) || seen.has(key)) continue;
    seen.add(key);

    const value = getValueByKey(data, meta.name);
    if (isBlank(value)) continue;
    // Ex1~Ex3 是日志实体的扩展数字列，未使用时为 0，不把无意义的 0 铺进详情
    if (/^ex[1-3]$/.test(key) && (value === 0 || value === '0')) continue;
    // 未关联业务对象的日志 LinkId=0，MVC 详情同样不展示这个无意义编号
    if (key === 'linkid' && (value === 0 || value === '0')) continue;

    facts.push({
      name: meta.name,
      label: meta.displayName || meta.header || meta.name,
      meta,
      value,
    });
  }

  // 没有命中的 remark 元数据时仍把原始 Remark 正文显示出来，避免整块空白
  const remarkValue = valueOf([...REMARK_FIELDS], remarkMeta);
  const remark = typeof remarkValue === 'string' ? remarkValue : textOf(remarkValue);

  return {
    id: textOf(valueOf(['id'])),
    category: textOf(valueOf(['category'], categoryMeta)),
    action: textOf(valueOf(['action'], actionMeta)),
    outcome: outcomeOf(valueOf(['success', 'succeeded', 'result'], outcomeMeta)),
    userName: textOf(valueOf(['username', 'user'], userMeta)),
    timeMeta,
    timeValue: valueOf(['createtime', 'time'], timeMeta),
    remarkMeta,
    remark,
    traceId,
    traceHref,
    traceTitle: traceMeta?.title,
    traceTarget: traceMeta?.target || '_blank',
    facts,
  };
}
