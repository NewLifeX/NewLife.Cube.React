/**
 * 数字卡片行（React 版）
 *
 * 与 Vue 侧 CardRow 行为对齐：
 * - 同一 `url` 的卡片合并为一次 `stats` 请求
 * - `refresh` 秒轮询，标签页隐藏暂停、切回立即刷新
 * - 失败指数退避
 * - 卡片声明了 `chart` 时点击打开对应图表弹窗；否则按 `link` 占位符跳转
 * - 环比颜色由后端给出的 changeType 决定语义
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Card, Modal, Skeleton } from "antd";
import { LineChartOutlined } from "@ant-design/icons";
import api from "@/api";
import {
  cardUrl,
  chartUrl,
  layoutStyle,
  mergeQuery,
  resolveCardLink,
  stripQuery,
  unwrapData,
  type CubeCardItem,
  type CubeCardValue,
  type CubeChartItem,
} from "@newlifex/cube";
import { t } from "@/i18n";
import { ChartPanel } from "@/views/list/components/ChartView";

export interface CardRowProps {
  items?: CubeCardItem[];
  /** 实体前缀 */
  api?: string;
  /** 页面当前查询条件 */
  query?: Record<string, unknown>;
  /** 页面图表声明。卡片声明了 `chart` 时点卡片打开对应图表 */
  charts?: CubeChartItem[];
  /** 紧凑模式：放在工具栏一行内的小卡片 */
  compact?: boolean;
}

/** 弹窗内一张图 */
interface ChartEntry {
  key: string;
  title: string;
  option: Record<string, unknown>;
}

/** 失败退避上限（毫秒） */
const MAX_BACKOFF = 20000;

/** 一个图表标识对应的声明：同组的图一起展示（如用户统计页「趋势」组含主折线与箱线） */
function chartsForKey(all: CubeChartItem[], key: string): CubeChartItem[] {
  const main = all.find((item) => item.key === key);
  if (!main) return [];
  if (!main.group) return [main];
  return all.filter((item) => item.group === main.group);
}

