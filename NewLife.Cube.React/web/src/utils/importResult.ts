/**
 * 导入结果归一与失败行导出（C-07 逐行明细）
 *
 * 后端 `POST /import` 现在返回：
 * `{ code, message, data: { total, success, invalid, failed, errors: [{ row, message, sheet }] } }`
 * 其中 `row` 从 1 开始（不含表头），`0` 表示批次保存失败。
 *
 * 兼容三种响应形态：完整信封、被请求层拆包后的报告、旧版仅数字/字符串。
 */

/** 单条失败明细 */
export interface ImportRowError {
  /** 数据行号，从 1 开始；0 表示批次保存失败 */
  row: number;
  /** 失败原因 */
  message: string;
  /** 来源（文件或数据集名称） */
  sheet?: string;
}

/** 导入报告 */
export interface ImportReport {
  /** 数据总行数（不含表头） */
  total: number;
  /** 成功行数 */
  success: number;
  /** 无效行数（空行等被跳过的行） */
  invalid: number;
  /** 失败行数 */
  failed: number;
  /** 失败明细 */
  errors: ImportRowError[];
  /** 后端消息原文 */
  message: string;
  /** 是否整体失败（业务码非 0） */
  failedAll: boolean;
  /** 操作成功但实际没有导入任何行（零行/表头不匹配，需降级为警示） */
  zeroRows: boolean;
}

/** 非负数归一 */
function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** 从后端消息解析行数（`Imported [x.xlsx], 12 rows.`） */
export function parseImportedRows(message: string): number {
  const match = /(\d+)\s*rows?/i.exec(message ?? '');
  return num(match?.[1]);
}

/** 失败明细归一：兼容 `row` / `line` 两种字段名与字符串数组 */
export function normalizeImportErrors(value: unknown): ImportRowError[] {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'string') return { row: 0, message: item };
        const row = item as { row?: unknown; line?: unknown; message?: unknown; sheet?: unknown };
        return {
          row: num(row?.row ?? row?.line),
          message: String(row?.message ?? ''),
          sheet: row?.sheet == null ? undefined : String(row.sheet),
        };
      })
      .filter((item) => !!item.message);
  }
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>).map(([row, message]) => ({
      row: num(row),
      message: String(message ?? ''),
    }));
  }
  return [{ row: 0, message: String(value) }];
}

/**
 * 归一化导入响应
 *
 * @param response `importFile` 的返回值（信封或报告）
 */
export function normalizeImportReport(response: unknown): ImportReport {
  const res = (response ?? {}) as { code?: unknown; message?: unknown; data?: unknown };
  const message = typeof res.message === 'string' ? res.message : '';
  const failedAll = Number(res.code ?? 0) !== 0;
  const payload = res && typeof res === 'object' && 'data' in res ? res.data : res;

  let total = 0;
  let success = 0;
  let invalid = 0;
  let failed = 0;
  let errors: ImportRowError[] = [];

  if (payload && typeof payload === 'object') {
    const body = payload as {
      total?: unknown;
      success?: unknown;
      invalid?: unknown;
      failed?: unknown;
      errors?: unknown;
    };
    total = num(body.total);
    success = num(body.success);
    invalid = num(body.invalid);
    failed = num(body.failed);
    errors = normalizeImportErrors(body.errors);
    if (!failed) failed = errors.length;
  } else if (typeof payload === 'number') {
    success = num(payload);
  }

  // 旧版后端只回消息（Imported [x], N rows.），从中兜底成功行数
  if (!success) success = parseImportedRows(message);
  if (!total) total = success + invalid + failed;
  if (!failed && errors.length) failed = errors.length;

  const zeroMessage = /共\s*0\s*行|成功\s*(?:\[|【)?\s*0\s*(?:\]|】)?\s*行|\b0\s*rows?\b/i.test(message);
  const zeroRows = !failedAll && success === 0 && failed === 0 && (total === 0 || zeroMessage);
  return { total, success, invalid, failed, errors, message, failedAll, zeroRows };
}

/** CSV 单元格转义 */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

/**
 * 生成失败行 CSV（列：行号,来源,原因）
 *
 * @param errors 失败明细
 */
export function importErrorsToCsv(errors: ImportRowError[]): string {
  const lines = [['行号', '来源', '原因'], ...errors.map((e) => [e.row > 0 ? String(e.row) : '', e.sheet ?? '', e.message ?? ''])];
  return lines.map((cells) => cells.map(csvCell).join(',')).join('\r\n');
}

/** 浏览器下载文本文件（CSV 带 BOM，避免 Excel 中文乱码） */
export function downloadTextFile(fileName: string, content: string, mime = 'text/csv;charset=utf-8'): void {
  const blob = new Blob(['\uFEFF' + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
