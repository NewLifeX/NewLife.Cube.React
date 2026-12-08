/**
 * Cron 表达式处理（SPA-34r）
 *
 * 后端把 Cron 字段标记为 `itemType=cron`，前端渲染六段编辑器（秒 分 时 日 月 周）。
 * 本模块只放纯函数：分段、校验、星期缩写归一、人话预览，便于独立单测；
 * 展示文案由组件按 i18n 词条拼接，这里返回结构化描述。
 *
 * 约定：
 * - 六段：秒 分 时 日 月 周；`?` 仅用于日/周（表示「不限」），与 Quartz 一致；
 * - 星期允许 `MON` 等英文缩写（后端提交前同样归一为数字，这里提前归一避免解析器不认）；
 * - 段数不足时给出提示，不做静默补齐（补齐会让用户误以为自己写对了）。
 */

/** 六段名称，顺序与表达式一致 */
export const CRON_SEGMENTS = ['second', 'minute', 'hour', 'day', 'month', 'week'] as const;

/** 段名 */
export type CronSegment = (typeof CRON_SEGMENTS)[number];

/** 每段的取值范围提示 */
export const CRON_RANGES: Record<CronSegment, string> = {
  second: '0-59',
  minute: '0-59',
  hour: '0-23',
  day: '1-31',
  month: '1-12',
  week: '0-6',
};

/** 星期英文缩写 → 数字（与 .NET Cron 口径一致：周日=0） */
const WEEK_ALIASES: Record<string, string> = {
  SUN: '0',
  MON: '1',
  TUE: '2',
  WED: '3',
  THU: '4',
  FRI: '5',
  SAT: '6',
};

/** 星期数字 → 英文缩写（预览用） */
const WEEK_NAMES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** 常用模板（name 为 i18n 词条键，value 为六段表达式） */
export const CRON_PRESETS: Array<{ name: string; value: string }> = [
  { name: '每分钟', value: '* * * * * *' },
  { name: '每 5 分钟', value: '0 */5 * * * *' },
  { name: '每小时', value: '0 0 * * * *' },
  { name: '每天 9 点', value: '0 0 9 * * *' },
  { name: '工作日 9 点', value: '0 0 9 ? * 1-5' },
  { name: '每周一 9 点', value: '0 0 9 ? * 1' },
  { name: '每月 1 日零点', value: '0 0 0 1 * *' },
];

/**
 * 拆分 Cron 表达式为六段
 *
 * @param expression Cron 表达式（允许多余空白）
 * @returns 六段数组（缺失段补 `*`）、实际给出的段数、是否恰好六段
 */
export function splitCron(expression: string | null | undefined): {
  parts: string[];
  count: number;
  complete: boolean;
} {
  const tokens = (expression ?? '').trim().split(/\s+/).filter(Boolean);
  const parts = CRON_SEGMENTS.map((_, index) => tokens[index] ?? '*');
  return { parts, count: tokens.length, complete: tokens.length === CRON_SEGMENTS.length };
}

/**
 * 把星期段的英文缩写归一为数字（其它段原样保留）
 *
 * @param expression 原始表达式
 * @returns 归一后的表达式；段数不足时同样只处理已有段
 */
export function normalizeCronWeek(expression: string | null | undefined): string {
  return (expression ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part, index) =>
      index === 5 ? part.replace(/[A-Za-z]+/g, (word) => WEEK_ALIASES[word.toUpperCase()] ?? word) : part,
    )
    .join(' ');
}

/**
 * 合并六段为表达式并归一星期
 *
 * @param parts 六段值（多余的忽略，缺失补 `*`）
 * @returns 归一后的表达式
 */
export function joinCron(parts: string[]): string {
  const merged = CRON_SEGMENTS.map((_, index) => (parts[index] ?? '').trim() || '*');
  return normalizeCronWeek(merged.join(' '));
}

/** 每段允许的数值区间（星期 0/7 都表示周日） */
const SEGMENT_BOUNDS: Record<CronSegment, [number, number]> = {
  second: [0, 59],
  minute: [0, 59],
  hour: [0, 23],
  day: [1, 31],
  month: [1, 12],
  week: [0, 7],
};

/** 单段非法详情 */
export interface CronSegmentError {
  /** 段序号（0 起） */
  index: number;
  /** 段名 */
  segment: CronSegment;
  /** 段的中文名（秒/分/时/日/月/周），用于提示 */
  label: string;
  /** 出错的 token（如 99） */
  value: string;
  /** 该段允许范围（如 0-59） */
  range: string;
}

/** 段名 → 中文名（与编辑器分栏标签一致） */
const SEGMENT_NAMES: Record<CronSegment, string> = {
  second: '秒',
  minute: '分',
  hour: '时',
  day: '日',
  month: '月',
  week: '周',
};

