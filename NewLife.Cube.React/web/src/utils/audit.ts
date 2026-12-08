/**
 * 日志列表的审计排版逻辑（推荐指标 SPA-66r）。
 *
 * 日志页不该像普通增删改查：结论（成功/失败）要一眼可见，异常与详细信息要给足宽度。
 * 其余页面按通用规则排版，不受本模块影响。
 */

/** 日志列的展示角色 */
export type AuditColumnKind = 'conclusion' | 'detail' | '';

/** 日志类实体名（后端 `XLog` 实体，控制器 `LogController`），统一小写比较 */
const LOG_ENTITY_NAMES = new Set(['log', 'xlog', 'operatelog', 'auditlog', 'syslog']);

/** 结论列候选字段名（成功/失败/日志种类） */
const CONCLUSION_FIELDS = new Set(['success', 'result', 'kind', 'status', 'succeeded']);

/** 详情列候选字段名（失败原因/操作内容/调用链） */
const DETAIL_FIELDS = new Set(['remark', 'detail', 'message', 'content', 'error', 'traceid']);

/**
 * 是否为日志审计页。
 *
 * 实体名与页面路径任一命中即算，避免路径被改写后失效。
 *
 * @param entityName 实体类型名（如 `XLog`）
 * @param typePath 页面路径（如 `/Admin/Log`）
 * @returns 是否日志页
 */
export function isAuditLogPage(entityName?: string | null, typePath?: string | null): boolean {
  const name = String(entityName ?? '').trim().toLowerCase();
  if (name && LOG_ENTITY_NAMES.has(name)) return true;

  const path = String(typePath ?? '')
    .trim()
    .toLowerCase()
    .replace(/\/+$/, '');
  return /\/logs?$/.test(path);
}

/**
 * 判断字段在日志页的展示角色：结论列居中醒目，详情列最宽可换行。
 *
 * @param fieldName 字段名
 * @returns 结论列返回 'conclusion'；详情列返回 'detail'；其余返回 ''
 */
export function auditColumnKind(fieldName?: string | null): AuditColumnKind {
  const name = String(fieldName ?? '').trim().toLowerCase();
  if (!name) return '';
  if (CONCLUSION_FIELDS.has(name)) return 'conclusion';
  if (DETAIL_FIELDS.has(name)) return 'detail';
  return '';
}
