/**
 * 图表视图（表格/图表视图切换的图表侧，规范 §7.6）
 *
 * charts 返回 ECharts 配置数组（option 对象），逐个渲染；
 * 独立成视图不占表格空间，自适应容器宽度，窗口缩放时自动重绘。
 *
 * 布局：第一个图表（通常为主图，信息量最大）占满整行，其余图表两列并排，
 * 避免多图表纵向堆叠时视觉拥挤、主图不突出。
 */
import { useEffect, useRef } from 'react';
import { Empty, Spin } from 'antd';
import * as echarts from 'echarts';
import { t } from '@/i18n';
import { buildMapOption, ensureChinaMap, hasMapSeries, type ChartOptionLike } from '../utils/chartMap';

export interface ChartViewProps {
  /** ECharts 配置数组 */
  charts: unknown[];
}

export default function ChartView({ charts }: ChartViewProps) {
  if (!charts.length) return <Empty description={t('暂无图表数据')} />;

  return (
    <div className="cube-chart-view">
      {charts.map((option, i) => (
        <ChartPanel key={i} option={option} full={i === 0} />
      ))}
    </div>
  );
}

/**
 * 单张图表面板。图表弹窗按图逐张渲染时直接用它，避免再套一层「第一个占满整行」的布局。
 *
 * @param props.option ECharts option
 * @param props.full 是否占满整行（列表图表视图的主图用）
 * @param props.height 画布高度，缺省 360
 */
export function ChartPanel({
  option,
  full,
  height = 360,
}: {
  option: unknown;
  full?: boolean;
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ref.current || !option || typeof option !== 'object') return;
    // series.type=map：注册随包发布的离线中国地图，按数量 visualMap 着色（SPA-30r，不引用在线地图服务）
    if (hasMapSeries(option)) ensureChinaMap((name, geo) => echarts.registerMap(name, geo as never));
    const el = ref.current;
    const chart = echarts.init(el);
    chart.setOption(buildMapOption(option as ChartOptionLike) as echarts.EChartsOption);
    const resize = () => chart.resize();
    window.addEventListener('resize', resize);
    // 弹窗、侧栏等容器尺寸变化不一定触发 window.resize，直接观察画布容器；
    // 避免图表沿用初始窄宽度，切开后留下大块空白。
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(resize);
      observer.observe(el);
    }
    return () => {
      window.removeEventListener('resize', resize);
      observer?.disconnect();
      chart.dispose();
    };
  }, [option]);

  return (
    <div className={`cube-chart-panel${full ? ' cube-chart-panel-full' : ''}`}>
      <Spin spinning={!option}>
        <div ref={ref} style={{ width: '100%', height }} />
      </Spin>
    </div>
  );
}
