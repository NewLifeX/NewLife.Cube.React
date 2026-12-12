/**
 * 数字卡片行（React 版）
 *
 * 按 `meta.cards` 渲染指标卡：值由后端格式化，环比颜色由后端给出语义。
 * 同一 `url` 的卡片合并为一次 `stats` 请求。
 */
import { useEffect, useState } from 'react';
import { Skeleton } from 'antd';
import api from '@/api';
import { cardUrl, layoutStyle, mergeQuery, stripQuery, unwrapData, type CubeCardItem, type CubeCardValue } from '@newlifex/cube';

export interface CardRowProps {
  items?: CubeCardItem[];
  api?: string;
  query?: Record<string, unknown>;
}

export default function CardRow({ items = [], api: prefix = '', query }: CardRowProps) {
  const [values, setValues] = useState<Record<string, CubeCardValue>>({});
  const [loading, setLoading] = useState(false);

  // 卡片按 url 分组：同一组只发一次请求
  const groups = Array.from(
    new Set(items.filter((e) => e.value == null && prefix).map((e) => cardUrl(prefix, e))),
  );

  useEffect(() => {
    if (!prefix || groups.length === 0) return;
    let cancelled = false;
    setLoading(true);

    Promise.all(groups.map((url) => api.client.get(stripQuery(url), { params: mergeQuery(query, url) })))
      .then((responses) => {
        if (cancelled) return;
        const merged: Record<string, CubeCardValue> = {};
        for (const res of responses) {
          // api.client 返回 axios 响应，业务体在 res.data
          const payload = (res as { data?: unknown })?.data ?? res;
          Object.assign(merged, unwrapData<Record<string, CubeCardValue>>(payload) ?? {});
        }
        setValues(merged);
      })
      .catch(() => {
        if (!cancelled) setValues({});
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // groups 由 items 派生，依赖 items 即可
  }, [prefix, items, query]);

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
        return (
          <div
            key={item.key}
            style={{
              ...layoutStyle(item.layout),
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              padding: '14px 16px',
              border: '1px solid var(--el-border-color-lighter)',
              borderRadius: 6,
              background: 'var(--el-bg-color)',
              minWidth: 0,
            }}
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
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
