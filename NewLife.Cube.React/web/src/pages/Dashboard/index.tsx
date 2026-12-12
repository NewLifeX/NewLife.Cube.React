/**
 * 用户中心看板（React 版）
 *
 * 与 Vue 看板布局刻意不同：单列主视图 + 热力矩阵 + 密集卡片。
 * 数据完全由后端 `/Admin/Dashboard/meta` 声明驱动，本页不硬编码任何图表数据。
 *
 * 渲染器：多数图用默认 ECharts，热力矩阵用 Chart.js（后端声明 renderer: "chartjs"）。
 */
import { useCallback, useEffect, useState } from 'react';
import { Avatar, Button, Card, Skeleton } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import { useTranslation } from 'react-i18next';
import api from '@/api';
import CardRow from '@/components/visual/CardRow';
import ChartBoard from '@/components/visual/ChartBoard';
import ChartCard from '@/components/visual/ChartCard';
import { pickZone, unwrapData, type CubeCardItem, type CubeChartItem } from '@newlifex/cube';

const API_PREFIX = '/Admin/ReactDashboard';

export default function DashboardPage() {
  const { t, i18n } = useTranslation();
  const [cards, setCards] = useState<CubeCardItem[]>([]);
  const [charts, setCharts] = useState<CubeChartItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.client.get(`${API_PREFIX}/meta`);
      // api.client 返回 axios 响应，业务体在 res.data；统一信封 { code, data } 再解一层
      const payload = (res as { data?: unknown })?.data ?? res;
      const body = unwrapData<{ cards?: CubeCardItem[]; charts?: CubeChartItem[] }>(payload) ?? {};
      setCards(body.cards ?? []);
      setCharts(body.charts ?? []);
    } catch {
      // 声明取不到时页面保留欢迎区，不弹错误打断进入
      setCards([]);
      setCharts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const hour = new Date().getHours();
  const greetKey =
    hour < 6
      ? 'dashboard.greetNight'
      : hour < 12
        ? 'dashboard.greetMorning'
        : hour < 18
          ? 'dashboard.greetAfternoon'
          : 'dashboard.greetEvening';
  const greeting = t(greetKey);

  /** 弹窗型图表：看板内不占位置，单列一块方便查看 */
  const dialogCharts = charts.filter((e) => (e.mode ?? 'dialog') === 'dialog');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 16 }}>
      <Card styles={{ body: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16 } }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
          <Avatar size={44}>{greeting.slice(0, 1)}</Avatar>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 600 }}>{greeting}</div>
            <div style={{ marginTop: 4, fontSize: 13, opacity: 0.7 }}>{t('dashboard.subtitle')}</div>
          </div>
        </div>
        <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void load()}>
          {t('common.refresh')}
        </Button>
      </Card>

      {loading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <>
          <CardRow items={pickZone(cards, 'top')} api={API_PREFIX} />
          <ChartBoard items={pickZone(charts, 'top')} api={API_PREFIX} />
          <CardRow items={pickZone(cards, 'bottom')} api={API_PREFIX} />
          <ChartBoard items={pickZone(charts, 'bottom')} api={API_PREFIX} />
          {dialogCharts.length > 0 ? (
            <Card size="small" title={t('listChart.title')}>
              <div
                style={{ display: 'grid', gridTemplateColumns: 'repeat(24, minmax(0, 1fr))', gap: 12 }}
              >
                {dialogCharts.map((item) => (
                  <ChartCard key={item.key} item={{ ...item, mode: 'card' }} api={API_PREFIX} prefetch />
                ))}
              </div>
            </Card>
          ) : null}
        </>
      )}

      {/* 显式依赖语言：后端标题按请求语言下发，切换后重取一次 */}
      <span hidden>{i18n.language}</span>
    </div>
  );
}
