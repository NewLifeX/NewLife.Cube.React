/**
 * 列表页「图表」按钮 + 弹窗（React 版，与 Vue 侧 ListChartButton/ListChartDialog 对齐）
 *
 * 显隐完全由后端 `meta.charts` 决定：存在 `mode: 'dialog'` 的声明才显示按钮。
 * 按钮按声明的 `group` 分组，不同分组各出一个按钮（组内多图时按钮文案取组名，
 * 单图时取图名），点击后按各图自己的地址并发取数，在弹窗里并排展示。
 */
import { useCallback, useRef, useState } from "react";
import { App, Button, Empty, Modal, Spin } from "antd";
import { LineChartOutlined } from "@ant-design/icons";
import { useTranslation } from "react-i18next";
import {
  chartUrl,
  mergeQuery,
  stripQuery,
  unwrapData,
  type CubeChartItem,
} from "@newlifex/cube";
import { api } from "@/api";
import { t } from "@/i18n";
import { localizeChartData, translateChartDeclaration } from "@/utils/chartI18n";
import { ChartPanel } from "@/views/list/components/ChartView";

/** 弹窗内一张图：声明标识、标题与 option 本体 */
export interface ChartEntry {
  key: string;
  title: string;
  option: Record<string, unknown>;
}

/** 图表按钮分组 */
export interface ChartGroup {
  key: string;
  label: string;
  charts: CubeChartItem[];
}

/** 取弹窗类声明（`mode` 缺省视为 dialog） */
export function dialogCharts(
  items: CubeChartItem[] | undefined,
): CubeChartItem[] {
  return (items ?? []).filter((item) => (item.mode ?? "dialog") === "dialog");
}

/**
 * 按 `group` 把弹窗类声明拆成多个按钮。
 *
 * 未分组：单图取图名，多图用默认文案；分组：多图用组名（组名是同组共用语义），单图取图名。
 * @param items 全部图表声明
 * @param fallback 默认按钮文案
 */
export function groupDialogCharts(
  items: CubeChartItem[] | undefined,
  fallback: string,
): ChartGroup[] {
  const groups = new Map<string, CubeChartItem[]>();
  for (const item of dialogCharts(items)) {
    const key = (item.group ?? "").trim();
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }

  return [...groups.entries()].map(([key, charts]) => ({
    key: key || "__default__",
    label: key
      ? charts.length > 1
        ? key
        : charts[0]?.title || charts[0]?.key || fallback
      : charts.length === 1
        ? charts[0]?.title || charts[0]?.key || fallback
        : fallback,
    charts,
  }));
}

function hasOption(value: unknown): value is Record<string, unknown> {
  return value !== null && value !== undefined && typeof value === "object";
}

/** 按声明顺序拼装弹窗条目，过滤掉无数据的图 */
export function buildChartEntries(
  charts: CubeChartItem[],
  responses: unknown[],
): ChartEntry[] {
  const entries: ChartEntry[] = [];
  charts.forEach((item, index) => {
    const option = responses[index];
    if (!hasOption(option)) return;
    entries.push({ key: item.key, title: item.title || item.key, option });
  });
  return entries;
}

export interface ListChartButtonProps {
  /** 实体前缀 */
  api?: string;
  /** 后端全部图表声明，按 group 自动切分按钮 */
  items?: CubeChartItem[];
  /** 页面当前查询条件 */
  query?: Record<string, unknown>;
  /** 按钮文案；给出时只渲染一个按钮承载全部弹窗类图表 */
  label?: string;
}

type ChartResult = { ok: true; data: unknown } | { ok: false; error: unknown };

/** 图表弹窗宽度：桌面双列时单张图仍有足够阅读宽度 */
export const CHART_DIALOG_WIDTH = 1200;

/** 从请求异常里提取可读原因（仅作加载失败提示的补充） */
function failureReason(error: unknown): string {
  if (typeof error !== "object" || error === null) return "";
  const e = error as { response?: { data?: { message?: unknown } }; message?: unknown };
  const server = e.response?.data?.message;
  if (typeof server === "string" && server.trim()) return server.trim();
  if (typeof e.message === "string" && e.message.trim()) return e.message.trim();
  return "";
}

