/**
 * 图表本地化纯函数（移植自 Vue `views/components/listChart.logic.ts`）
 *
 * 后端图表声明与 option 里的标题/图例/坐标轴/系列名通常是界面词条（英文原文），
 * 只在命中词表时替换为当前语言；未命中的用户自定义文本由翻译函数原样返回。
 * 所有函数都不修改入参，未变化的嵌套节点保持原引用。
 */

/** 翻译函数：未命中词条时必须原样返回 key */
export type ChartTranslate = (key: string) => string;

type Dict = Record<string, unknown>;

function isRecord(value: unknown): value is Dict {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function translateText(value: string, translate: ChartTranslate): string {
  return translate(value);
}

/**
 * 翻译图表声明里的标题与分组（未命中保留原文，不修改原对象）。
 *
 * @param item 图表声明
 * @param translate 翻译函数
 * @returns 翻译后的声明；没有变化时返回原对象
 */
export function translateChartDeclaration<T extends { title?: string; group?: string }>(
  item: T,
  translate: ChartTranslate,
): T {
  const title = item.title ? translate(item.title) : item.title;
  const group = item.group ? translate(item.group) : item.group;
  if (title === item.title && group === item.group) return item;
  return {
    ...item,
    ...(title !== item.title ? { title } : {}),
    ...(group !== item.group ? { group } : {}),
  };
}

/** 翻译 ECharts title（字符串、对象 `{ text }` 或数组） */
function localizeTitle(value: unknown, translate: ChartTranslate): unknown {
  if (typeof value === 'string') return translateText(value, translate);
  if (Array.isArray(value)) {
    let changed = false;
    const items = value.map((entry) => {
      const next = localizeTitle(entry, translate);
      if (next !== entry) changed = true;
      return next;
    });
    return changed ? items : value;
  }
  if (!isRecord(value) || typeof value.text !== 'string') return value;
  const text = translateText(value.text, translate);
  return text === value.text ? value : { ...value, text };
}

/** 翻译一个坐标轴：name 与 title.text；未命中保留原节点 */
function localizeAxisEntry(value: unknown, translate: ChartTranslate): unknown {
  if (typeof value === 'string') return translateText(value, translate);
  if (!isRecord(value)) return value;
  let result: Dict | undefined;
  const assign = (key: string, next: unknown) => {
    if (next === value[key]) return;
    if (!result) result = { ...value };
    result[key] = next;
  };
  if (typeof value.name === 'string') assign('name', translateText(value.name, translate));
  if (value.title !== undefined) assign('title', localizeTitle(value.title, translate));
  return result ?? value;
}

/** 翻译坐标轴（对象或数组） */
function localizeAxis(value: unknown, translate: ChartTranslate): unknown {
  if (Array.isArray(value)) {
    let changed = false;
    const items = value.map((entry) => {
      const next = localizeAxisEntry(entry, translate);
      if (next !== entry) changed = true;
      return next;
    });
    return changed ? items : value;
  }
  return localizeAxisEntry(value, translate);
}

/** 翻译图例项：字符串或 `{ name }` 对象 */
function localizeLegendItem(value: unknown, translate: ChartTranslate): unknown {
  if (typeof value === 'string') return translateText(value, translate);
  if (isRecord(value) && typeof value.name === 'string') {
    const name = translateText(value.name, translate);
    return name === value.name ? value : { ...value, name };
  }
  return value;
}

/** 翻译图例（对象/数组，仅处理 data 中的展示名） */
function localizeLegend(value: unknown, translate: ChartTranslate): unknown {
  if (Array.isArray(value)) {
    let changed = false;
    const items = value.map((entry) => {
      const next = localizeLegend(entry, translate);
      if (next !== entry) changed = true;
      return next;
    });
    return changed ? items : value;
  }
  if (!isRecord(value) || !Array.isArray(value.data)) return value;
  let changed = false;
  const data = value.data.map((entry) => {
    const next = localizeLegendItem(entry, translate);
    if (next !== entry) changed = true;
    return next;
  });
  return changed ? { ...value, data } : value;
}

/** 翻译系列名称；系列的数据与视觉配置保持原样 */
function localizeSeriesEntry(value: unknown, translate: ChartTranslate): unknown {
  if (!isRecord(value) || typeof value.name !== 'string') return value;
  const name = translateText(value.name, translate);
  return name === value.name ? value : { ...value, name };
}

/**
 * 本地化 ECharts option 的展示文字：title、xAxis/yAxis 的 name 与 title.text、
 * legend.data、series[].name；数据、tooltip、颜色等配置原样保留。
 *
 * @param option ECharts option
 * @param translate 翻译函数
 * @returns 本地化后的 option（不修改入参）
 */
export function localizeChartOption(option: Dict, translate: ChartTranslate): Dict {
  const result: Dict = { ...option };
  if (option.title !== undefined) result.title = localizeTitle(option.title, translate);
  if (option.xAxis !== undefined) result.xAxis = localizeAxis(option.xAxis, translate);
  if (option.yAxis !== undefined) result.yAxis = localizeAxis(option.yAxis, translate);
  if (option.legend !== undefined) result.legend = localizeLegend(option.legend, translate);
  if (Array.isArray(option.series)) {
    result.series = option.series.map((entry) => localizeSeriesEntry(entry, translate));
  }
  return result;
}

/**
 * 本地化后端返回的图表数据：既支持 ECharts option 顶层字段，
 * 也支持 AntV G2Plot 的 `options.xAxis/yAxis.title.text`。
 *
 * @param data 后端返回的图表选项
 * @param translate 翻译函数
 * @returns 本地化后的 option；非对象返回 null
 */
export function localizeChartData(data: unknown, translate: ChartTranslate): Dict | null {
  if (!isRecord(data)) return null;
  const result = localizeChartOption(data, translate);
  const options = data.options;
  if (!isRecord(options)) return result;
  let changed = false;
  const nextOptions: Dict = { ...options };
  if (options.xAxis !== undefined) {
    const xAxis = localizeAxis(options.xAxis, translate);
    if (xAxis !== options.xAxis) {
      nextOptions.xAxis = xAxis;
      changed = true;
    }
  }
  if (options.yAxis !== undefined) {
    const yAxis = localizeAxis(options.yAxis, translate);
    if (yAxis !== options.yAxis) {
      nextOptions.yAxis = yAxis;
      changed = true;
    }
  }
  if (Array.isArray(options.series)) {
    const sourceSeries = options.series;
    const series = sourceSeries.map((entry) => localizeSeriesEntry(entry, translate));
    if (series.some((entry, index) => entry !== sourceSeries[index])) {
      nextOptions.series = series;
      changed = true;
    }
  }
  if (changed) result.options = nextOptions;
  return result;
}
