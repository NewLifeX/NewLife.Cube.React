/**
 * 关联表远程选择（SPA-20r，对齐 MVC `_SelectUser` / `_SelectDepartment`）
 *
 * 编辑/搜索字段带 `mapField` + `mapProvider` 时，提交的是关联键而不是显示名。
 * 关联表很大（用户、租户、部门）时后端不下发 `dataSource`，这里按关键字远程检索，
 * 避免预加载全量选项；搜索区再也不会因此退化成「最小值/最大值」数字区间。
 *
 * 数据来源：
 * - 用户实体：`/Cube/UserSearch?key=`（按用户名/昵称/手机号模糊匹配）；
 * - 其它实体：`GET /api/{entity}?q=` 取前 20 条，显示字段取 `mapProvider.display`。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Select, Typography } from 'antd';
import { api } from '@/api';
import { searchUsers } from '@/api/userSearch';
import { getFieldValue } from '@/utils/caseInsensitive';
import {
  MAP_SEARCH_LIMIT,
  mapProviderParams,
  mapProviderPath,
  normalizeMapOptions,
  toMapKey,
  isUserProvider as isUserProviderShared,
} from '@newlifex/cube';
import { t } from '@/i18n';
import type { MapProviderMeta } from '@/types/field';

/** 下拉候选 */
export interface MapOption {
  value: number | string;
  label: string;
}

