/**
 * 数字卡片行（React 版）
 *
 * 与 Vue 侧 CardRow 行为对齐：
 * - 同一 `url` 的卡片合并为一次 `stats` 请求
 * - `refresh` 秒轮询，标签页隐藏暂停、切回立即刷新
 * - 失败指数退避
 * - 卡片声明了 `chart` 时点击打开对应图表弹窗；否则按 `link` 占位符跳转
 * - 环比颜色由后端给出的 changeType 决定语义
 *
 * LF-20：多个 stats 分组用 `Promise.allSettled` 并发，单组失败不拖累其它组；
 * 失败组保留重试入口，无键且加载完成显示 0 而不是永久骨架；可点卡片键盘可达。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Card, Empty, Modal, Skeleton } from "antd";
import { LineChartOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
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
import { localizeChartData, translateChartDeclaration } from "@/utils/chartI18n";
import { ChartPanel } from "@/views/list/components/ChartView";
import { buildChartEntries, CHART_DIALOG_WIDTH, type ChartEntry } from "./ListChartButton";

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

/** 卡片点开的图表弹窗状态 */
interface CardChartDialog {
  key: string;
  title: string;
  entries: ChartEntry[];
  /** 所有绑定图表都取数失败（区别于后端尚未配置数据） */
  failed: boolean;
  item: CubeCardItem;
}

type ChartResult = { ok: true; data: unknown } | { ok: false; error: unknown };

/** 失败退避上限（毫秒） */
const MAX_BACKOFF = 20000;

/** 一个图表标识对应的声明：同组的图一起展示（如用户统计页「趋势」组含主折线与箱线） */
function chartsForKey(all: CubeChartItem[], key: string): CubeChartItem[] {
  const main = all.find((item) => item.key === key);
  if (!main) return [];
  if (!main.group) return [main];
  return all.filter((item) => item.group === main.group);
}

function asValueRow(value: unknown): Record<string, CubeCardValue> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, CubeCardValue>)
    : {};
}

