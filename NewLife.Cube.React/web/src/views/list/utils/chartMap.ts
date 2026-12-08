/**
 * 图表地图渲染（SPA-30r）
 *
 * 后端 `/charts` 返回的 series 里可能出现 `type=map`（如按省份的统计），
 * 这里负责把它变成可离线渲染的 ECharts option：
 * - 注册随包发布的中国地图 GeoJSON（src/assets/map/china.json），绝不引用在线地图服务；
 * - 省份名做简称 ↔ 全称归一（地区库给「广东省」，GeoJSON 用「广东省」或「广东」都能对上）；
 * - 有数量值时用 visualMap 分区着色；城市点位按经纬度打点。
 *
 * 纯函数 + 懒加载注册，便于独立单测。
 */
import chinaGeoJson from '@/assets/map/china.json';

/** 地图注册名，与 series.map / geo.map 共用 */
export const CHINA_MAP_NAME = 'china';

/** 省份简称 → 全称（地区库与 GeoJSON 两种写法都要能对上） */
const PROVINCE_ALIAS: Record<string, string> = {
  北京: '北京市',
  天津: '天津市',
  上海: '上海市',
  重庆: '重庆市',
  河北: '河北省',
  山西: '山西省',
  辽宁: '辽宁省',
  吉林: '吉林省',
  黑龙江: '黑龙江省',
  江苏: '江苏省',
  浙江: '浙江省',
  安徽: '安徽省',
  福建: '福建省',
  江西: '江西省',
  山东: '山东省',
  河南: '河南省',
  湖北: '湖北省',
  湖南: '湖南省',
  广东: '广东省',
  海南: '海南省',
  四川: '四川省',
  贵州: '贵州省',
  云南: '云南省',
  陕西: '陕西省',
  甘肃: '甘肃省',
  青海: '青海省',
  台湾: '台湾省',
  内蒙古: '内蒙古自治区',
  广西: '广西壮族自治区',
  西藏: '西藏自治区',
  宁夏: '宁夏回族自治区',
  新疆: '新疆维吾尔自治区',
  香港: '香港特别行政区',
  澳门: '澳门特别行政区',
};

