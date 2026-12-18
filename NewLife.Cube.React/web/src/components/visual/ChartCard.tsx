/**
 * 图表卡片（React 版）
 *
 * 按 `meta.charts` 的一条声明渲染。与 Vue 侧 ChartCard 行为对齐：
 * - 视口懒加载：滚动到才取数
 * - `refresh` 秒轮询；标签页隐藏时暂停，切回立即刷新一次
 * - 失败指数退避 5s→10s→20s，成功后复位
 * - 渲染器按 `renderer` 解析；本端不认识时只坏这一张
 *
 * 预取能力：`prefetch` 为 true 时不等视口，直接取数（弹窗内图表用）。
 */
import { useEffect, useRef, useState } from 'react';
import { Card, Empty, Skeleton, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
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
  /** 跳过视口判断直接取数（弹窗场景） */
  prefetch?: boolean;
}

/** 失败退避上限（毫秒） */
const MAX_BACKOFF = 20000;

export default function ChartCard({ item, api: apiPrefix, query, prefetch }: ChartCardProps) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const [option, setOption] = useState<Record<string, unknown> | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [visible, setVisible] = useState(Boolean(prefetch));
  /** 手动刷新计数：变化时重新取数，不重建轮询 */
  const [tick, setTick] = useState(0);

  const Renderer = resolveRenderer(item.renderer);
  const url = chartUrl(apiPrefix, item);
  const style = layoutStyle(item.layout);

  // 视口懒加载
  useEffect(() => {
    if (prefetch) {
      setVisible(true);
      return;
    }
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
  }, [prefetch]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    let timer: number | undefined;
    let failures = 0;

    const schedule = () => {
      const seconds = item.refresh ?? 0;
      if (seconds <= 0 || document.hidden) return;
      const delay = failures > 0 ? Math.min(MAX_BACKOFF, 5000 * 2 ** (failures - 1)) : seconds * 1000;
      timer = window.setTimeout(() => void load(), delay);
    };

    const load = async () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
      setLoading(true);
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
        if (!cancelled) {
          setFailed(true);
          failures += 1;
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
          schedule();
        }
      }
    };

    void load();

    // 标签页切回时立即刷新一次，避免看到过旧数据
    const onVisibility = () => {
      if (document.hidden) {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = undefined;
      } else {
        void load();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [visible, url, item.follow, item.refresh, query, tick]);

  const body = !Renderer ? (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('chart.unsupportedRenderer')} />
  ) : failed ? (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('chart.loadFailed')} />
  ) : visible && !loading && !option ? (
    <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('chart.empty')} />
  ) : option ? (
    <Renderer option={option} />
  ) : (
    <Skeleton active paragraph={{ rows: 4 }} />
  );

  return (
    <div
      ref={root}
      style={{
        ...style,
        minWidth: 0,
        minHeight: style.height ? undefined : 260,
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <Card
        size="small"
        title={item.title || item.key}
        extra={
          item.refresh ? (
            <Tooltip title={t('common.refresh')}>
              <ReloadOutlined onClick={() => setTick((v) => v + 1)} />
            </Tooltip>
          ) : undefined
        }
        style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}
        styles={{
          body: {
            flex: 1,
            minHeight: 200,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            justifyContent: 'center',
            overflow: 'hidden',
          },
        }}
      >
        {body}
      </Card>
    </div>
  );
}