export default function CardRow({
  items = [],
  api: prefix = "",
  query,
  charts = [],
  compact = false,
}: CardRowProps) {
  // app 命名空间：与 t() 一致，并订阅语言切换
  const { t: translate } = useTranslation("app");
  /** 每个 stats 分组最近一次成功的结果：分组 URL → 该组的值 */
  const [groupValues, setGroupValues] = useState<
    Record<string, Record<string, CubeCardValue>>
  >({});
  /** 失败的分组（成功或重试成功后移除） */
  const [failedGroups, setFailedGroups] = useState<Record<string, boolean>>({});
  /** 正在手动重试的分组 */
  const [retrying, setRetrying] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [initial, setInitial] = useState(false);
  const failures = useRef(0);
  const generationRef = useRef(0);
  const mountedRef = useRef(false);
  const retryingRef = useRef<Record<string, boolean>>({});
  /** 卡片点开的图表弹窗 */
  const [dialog, setDialog] = useState<CardChartDialog | null>(null);
  const [chartLoading, setChartLoading] = useState("");
  const latestChart = useRef(0);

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

  /** 所有分组成功值的合并视图：供 `link` 占位符 `{cards.xxx.value}` 解析 */
  const flatValues = useMemo(() => {
    const merged: Record<string, CubeCardValue> = {};
    for (const row of Object.values(groupValues)) Object.assign(merged, row);
    return merged;
  }, [groupValues]);

  // 标记挂载状态：手动重试的晚到响应在卸载后不再写状态
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // 分组取数：Promise.allSettled + 轮询/退避/标签页暂停恢复
  useEffect(() => {
    if (!prefix || groups.length === 0) {
      setInitial(false);
      setLoading(false);
      return;
    }
    const urls = [...groups];
    let cancelled = false;
    let timer: number | undefined;
    let inflight = false;
    let pending = false;
    const generation = ++generationRef.current;
    setInitial(true);

    const stopTimer = () => {
      if (timer !== undefined) {
        window.clearTimeout(timer);
        timer = undefined;
      }
    };

    const scheduleNext = () => {
      stopTimer();
      if (cancelled || refreshSeconds <= 0 || document.hidden) return;
      const delay =
        failures.current > 0
          ? Math.min(MAX_BACKOFF, 5000 * 2 ** (failures.current - 1))
          : refreshSeconds * 1000;
      timer = window.setTimeout(() => {
        timer = undefined;
        void load();
      }, delay);
    };

    const load = async (): Promise<void> => {
      if (cancelled) return;
      if (inflight) {
        // 正在取数又来一次刷新（如切回标签页）：结束后补跑一次
        pending = true;
        return;
      }
      inflight = true;
      stopTimer();
      setLoading(true);
      try {
        const settled = await Promise.allSettled(
          urls.map((url) =>
            api.client.get(stripQuery(url), { params: mergeQuery(query, url) }),
          ),
        );
        if (cancelled || generationRef.current !== generation) return;
        const nextValues: Record<string, Record<string, CubeCardValue>> = {};
        const nextFailed: Record<string, boolean> = {};
        let failedCount = 0;
        settled.forEach((result, index) => {
          const url = urls[index];
          if (result.status === "fulfilled") {
            // api.client 返回 axios 响应，业务体在 res.data；统一信封再解一层
            const payload =
              (result.value as { data?: unknown })?.data ?? result.value;
            nextValues[url] = asValueRow(
              unwrapData<Record<string, CubeCardValue>>(payload),
            );
          } else {
            nextFailed[url] = true;
            failedCount += 1;
          }
        });
        // 成功组整体替换本次值；失败组保留上次成功值，仅标记失败
        setGroupValues((prev) => {
          const merged: Record<string, Record<string, CubeCardValue>> = {};
          for (const url of urls) {
            const row = nextValues[url];
            if (row !== undefined) merged[url] = row;
            else if (prev[url] !== undefined) merged[url] = prev[url];
          }
          return merged;
        });
        setFailedGroups(nextFailed);
        failures.current = failedCount > 0 ? failures.current + 1 : 0;
      } catch {
        // Promise.allSettled 本身不会 reject，这里兜底意外异常
        if (!cancelled && generationRef.current === generation) failures.current += 1;
      } finally {
        if (!cancelled && generationRef.current === generation) {
          setLoading(false);
          setInitial(false);
          inflight = false;
          if (pending) {
            pending = false;
            void load();
          } else {
            scheduleNext();
          }
        }
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        stopTimer();
      } else {
        void load();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    void load();

    return () => {
      cancelled = true;
      if (generationRef.current === generation) generationRef.current += 1;
      stopTimer();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [prefix, groups, query, refreshSeconds]);

  /** 只重试一个失败分组；成功值不会覆盖其它组 */
  const retryGroup = async (url: string): Promise<void> => {
    if (retryingRef.current[url]) return;
    const generation = generationRef.current;
    retryingRef.current[url] = true;
    setRetrying((prev) => ({ ...prev, [url]: true }));
    try {
      const res = await api.client.get(stripQuery(url), {
        params: mergeQuery(query, url),
      });
      if (generationRef.current !== generation || !mountedRef.current) return;
      const payload = (res as { data?: unknown })?.data ?? res;
      const row = asValueRow(unwrapData<Record<string, CubeCardValue>>(payload));
      setGroupValues((prev) => ({ ...prev, [url]: row }));
      setFailedGroups((prev) => {
        if (!prev[url]) return prev;
        const next = { ...prev };
        delete next[url];
        return next;
      });
      failures.current = 0;
    } catch {
      // 重试仍失败：保持失败态与重试按钮
    } finally {
      delete retryingRef.current[url];
      if (mountedRef.current) {
        setRetrying((prev) => {
          if (!prev[url]) return prev;
          const next = { ...prev };
          delete next[url];
          return next;
        });
      }
    }
  };

  /** 打开卡片绑定的图表；返回 false 表示没有绑定（调用方继续走跳转） */
  const openChart = async (item: CubeCardItem): Promise<boolean> => {
    const declarations = item.chart ? chartsForKey(charts, item.chart) : [];
    if (!prefix || declarations.length === 0) return false;

    const requestId = ++latestChart.current;
    setChartLoading(item.key);
    try {
      const responses = await Promise.all(
        declarations.map(async (chart): Promise<ChartResult> => {
          const url = chartUrl(prefix, chart);
          try {
            const res = await api.client.get(stripQuery(url), {
              params: mergeQuery(query, url),
            });
            const payload = (res as { data?: unknown })?.data ?? res;
            return {
              ok: true,
              data: unwrapData<Record<string, unknown>>(payload),
            };
          } catch (error) {
            // 单张图失败不影响其余图表；全部失败时弹窗显示错误与重试
            return { ok: false, error };
          }
        }),
      );
      if (requestId !== latestChart.current) return true;
      const localized = declarations.map((chart) =>
        translateChartDeclaration(chart, (key) => translate(key)),
      );
      const entries = buildChartEntries(
        localized,
        responses.map((res) =>
          res.ok
            ? localizeChartData(res.data, (key) => translate(key))
            : null,
        ),
      );
      setDialog({
        key: item.key,
        title: item.title || item.key,
        entries,
        failed: responses.length > 0 && responses.every((res) => !res.ok),
        item,
      });
      return true;
    } finally {
      if (requestId === latestChart.current) setChartLoading("");
    }
  };

  const closeDialog = () => {
    // 关闭后使仍在途的响应失效，避免弹窗被晚到回包重新打开
    latestChart.current += 1;
    setDialog(null);
    setChartLoading("");
  };

  if (items.length === 0) return null;

  const loadingOrInitial = loading || initial;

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
          const url = item.value == null && prefix ? cardUrl(prefix, item) : "";
          const value: CubeCardValue =
            item.value != null
              ? { value: item.value }
              : url
                ? (groupValues[url]?.[item.key] ?? {})
                : {};
          const failed = Boolean(url && failedGroups[url]);
          const retryPending = Boolean(url && retrying[url]);
          const link = resolveCardLink(item.link ?? value.url, flatValues);
          const title = item.title || item.key;
          const openable = Boolean(item.chart && chartKeys.has(item.chart));
          const clickable = openable || Boolean(link);
          const activate = () => {
            if (openable) {
              void openChart(item);
              return;
            }
            if (link) window.location.assign(link);
          };
          return (
            <Card
              key={item.key}
              size="small"
              hoverable={clickable}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              aria-label={
                openable ? `${title} ${translate("查看图表")}` : clickable ? title : undefined
              }
              onClick={clickable ? activate : undefined}
              onKeyDown={
                clickable
                  ? (e) => {
                      // 只响应卡片自身聚焦时的按键，避免卡片里的重试按钮回传给卡片
                      if (e.target !== e.currentTarget) return;
                      if (e.key !== "Enter" && e.key !== " ") return;
                      e.preventDefault();
                      activate();
                    }
                  : undefined
              }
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
                  {title}
                </div>
                <div
                  style={{
                    marginTop: compact ? 1 : 4,
                    fontSize: compact ? 15 : 20,
                    fontWeight: 600,
                    lineHeight: compact ? "20px" : "24px",
                  }}
                >
                  {value.value != null ? (
                    value.value
                  ) : failed ? (
                    <span role="alert" style={{ display: "inline-flex", alignItems: "center" }}>
                      <Button
                        type="link"
                        size="small"
                        loading={retryPending}
                        title={translate("chart.loadFailed")}
                        aria-label={`${translate("重试")} ${title}`}
                        style={{ padding: 0, height: "auto", fontSize: compact ? 12 : 14 }}
                        onClick={(e) => {
                          e.stopPropagation();
                          void retryGroup(url);
                        }}
                      >
                        {translate("重试")}
                      </Button>
                    </span>
                  ) : loadingOrInitial ? (
                    <Skeleton.Input active size="small" style={{ width: 60 }} />
                  ) : (
                    0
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
                  aria-hidden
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
        title={dialog?.title ?? translate("图表")}
        width={CHART_DIALOG_WIDTH}
        footer={null}
        destroyOnHidden
        onCancel={closeDialog}
      >
        {dialog &&
          (dialog.entries.length > 0 ? (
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
          ) : dialog.failed ? (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={translate("chart.loadFailed")}
            >
              <Button
                size="small"
                loading={chartLoading === dialog.key}
                onClick={() => void openChart(dialog.item)}
              >
                {translate("重试")}
              </Button>
            </Empty>
          ) : (
            <Empty
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description={translate("chart.empty")}
            />
          ))}
      </Modal>
    </>
  );
}