/** 解析一个数字 token：纯数字返回数字，其它（L/W#/等扩展语法）返回 null 表示不校验 */
function parseNumericToken(token: string): number | null {
  return /^\d+$/.test(token) ? Number(token) : null;
}

/**
 * 校验单段取值是否越界（覆盖 `n`、`a-b`、`a,b`、`*\/n` 四种写法）
 *
 * 无法识别的扩展语法（L、W、#）不判越界，避免误伤 Cron 高级用法。
 *
 * @param segment 段名
 * @param raw 段值
 * @returns 越界的 token；合法返回 null
 */
export function findOutOfRange(segment: CronSegment, raw: string): string | null {
  const [min, max] = SEGMENT_BOUNDS[segment];
  const check = (token: string): boolean => {
    const num = parseNumericToken(token);
    // 步进 `*/n` 的 n 也要在 1..max 内，否则永远不触发
    return num === null ? false : num < min || num > max;
  };

  const value = (raw ?? '').trim();
  if (!value || value === '*' || value === '?') return null;

  const step = /^\*\/(\d+)$/.exec(value);
  if (step) return check(step[1]) || Number(step[1]) === 0 ? step[1] : null;

  const range = /^(\d+)-(\d+)$/.exec(value);
  if (range) return check(range[1]) || check(range[2]) ? `${range[1]}-${range[2]}` : null;

  for (const token of value.split(',')) {
    if (check(token)) return token;
  }
  return null;
}

/**
 * 完整校验：段数必须为 6，且每段取值在允许范围内
 *
 * @param expression 表达式
 * @returns 是否有效、段数、第一处越界
 */
export function validateCronDetail(expression: string | null | undefined): {
  valid: boolean;
  count: number;
  error?: CronSegmentError;
} {
  const { parts, count, complete } = splitCron(expression);
  if (!complete) return { valid: false, count };
  for (let index = 0; index < CRON_SEGMENTS.length; index++) {
    const segment = CRON_SEGMENTS[index];
    const bad = findOutOfRange(segment, parts[index]);
    if (bad)
      return {
        valid: false,
        count,
        error: { index, segment, label: SEGMENT_NAMES[segment], value: bad, range: CRON_RANGES[segment] },
      };
  }
  return { valid: true, count };
}

/**
 * 段数校验
 *
 * @param expression 表达式
 * @returns 实际段数与是否恰好六段（仅段数，不含越界判断，越界见 validateCronDetail）
 */
export function validateCron(expression: string | null | undefined): { valid: boolean; count: number } {
  const { count, complete } = splitCron(expression);
  return { valid: complete && count === CRON_SEGMENTS.length, count };
}

/** 人话预览中一段的结构化描述 */
export type CronSegmentText =
  | { kind: 'every'; segment: CronSegment }
  | { kind: 'any'; segment: CronSegment }
  | { kind: 'step'; segment: CronSegment; step: number }
  | { kind: 'range'; segment: CronSegment; from: string; to: string }
  | { kind: 'list'; segment: CronSegment; items: string[] }
  | { kind: 'value'; segment: CronSegment; value: string };

/** 星期数字归一为缩写，便于预览阅读 */
function weekText(value: string): string {
  const num = Number(value);
  return Number.isInteger(num) && num >= 0 && num <= 6 ? WEEK_NAMES[num] : value;
}

/**
 * 把单段翻译为结构化描述（覆盖通配、步进、区间、枚举四种常见写法）
 *
 * @param segment 段名
 * @param raw 段值
 * @returns 描述对象
 */
export function describeCronSegment(segment: CronSegment, raw: string): CronSegmentText {
  const value = (raw ?? '').trim() || '*';
  if (value === '*') return { kind: 'every', segment };
  if (value === '?') return { kind: 'any', segment };

  const step = /^\*\/(\d+)$/.exec(value);
  if (step) return { kind: 'step', segment, step: Number(step[1]) };

  const range = /^(\S+)-(\S+)$/.exec(value);
  if (range) {
    const from = segment === 'week' ? weekText(range[1]) : range[1];
    const to = segment === 'week' ? weekText(range[2]) : range[2];
    return { kind: 'range', segment, from, to };
  }

  const items = value.split(',');
  if (items.length > 1) {
    return { kind: 'list', segment, items: segment === 'week' ? items.map(weekText) : items };
  }

  return { kind: 'value', segment, value: segment === 'week' ? weekText(value) : value };
}

/**
 * 表达式 → 六段结构化描述（段数不足返回空数组，由组件给出提示）
 *
 * @param expression 表达式
 * @returns 六段描述
 */
export function describeCron(expression: string | null | undefined): CronSegmentText[] {
  const { parts, complete } = splitCron(expression);
  if (!complete) return [];
  return CRON_SEGMENTS.map((segment, index) => describeCronSegment(segment, parts[index]));
}