export default function ListChartButton({
  api: prefix = "",
  items = [],
  query,
  label,
}: ListChartButtonProps) {
  const { message } = App.useApp();
  // 订阅语言切换：按钮文案、标题与 option 文字随之更新
  const { i18n } = useTranslation();
  const language = i18n.language;
  const [visible, setVisible] = useState(false);
  const [entries, setEntries] = useState<ChartEntry[]>([]);
  const [loadingKey, setLoadingKey] = useState("");
  const latest = useRef(0);

  const translate = useCallback((key: string) => t(key), [language]);
  const localizedItems = items.map((item) => translateChartDeclaration(item, translate));
  const buttons: ChartGroup[] = label
    ? [{ key: "default", label, charts: dialogCharts(localizedItems) }]
    : groupDialogCharts(localizedItems, t("图表"));

  const open = useCallback(
    async (group: ChartGroup) => {
      if (!prefix || group.charts.length === 0) return;
      const requestId = ++latest.current;
      setLoadingKey(group.key);
      try {
        const responses = await Promise.all(
          group.charts.map(async (item): Promise<ChartResult> => {
            const url = chartUrl(prefix, item);
            try {
              const res = await api.client.get(stripQuery(url), {
                params: mergeQuery(query, url),
              });
              const payload = (res as { data?: unknown })?.data ?? res;
              return { ok: true, data: unwrapData<Record<string, unknown>>(payload) };
            } catch (error) {
              // 单张图失败不影响其余图表；全部失败时下面统一提示
              return { ok: false, error };
            }
          }),
        );
        // 旧请求晚到时不覆盖新一次点击的结果
        if (requestId !== latest.current) return;
        const failed = responses.filter((res): res is { ok: false; error: unknown } => !res.ok);
        if (failed.length === responses.length) {
          const reason = failureReason(failed[0]?.error);
          // 全部失败是加载错误，不能伪装成「暂无图表数据」；表格保持原样
          message.error(reason ? `${t("chart.loadFailed")}: ${reason}` : t("chart.loadFailed"));
          return;
        }
        const localizedCharts = group.charts.map((item) => translateChartDeclaration(item, translate));
        const localizedOptions = responses.map((res) =>
          res.ok ? localizeChartData(res.data, translate) : null,
        );
        const list = buildChartEntries(localizedCharts, localizedOptions);
        if (list.length === 0) {
          message.warning(t("chart.empty"));
          return;
        }
        setEntries(list);
        setVisible(true);
      } finally {
        if (requestId === latest.current) setLoadingKey("");
      }
    },
    [prefix, query, message, translate],
  );

  if (buttons.length === 0) return null;

  return (
    <>
      {buttons.map((group) => (
        <Button
          key={group.key}
          icon={<LineChartOutlined />}
          loading={loadingKey === group.key}
          disabled={loadingKey !== "" && loadingKey !== group.key}
          onClick={() => void open(group)}
        >
          {group.label}
        </Button>
      ))}
      <Modal
        open={visible}
        title={t("图表")}
        width={CHART_DIALOG_WIDTH}
        footer={null}
        destroyOnHidden
        onCancel={() => setVisible(false)}
      >
        {entries.length === 0 ? (
          <Empty description={t("chart.empty")} />
        ) : (
          <Spin spinning={loadingKey !== ""}>
            <div
              className="cube-chart-dialog-grid"
              style={{ maxHeight: "72vh", overflowY: "auto" }}
            >
              {entries.map((entry) => (
                <section key={entry.key} className="cube-chart-dialog-panel">
                  {entries.length > 1 && (
                    <h4 className="cube-chart-dialog-title">{entry.title}</h4>
                  )}
                  <div style={{ height: 340 }}>
                    <ChartPanel option={entry.option} height={340} />
                  </div>
                </section>
              ))}
            </div>
          </Spin>
        )}
      </Modal>
    </>
  );
}
