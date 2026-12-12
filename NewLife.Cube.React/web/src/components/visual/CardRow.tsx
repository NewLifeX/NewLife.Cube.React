/**
 * 数字卡片行（React 版）
 *
 * 与 Vue 侧 CardRow 行为对齐：
 * - 同一 `url` 的卡片合并为一次 `stats` 请求
 * - `refresh` 秒轮询，标签页隐藏暂停、切回立即刷新
 * - 失败指数退避
 * - 点击按 `link` 占位符跳转（支持 `{id}`、`{cards.xxx.value}`）
 * - 环比颜色由后端给出的 changeType 决定语义
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, Skeleton } from 'antd';
import api from '@/api';
import {
  cardUrl,
  layoutStyle,
  mergeQuery,
  resolveCardLink,
  stripQuery,
  unwrapData,
  type CubeCardItem,
  type CubeCardValue,
} from '@newlifex/cube';

export interface CardRowProps {
  items?: CubeCardItem[];
  /** 实体前缀 */
  api?: string;
  /** 页面当前查询条件 */
  query?: Record<string, unknown>;
}

/** 失败退避上限（毫秒） */
const MAX_BACKOFF = 20000;

export default function CardRow({ items = [], api: prefix = '', query }: CardRowProps) {
  const [values, setValues] = useState<Record<string, CubeCardValue>>({});
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);
  const failures = useRef(0);

  // 卡片按 url 分组：同一组只发一次请求
  const groups = useMemo(
    () => Array.from(new Set(items.filter((e) => e.value == null && prefix).map((e) => cardUrl(prefix, e)))),
    [items, prefix],
  );

  /** 卡片中要求刷新的最小间隔 */
  const refreshSeconds = useMemo(() => {
    const list = items.map((e) => e.refresh ?? 0).filter((v) => v > 0);
    return list.length ? Math.min(...list) : 0;
  }, [items]);

  useEffect(() => {
    if (!prefix || groups.length === 0) return;
    let cancelled = false;
    let timer: number | undefined;

    const load = async () => {
      setLoading(true);
      try {
        const responses = await Promise.all(
          groups.map((url) => api.client.get(stripQuery(url), { params: mergeQuery(query, url) })),
        );
        if (cancelled) return;
        const merged: Record<string, CubeCardValue> = {};
        for (const res of responses) {
          // api.client 返回 axios 响应，业务体在 res.data
          const payload = (res as { data?: unknown })?.data ?? res;
          Object.assign(merged, unwrapData<Record<string, CubeCardValue>>(payload) ?? {});
        }
        setValues(merged);
        failures.current = 0;
      } catch {
        if (!cancelled) failures.current += 1;
      } finally {
        if (cancelled) return;
        setLoading(false);
        if (refreshSeconds > 0 && !document.hidden) {
          const delay =
            failures.current > 0 ? Math.min(MAX_BACKOFF, 5000 * 2 ** (failures.current - 1)) : refreshSeconds * 1000;
          timer = window.setTimeout(() => void load(), delay);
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
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [prefix, groups, query, refreshSeconds, tick]);

  if (items.length === 0) return null;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(24, minmax(0, 1fr))',
        gap: 12,
        marginBottom: 16,
      }}
    >
      {items.map((item) => {
        const value = item.value != null ? { value: item.value } : (values[item.key] ?? {});
        const link = resolveCardLink(item.link ?? value.url, values);
        return (
          <Card
            key={item.key}
            size="small"
            hoverable={Boolean(link)}
            onClick={() => {
              if (link) window.location.assign(link);
            }}
            style={{ ...layoutStyle(item.layout), minWidth: 0 }}
            styles={{ body: { display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px' } }}
          >
            <span
              style={{
                width: 38,
                height: 38,
                flexShrink: 0,
                borderRadius: '50%',
                background: item.color ?? 'var(--el-color-primary)',
              }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, opacity: 0.7, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {item.title || item.key}
              </div>
              <div style={{ marginTop: 4, fontSize: 20, fontWeight: 600, lineHeight: '24px' }}>
                {value.value == null ? <Skeleton.Input active size="small" style={{ width: 60 }} /> : value.value}
                {value.change ? (
                  <span
                    style={{
                      marginLeft: 6,
                      fontSize: 12,
                      fontWeight: 400,
                      color:
                        value.changeType === 'down'
                          ? 'var(--el-color-danger)'
                          : value.changeType === 'warning'
                            ? 'var(--el-color-warning)'
                            : 'var(--el-color-success)',
                    }}
                  >
                    {value.change}
                  </span>
                ) : null}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