export default function CardRow({
  items = [],
  api: prefix = "",
  query,
  charts = [],
  compact = false,
}: CardRowProps) {
  const [values, setValues] = useState<Record<string, CubeCardValue>>({});
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const failures = useRef(0);
  /** 卡片点开的图表弹窗 */
  const [dialog, setDialog] = useState<{
    title: string;
    entries: ChartEntry[];
  } | null>(null);
  const [chartLoading, setChartLoading] = useState("");

  // 卡片按 url 分组：同一组只发一次请求
  const groups = useMemo(
    () =>
      Array.from(
        new Set(
          items
            .filter((e) => e.value == null && prefix)
            .map((e) => cardUrl(prefix, e)),
        ),
      ),
    [items, prefix],
  );

  /** 有绑定图表的卡片 key 集合 */
  const chartKeys = useMemo(() => new Set(charts.map((e) => e.key)), [charts]);

  /** 卡片中要求刷新的最小间隔 */
  const refreshSeconds = useMemo(() => {
    const list = items.map((e) => e.refresh ?? 0).filter((v) => v > 0);
    return list.length ? Math.min(...list) : 0;
  }, [items]);

  /** 打开卡片绑定的图表；返回 false 表示没有绑定（调用方继续走跳转） */
  const openChart = async (item: CubeCardItem): Promise<boolean> => {
    const declarations = item.chart ? chartsForKey(charts, item.chart) : [];
    if (!prefix || declarations.length === 0) return false;

    setChartLoading(item.key);
    try {
      const responses = await Promise.all(
        declarations.map(async (chart) => {
          const url = chartUrl(prefix, chart);
          try {
            const res = await api.client.get(stripQuery(url), {
              params: mergeQuery(query, url),
            });
            const payload = (res as { data?: unknown })?.data ?? res;
            return unwrapData<Record<string, unknown>>(payload);
          } catch {
            // 单张图失败不影响其余图表；全部失败时弹窗显示空状态
            return null;
          }
        }),
      );
      const entries: ChartEntry[] = [];
      declarations.forEach((chart, index) => {
        const option = responses[index];
        if (option && typeof option === "object") {
          entries.push({
            key: chart.key,
            title: chart.title || chart.key,
            option,
          });
        }
      });
      setDialog({ title: item.title || item.key, entries });
      return true;
    } finally {
      setChartLoading("");
    }
  };

  useEffect(() => {
    if (!prefix || groups.length === 0) return;
    let cancelled = false;
    let timer: number | undefined;

    const load = async () => {
      setLoading(true);
      try {
        const responses = await Promise.all(
          groups.map((url) =>
            api.client.get(stripQuery(url), { params: mergeQuery(query, url) }),
          ),
        );
        if (cancelled) return;
        const merged: Record<string, CubeCardValue> = {};
        for (const res of responses) {
          // api.client 返回 axios 响应，业务体在 res.data
          const payload = (res as { data?: unknown })?.data ?? res;
          Object.assign(
            merged,
            unwrapData<Record<string, CubeCardValue>>(payload) ?? {},
          );
        }
        setValues(merged);
        failures.current = 0;
      } catch {
        if (!cancelled) failures.current += 1;
      } finally {
        // finally 里提前 return 会吞掉异常（ESLint no-unsafe-finally），改成条件分支
        if (!cancelled) {
          setLoading(false);
          if (refreshSeconds > 0 && !document.hidden) {
            const delay =
              failures.current > 0
                ? Math.min(MAX_BACKOFF, 5000 * 2 ** (failures.current - 1))
                : refreshSeconds * 1000;
            timer = window.setTimeout(() => void load(), delay);
          }
        }
      }
    };

    void load();

    const onVisibility = () => {
      if (document.hidden) {
        if (timer !== undefined) window.clearTimeout(timer);
        timer = undefined;
      } else {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [prefix, groups, query, refreshSeconds, tick]);

  if (items.length === 0) return null;

  return (
    <>
      <div
        style={{
          display: compact ? "flex" : "grid",
          gridTemplateColumns: compact ? undefined : "repeat(24, minmax(0, 1fr))",
          alignItems: compact ? "stretch" : undefined,
          gap: compact ? 8 : 12,
          marginBottom: compact ? 0 : 16,
          overflowX: compact ? "auto" : undefined,
          maxWidth: compact ? "100%" : undefined,
        }}
      >
        {items.map((item) => {
          const value =
            item.value != null
              ? { value: item.value }
              : (values[item.key] ?? {});
          const link = resolveCardLink(item.link ?? value.url, values);
          const openable = Boolean(item.chart && chartKeys.has(item.chart));
          return (
            <Card
              key={item.key}
              size="small"
              hoverable={openable || Boolean(link)}
              onClick={() => {
                if (openable) {
                  void openChart(item);
                  return;
                }
                if (link) window.location.assign(link);
              }}
              style={
                compact
                  ? { flex: "0 0 auto", minWidth: 132 }
                  : { ...layoutStyle(item.layout), minWidth: 0 }
              }
              styles={{
                body: {
                  display: "flex",
                  alignItems: "center",
                  gap: compact ? 8 : 12,
                  padding: compact ? "6px 10px" : "14px 16px",
                },
              }}
            >
              <span
                style={{
                  width: compact ? 28 : 38,
                  height: compact ? 28 : 38,
                  flexShrink: 0,
                  borderRadius: "50%",
                  background: item.color ?? "var(--el-color-primary)",
                }}
              />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: compact ? 11 : 12,
                    lineHeight: compact ? "15px" : undefined,
                    opacity: 0.7,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {item.title || item.key}
                </div>
                <div
                  style={{
                    marginTop: compact ? 1 : 4,
                    fontSize: compact ? 15 : 20,
                    fontWeight: 600,
                    lineHeight: compact ? "20px" : "24px",
                  }}
                >
                  {value.value == null ? (
                    <Skeleton.Input active size="small" style={{ width: 60 }} />
                  ) : (
                    value.value
                  )}
                  {value.change ? (
                    <span
                      style={{
                        marginLeft: compact ? 4 : 6,
                        fontSize: compact ? 11 : 12,
                        fontWeight: 400,
                        color:
                          value.changeType === "down"
                            ? "var(--el-color-danger)"
                            : value.changeType === "warning"
                              ? "var(--el-color-warning)"
                              : "var(--el-color-success)",
                      }}
                    >
                      {value.change}
                    </span>
                  ) : null}
                </div>
              </div>
              {/* 绑定了图表的卡片给出「点开看图表」提示，避免用户不知道卡片可点 */}
              {openable && (
                <LineChartOutlined
                  aria-label={t("查看图表")}
                  spin={chartLoading === item.key}
                  style={{ flexShrink: 0, opacity: 0.45 }}
                />
              )}
            </Card>
          );
        })}
      </div>
      <Modal
        open={Boolean(dialog)}
        title={dialog?.title ?? t("图表")}
        width={960}
        footer={null}
        destroyOnHidden
        onCancel={() => setDialog(null)}
      >
        {dialog && dialog.entries.length > 0 && (
          <div
            className="cube-chart-dialog-grid"
            style={{ maxHeight: "72vh", overflowY: "auto" }}
          >
            {dialog.entries.map((entry) => (
              <section key={entry.key} className="cube-chart-dialog-panel">
                {dialog.entries.length > 1 && (
                  <h4 className="cube-chart-dialog-title">{entry.title}</h4>
                )}
                <ChartPanel option={entry.option} height={340} />
              </section>
            ))}
          </div>
        )}
      </Modal>
    </>
  );
}