export interface MapSelectProps {
  /** 关联表信息（后端 `/meta` 的 `mapProvider`） */
  provider: MapProviderMeta;
  /** 当前值（关联键） */
  value?: number | string | null;
  /** 值变更回调，提交关联键（整型键转 number） */
  onChange?: (value: number | string | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
  /** 最多取多少条建议（默认 20） */
  limit?: number;
}

/**
 * 是否用户实体（走专用模糊检索接口）
 *
 * @param provider 关联表信息
 * @returns 是否用户实体
 */
export function isUserProvider(provider: MapProviderMeta): boolean {
  // 判定已上收到 @newlifex/cube
  return isUserProviderShared(provider as never);
}

/**
 * 关联表列表接口地址。用户实体在 Admin 区域，其余按实体名推导。
 *
 * @param provider 关联表信息
 * @returns 相对接口路径（不含 /api 前缀，由 api.client 统一拼接）
 */
export function resolveProviderPath(provider: MapProviderMeta): string {
  // 区域按后端下发的 area 决定；api.client 会统一拼 /api 前缀，这里去掉它
  return mapProviderPath(provider as never).replace(/^\/api/, '');
}

/**
 * 从关联表行中读取关联键
 *
 * @param provider 关联表信息
 * @param row 关联表行
 * @returns 关联键；无有效值时 null
 */
export function readProviderKey(provider: MapProviderMeta, row: unknown): number | string | null {
  const keyName = provider.key || 'Id';
  const raw = getFieldValue(row, keyName) ?? getFieldValue(row, 'Id');
  if (raw === undefined || raw === null || raw === '') return null;
  return typeof raw === 'number' ? raw : String(raw);
}

/**
 * 从关联表行中读取显示文字
 *
 * @param provider 关联表信息
 * @param row 关联表行
 * @param key 关联键（显示字段缺失时兜底为 #键）
 * @returns 显示文字
 */
export function readProviderLabel(provider: MapProviderMeta, row: unknown, key: number | string): string {
  const names = [provider.display, 'DisplayName', 'Name', 'Code', 'UserName'].filter(
    (name): name is string => !!name,
  );
  for (const name of names) {
    const v = getFieldValue(row, name);
    if (v !== undefined && v !== null && typeof v !== 'object' && String(v).trim() !== '') return String(v);
  }
  return `#${key}`;
}

/**
 * 关联表行 → 下拉候选
 *
 * @param provider 关联表信息
 * @param row 关联表行
 * @returns 候选；无有效键时 null
 */
export function toMapOption(provider: MapProviderMeta, row: unknown): MapOption | null {
  // 键与显示字段的归一走共享包；本皮肤额外认 UserName 作为显示字段兜底
  const one = normalizeMapOptions(provider as never, [row])[0];
  if (one) return { value: one.value, label: one.label };

  const key = readProviderKey(provider, row);
  if (key === null) return null;
  return { value: key, label: readProviderLabel(provider, row, key) };
}

/**
 * 归一提交值：整型关联键以数字提交，避免后端反序列化失败
 *
 * @param value 原始选中值
 * @returns 数字或字符串；清空时 undefined
 */
export function normalizeMapValue(value: unknown): number | string | undefined {
  return toMapKey(value);
}

/** 取响应数据数组（后端返回 {code,data:[...]} 或裸数组） */
function unwrapRows(response: unknown): unknown[] {
  const body = (response as { data?: unknown } | undefined)?.data;
  if (Array.isArray(body)) return body;
  const inner = (body as { data?: unknown } | undefined)?.data;
  return Array.isArray(inner) ? inner : [];
}

export default function MapSelect({ provider, value, onChange, placeholder, disabled, limit = 20 }: MapSelectProps) {
  const [options, setOptions] = useState<MapOption[]>([]);
  // 已选项单独保存：候选刷新/失败清空时，回显名称或编号不丢失
  const [selected, setSelected] = useState<MapOption | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const selectedValue = value === null || value === undefined || value === '' ? undefined : value;

  /** 按关键字检索候选（用户走专用接口，其余走实体列表接口） */
  const load = async (keyword: string) => {
    const current = ++seq.current;
    setLoading(true);
    try {
      let rows: unknown[];
      if (isUserProvider(provider)) {
        rows = await searchUsers(keyword);
      } else {
        const res = await api.client.get(resolveProviderPath(provider), {
          // 关键字统一用 key（实测 q=xxx 在多数实体上得 0 行）
          params: { ...mapProviderParams(provider as never, keyword), pageSize: limit || MAP_SEARCH_LIMIT, pageIndex: 1 },
        });
        rows = unwrapRows(res);
      }
      if (current !== seq.current) return;
      const list = rows
        .slice(0, limit)
        .map((row) => toMapOption(provider, row))
        .filter((item): item is MapOption => item != null);
      setOptions(list);
      setError('');
    } catch {
      if (current !== seq.current) return;
      // 明确失败：不把接口错误伪装成「暂无数据」
      setOptions([]);
      setError(t('关联数据加载失败，请重试'));
    } finally {
      if (current === seq.current) setLoading(false);
    }
  };

  const onSearch = (keyword: string) => {
    // 输入即作废在途请求，避免旧响应覆盖新查询
    seq.current++;
    if (timer.current) clearTimeout(timer.current);
    setOptions([]);
    setError('');
    setLoading(true);
    timer.current = setTimeout(() => void load(keyword.trim()), 300);
  };

  // 挂载与实体变化时拉一次首屏建议
  useEffect(() => {
    void load('');
    return () => {
      seq.current++;
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider.entity]);

  // 外部值变化：先用候选名称占位，候选里没有时显示 #编号
  useEffect(() => {
    if (selectedValue === undefined) {
      setSelected(null);
      return;
    }
    setSelected((prev) => {
      if (prev && String(prev.value) === String(selectedValue)) return prev;
      const hit = options.find((item) => String(item.value) === String(selectedValue));
      return hit ?? { value: selectedValue as number | string, label: `#${selectedValue}` };
    });
    // options 仅作首次占位参考，名称升级由下方 effect 负责
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedValue]);

  // 候选刷新后，用搜索结果中的名称替换编号占位
  useEffect(() => {
    if (selectedValue === undefined) return;
    const hit = options.find((item) => String(item.value) === String(selectedValue));
    if (!hit) return;
    setSelected((prev) => (prev && prev.label === hit.label ? prev : hit));
  }, [options, selectedValue]);

  // 搜索结果不含已选项时补回，保证回显名称或编号
  const displayOptions = useMemo(() => {
    if (!selected) return options;
    return options.some((item) => String(item.value) === String(selected.value)) ? options : [selected, ...options];
  }, [options, selected]);

  return (
    <>
      <Select
        showSearch
        allowClear
        filterOption={false}
        value={selectedValue as number | string | undefined}
        loading={loading}
        disabled={disabled}
        status={error ? 'error' : undefined}
        placeholder={placeholder || t('输入关键字搜索')}
        options={displayOptions}
        onSearch={onSearch}
        onChange={(next) => onChange?.(normalizeMapValue(next))}
        onOpenChange={(open) => open && !options.length && void load('')}
        notFoundContent={error || (loading ? t('加载中') : t('暂无数据'))}
        style={{ width: '100%' }}
        data-testid="map-select"
      />
      {error && (
        <Typography.Text type="danger" role="alert" style={{ display: 'block', fontSize: 12, marginTop: 4 }}>
          {error}
        </Typography.Text>
      )}
    </>
  );
}
