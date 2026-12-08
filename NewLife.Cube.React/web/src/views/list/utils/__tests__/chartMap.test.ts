/**
 * 图表地图渲染（SPA-30r）
 *
 * 覆盖：省份名简称/全称归一、map 系列判定的数据归一与 visualMap 着色、
 * 离线 GeoJSON 注册（不引用在线地图服务）。
 */
import { describe, expect, it, vi } from 'vitest';
import {
  CHINA_MAP_NAME,
  buildMapOption,
  ensureChinaMap,
  extractMapPoints,
  hasMapSeries,
  isSameProvince,
  normalizeMapData,
  resetChinaMapRegistration,
  resolveMapMax,
  toProvinceFullName,
  toProvinceShortName,
} from '../chartMap';

describe('省份名归一', () => {
  it('简称 ↔ 全称互转，行政区划后缀完整处理', () => {
    expect(toProvinceShortName('广东省')).toBe('广东');
    expect(toProvinceShortName('内蒙古自治区')).toBe('内蒙古');
    expect(toProvinceShortName('香港特别行政区')).toBe('香港');
    expect(toProvinceFullName('北京')).toBe('北京市');
    expect(toProvinceFullName('新疆')).toBe('新疆维吾尔自治区');
    // 已是全称时原样返回
    expect(toProvinceFullName('广西壮族自治区')).toBe('广西壮族自治区');
    // 无法识别时原样返回，不丢字
    expect(toProvinceFullName('未知地区')).toBe('未知地区');
    expect(isSameProvince('广东', '广东省')).toBe(true);
    expect(isSameProvince('广东', '广西')).toBe(false);
  });
});

describe('地图系列转换', () => {
  const option = {
    title: { text: '按省份分布' },
    series: [
      { type: 'map', name: '数量', data: [{ name: '广东省', value: 30 }, { name: '北京', value: 10 }] },
    ],
  };

  it('识别 series.type=map', () => {
    expect(hasMapSeries(option)).toBe(true);
    expect(hasMapSeries({ series: [{ type: 'bar', data: [] }] })).toBe(false);
    expect(hasMapSeries(null)).toBe(false);
  });

  it('数据名称归一为全称，按数量生成 visualMap 着色', () => {
    const out = buildMapOption(option);
    const series = out.series as Array<Record<string, unknown>>;
    expect(series[0].map).toBe(CHINA_MAP_NAME);
    expect((series[0].data as Array<{ name: string }>).map((d) => d.name)).toEqual(['广东省', '北京市']);
    const visualMap = out.visualMap as Record<string, unknown>;
    expect(visualMap.type).toBe('continuous');
    expect(visualMap.max).toBe(30);
    // 不残留内部字段
    expect(series[0]).not.toHaveProperty('_mapMax');
  });

  it('已有 visualMap 时不覆盖后端配色；非地图图表原样返回', () => {
    const custom = { ...option, visualMap: { min: 0, max: 100, inRange: { color: ['#000', '#fff'] } } };
    expect((buildMapOption(custom).visualMap as Record<string, unknown>).max).toBe(100);
    const bar = { series: [{ type: 'bar', data: [1, 2] }] };
    expect(buildMapOption(bar)).toBe(bar);
    expect(resolveMapMax([{ value: [12] }, { value: 5 }])).toBe(12);
    expect(normalizeMapData([{ name: '内蒙古自治区', value: 1 }])).toEqual([{ name: '内蒙古自治区', value: 1 }]);
  });

  it('城市按经纬度打点（coord / longitude+latitude）', () => {
    const points = extractMapPoints({
      type: 'map',
      data: [
        { name: '深圳', coord: [114.06, 22.55] },
        { name: '广州', longitude: 113.26, latitude: 23.13 },
        { name: '无坐标' },
      ],
    });
    expect(points).toEqual([
      { name: '深圳', value: [114.06, 22.55] },
      { name: '广州', value: [113.26, 23.13] },
    ]);
  });

  it('注册随包发布的离线中国地图（不请求在线地图服务）', () => {
    resetChinaMapRegistration();
    const register = vi.fn();
    expect(ensureChinaMap(register)).toBe(true);
    expect(register).toHaveBeenCalledTimes(1);
    expect(register.mock.calls[0][0]).toBe('china');
    const geo = register.mock.calls[0][1] as { type: string; features: unknown[] };
    expect(geo.type).toBe('FeatureCollection');
    expect(geo.features.length).toBeGreaterThan(30);
    // 已注册后不重复调用
    ensureChinaMap(register);
    expect(register).toHaveBeenCalledTimes(1);
  });
});