/** 行政区划后缀（去掉后得到简称） */
const PROVINCE_SUFFIX = /(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/u;

/**
 * 省份名 → 简称（「北京市」→「北京」、「内蒙古自治区」→「内蒙古」）
 *
 * @param name 省名（全称或简称均可）
 * @returns 简称；无法识别时原样返回
 */
export function toProvinceShortName(name: string | null | undefined): string {
  const text = (name ?? '').trim();
  if (!text) return '';
  return text.replace(PROVINCE_SUFFIX, '') || text;
}

/**
 * 省份名 → 全称（「北京」→「北京市」、「内蒙古」→「内蒙古自治区」）
 *
 * @param name 省名（全称或简称均可）
 * @returns 全称；无法识别时原样返回
 */
export function toProvinceFullName(name: string | null | undefined): string {
  const text = (name ?? '').trim();
  if (!text) return '';
  if (Object.values(PROVINCE_ALIAS).includes(text)) return text;
  return PROVINCE_ALIAS[toProvinceShortName(text)] ?? text;
}

/**
 * 判断两个省名是否指向同一行政区（全称/简称混写也能对上）
 *
 * @param a 省名
 * @param b 省名
 * @returns 是否同一省份
 */
export function isSameProvince(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = toProvinceFullName(a);
  const right = toProvinceFullName(b);
  return !!left && left === right;
}

/** 地图系列（后端下发的 series 子集） */
interface MapSeriesLike {
  type?: string;
  name?: string;
  map?: string;
  data?: unknown[];
  [key: string]: unknown;
}

/** 地图点（城市经纬度打点） */
export interface MapPoint {
  name: string;
  value: [number, number, number?];
}

/** 图表 option 里与地图相关的结构 */
export interface ChartOptionLike {
  series?: unknown;
  geo?: Record<string, unknown>;
  visualMap?: unknown;
  [key: string]: unknown;
}

/**
 * option 是否含地图系列
 *
 * @param option ECharts option
 * @returns 是否含 series.type=map
 */
export function hasMapSeries(option: unknown): boolean {
  if (!option || typeof option !== 'object') return false;
  const series = (option as ChartOptionLike).series;
  const list = Array.isArray(series) ? series : series ? [series] : [];
  return list.some((s) => !!s && typeof s === 'object' && (s as MapSeriesLike).type === 'map');
}

/**
 * 归一地图数据名称：省份名统一成 GeoJSON 能识别的全称
 *
 * @param data 原始系列数据
 * @returns 归一后的数据；非对象项原样保留
 */
export function normalizeMapData(data: unknown[] | undefined): unknown[] {
  return (data ?? []).map((item) => {
    if (!item || typeof item !== 'object') return item;
    const row = item as Record<string, unknown>;
    if (typeof row.name !== 'string') return item;
    return { ...row, name: toProvinceFullName(row.name) };
  });
}

/**
 * 从地图数据中推导 visualMap 上限
 *
 * @param data 归一后的数据
 * @returns 最大值；无有效数值时 0
 */
export function resolveMapMax(data: unknown[] | undefined): number {
  let max = 0;
  for (const item of data ?? []) {
    const value = (item as { value?: unknown } | null)?.value;
    const num = Array.isArray(value) ? Number(value[0]) : Number(value);
    if (Number.isFinite(num) && num > max) max = num;
  }
  return max;
}

/**
 * 从 series 中提取经纬度点（城市打点）
 *
 * 城市数据有两种来源：`scatter/effectScatter` 系列自带的 [lng, lat] 值，
 * 或地图数据行上附带的 `coord/longitude+latitude`。
 *
 * @param series 地图系列
 * @returns 可打点的点位
 */
export function extractMapPoints(series: MapSeriesLike | undefined): MapPoint[] {
  const points: MapPoint[] = [];
  for (const item of series?.data ?? []) {
    if (!item || typeof item !== 'object') continue;
    const row = item as Record<string, unknown>;
    const name = typeof row.name === 'string' ? row.name : '';
    const coord = row.coord ?? row.coordinate;
    const value = row.value;
    if (Array.isArray(coord) && coord.length >= 2) {
      const lng = Number(coord[0]);
      const lat = Number(coord[1]);
      if (Number.isFinite(lng) && Number.isFinite(lat)) points.push({ name, value: [lng, lat] });
      continue;
    }
    const lng = Number(row.longitude ?? row.lng);
    const lat = Number(row.latitude ?? row.lat);
    if (Number.isFinite(lng) && Number.isFinite(lat) && row.longitude !== undefined) {
      points.push({ name, value: [lng, lat] });
      continue;
    }
    // 地图数据本身带 [lng, lat] 值的（有些后端直接给城市点）
    if (Array.isArray(value) && value.length >= 3 && typeof row.name === 'string') {
      const v0 = Number(value[0]);
      const v1 = Number(value[1]);
      if (Math.abs(v0) <= 180 && Math.abs(v1) <= 90) points.push({ name, value: [v0, v1] });
    }
  }
  return points;
}

/**
 * 把后端 option 转换为可离线渲染的地图 option
 *
 * - 地图系列：数据名称归一为全称、绑定国家级地图、补 visualMap 按数量着色；
 * - 已有 visualMap 时只校正数据、不覆盖后端配色；
 * - 城市点位（scatter，若已有 coordinateSystem=geo 则保留）按经纬度打点。
 *
 * @param option 后端下发的 ECharts option
 * @returns 新 option（不修改入参）；非地图图表原样返回
 */
export function buildMapOption(option: ChartOptionLike): ChartOptionLike {
  const series = Array.isArray(option.series) ? (option.series as MapSeriesLike[]) : [];
  if (!series.some((s) => s?.type === 'map')) return option;

  const normalized = series.map((s) => {
    if (!s || typeof s !== 'object') return s;
    if (s.type !== 'map') {
      // 散点（城市打点）保持后端坐标系统，避免把地理坐标当笛卡尔坐标
      return s;
    }
    const data = normalizeMapData(s.data as unknown[] | undefined);
    const max = resolveMapMax(data);
    return {
      ...s,
      map: CHINA_MAP_NAME,
      roam: s.roam ?? true,
      zoom: s.zoom ?? 1.2,
      label: s.label ?? { show: false },
      emphasis: s.emphasis ?? { label: { show: true }, itemStyle: { areaColor: '#dbe6f8' } },
      data,
      _mapMax: max,
    } as MapSeriesLike;
  });

  const mapMax = Math.max(...normalized.filter((s) => s?.type === 'map').map((s) => Number(s._mapMax) || 0), 0);
  // 去掉内部字段，避免 ECharts 报未知属性
  const clean = normalized.map((s) => {
    if (!s || s.type !== 'map') return s;
    const { _mapMax: _ignored, ...rest } = s;
    return rest;
  });

  const visualMap =
    option.visualMap ??
    (mapMax > 0
      ? {
          type: 'continuous',
          left: 12,
          bottom: 12,
          min: 0,
          max: mapMax,
          inRange: { color: ['#eef4ff', '#9ab7f8', '#3b7cf6', '#1d4ed8'] },
          text: ['高', '低'],
          calculable: true,
        }
      : undefined);

  return { ...option, series: clean, visualMap };
}

/** 已注册地图标记（同一会话不重复注册） */
let registered = false;

/**
 * 注册离线中国地图（首次渲染地图时调用；GeoJSON 随包发布，不走网络）
 *
 * @param register 注册函数（通常为 echarts.registerMap）
 * @returns 是否已注册成功
 */
export function ensureChinaMap(register: (name: string, geo: unknown) => void): boolean {
  if (registered) return true;
  try {
    register(CHINA_MAP_NAME, chinaGeoJson);
    registered = true;
    return true;
  } catch {
    return false;
  }
}

/** 重置注册标记（测试用） */
export function resetChinaMapRegistration(): void {
  registered = false;
}
