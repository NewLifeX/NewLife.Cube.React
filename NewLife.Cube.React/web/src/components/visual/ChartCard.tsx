/**
 * 图表卡片（React 版）
 *
 * 按 `meta.charts` 的一条声明渲染：进入视口才取数、`refresh` 秒轮询、独立失败。
 * 渲染器由 `renderer` 字段解析；本端不认识时只坏这一张卡，不影响同页其他图。
 */
import { useEffect, useRef, useState } from 'react';
import { Empty, Skeleton } from 'antd';
import { useTranslation } from 'react-i18next';
import api from '@/api';
import { chartUrl, layoutStyle, mergeQuery, stripQuery, unwrapData, type CubeChartItem } from '@newlifex/cube';
import { resolveRenderer } from '@/rendering/chartRenderers';

export interface ChartCardProps {
  item: CubeChartItem;
  /** 实体前缀，用于推导缺省取数地址 */
  api: string;
  /** 页面当前查询条件；声明 `follow: 'list'` 时才携带 */
  query?: Record<string, unknown>;
}

export default function ChartCard({ item, api: apiPrefix, query }: ChartCardProps) {
  const { t } = useTranslation();
  const root = useRef<HTMLElement>(null);
  const [option, setOption] = useState<Record<string, unknown> | null>(null);
  const [failed, setFailed] = useState(false);
  const [visible, setVisible] = useState(false);

  const Renderer = resolveRenderer(item.renderer);
  const url = chartUrl(apiPrefix, item);
  const style = layoutStyle(item.layout);

  // 视口加载：滚动到才取数，避免首屏并发一堆请求
  useEffect(() => {
    const el = root.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const ob = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setVisible(true);
    });
    ob.observe(el);
    return () => ob.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let timer: number | undefined;
    let failures = 0;

    const load = async () => {
      try {
        const base = item.follow === 'list' ? query : undefined;
        const res = await api.client.get(stripQuery(url), { params: mergeQuery(base, url) });
        if (cancelled) return;
        // api.client 返回 axios 响应，业务体在 res.data；统一信封再解一层
        const payload = (res as { data?: unknown })?.data ?? res;
        setOption(unwrapData<Record<string, unknown>>(payload));
        setFailed(false);
        failures = 0;
      } catch {
        if (cancelled) return;
        setFailed(true);
        failures += 1;
      } finally {
        if (cancelled) return;
        const seconds = item.refresh ?? 0;
        if (seconds > 0) {
          // 失败退避 5s→10s→20s，成功后复位
          const delay = failures > 0 ? Math.min(20000, 5000 * 2 ** (failures - 1)) : seconds * 1000;
          timer = window.setTimeout(() => void load(), delay);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [visible, url, item.follow, item.refresh, query]);

  return (
    <section ref={root} style={{ ...style, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
      <div style={{ padding: '8px 12px', fontSize: 13, fontWeight: 600 }}>{item.title || item.key}</div>
      <div style={{ flex: 1, minHeight: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {!Renderer ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('chart.unsupportedRenderer')} />
        ) : failed ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('chart.loadFailed')} />
        ) : visible && !option ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('chart.empty')} />
        ) : option ? (
          <Renderer option={option} />
        ) : (
          <Skeleton active paragraph={{ rows: 4 }} />
        )}
      </div>
    </section>
  );
}
