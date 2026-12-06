/**
 * 远程用户模糊选择
 *
 * 用于日志等大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch` 取前 20 条建议，提交用户编号。
 *
 * 搜索失败时在控件下方明确提示并保留已选用户；成功重试后清除错误。
 * 输入变化立即作废在途请求，避免旧响应在防抖窗口内覆盖新查询。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Select, Typography } from 'antd';
import { searchUsers, type UserSearchItem } from '@/api/userSearch';
import { t } from '@/i18n';

/** 下拉选项 */
interface UserOption {
  value: number;
  label: string;
}

export interface UserSearchSelectProps {
  value?: number | string | null;
  onChange?: (value: number | undefined) => void;
  placeholder?: string;
  disabled?: boolean;
}

/** 用户行 → 选项；名称优先昵称，附带代码便于区分同名 */
function toOption(row: UserSearchItem): UserOption | null {
  const id = Number(row.id ?? 0);
  if (!id) return null;
  const name = String(row.displayName ?? row.name ?? row.code ?? '');
  const code = String(row.code ?? '');
  return { value: id, label: name && code && name !== code ? `${name}（${code}）` : name || code || `#${id}` };
}

export default function UserSearchSelect({ value, onChange, placeholder, disabled }: UserSearchSelectProps) {
  const [options, setOptions] = useState<UserOption[]>([]);
  // 已选用户单独保存：搜索结果刷新/失败清空 options 时，回显名称或编号不丢失
  const [selectedOption, setSelectedOption] = useState<UserOption | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  const selected = Number(value);
  const selectedId = Number.isFinite(selected) && selected > 0 ? selected : undefined;

  const load = async (keyword: string) => {
    const current = ++seq.current;
    setLoading(true);
    try {
      const rows = await searchUsers(keyword);
      if (current !== seq.current) return;
      setOptions(rows.map(toOption).filter((item): item is UserOption => item != null));
      // 成功重试后清除上一次失败提示
      setError('');
    } catch {
      if (current !== seq.current) return;
      // 明确失败：不把网络/接口错误伪装成“暂无数据”；已选用户由 displayOptions 保留
      setOptions([]);
      setError(t('用户搜索失败，请重试'));
    } finally {
      if (current === seq.current) setLoading(false);
    }
  };

  const onSearch = (keyword: string) => {
    // 输入即作废在途请求：旧响应即使在 300ms 防抖窗口内返回，也不得覆盖新查询
    seq.current++;
    if (timer.current) clearTimeout(timer.current);
    // 立即清掉旧建议（保留已选用户），避免新结果返回前仍可选中旧词条
    setOptions([]);
    setError('');
    setLoading(true);
    timer.current = setTimeout(() => void load(keyword.trim()), 300);
  };

  useEffect(() => {
    void load('');
    return () => {
      // 卸载后让所有在途请求失效
      // eslint-disable-next-line react-hooks/exhaustive-deps
      seq.current++;
      if (timer.current) clearTimeout(timer.current);
    };
    // 仅在挂载时拉一次首屏建议
  }, []);

  // 外部值变化：先占位编号；options 中有名称时由下一个 effect 升级
  useEffect(() => {
    if (!selectedId) {
      setSelectedOption(null);
      return;
    }
    setSelectedOption((prev) => {
      if (prev?.value === selectedId) return prev;
      const hit = options.find((item) => item.value === selectedId);
      return hit ?? { value: selectedId, label: `#${selectedId}` };
    });
    // options 仅作为首次占位参考，名称升级由下方 effect 负责
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // 选项刷新后，用搜索结果中的名称替换编号占位
  useEffect(() => {
    if (!selectedId) return;
    const hit = options.find((item) => item.value === selectedId);
    if (!hit) return;
    setSelectedOption((prev) => (prev?.value === selectedId && prev.label === hit.label ? prev : hit));
  }, [options, selectedId]);

  // 搜索结果不含已选用户时补回，保证回显名称或编号
  const displayOptions = useMemo(() => {
    if (!selectedOption) return options;
    return options.some((item) => item.value === selectedOption.value) ? options : [selectedOption, ...options];
  }, [options, selectedOption]);

  return (
    <>
      <Select
        showSearch
        allowClear
        filterOption={false}
        value={selectedId}
        loading={loading}
        disabled={disabled}
        status={error ? 'error' : undefined}
        placeholder={placeholder || t('请输入用户名')}
        options={displayOptions}
        onSearch={onSearch}
        onChange={(next) => onChange?.(next == null ? undefined : Number(next))}
        onOpenChange={(open) => open && options.length === 0 && void load('')}
        notFoundContent={error || (loading ? t('加载中') : t('暂无数据'))}
        style={{ width: '100%' }}
      />
      {error && (
        <Typography.Text type="danger" role="alert" style={{ display: 'block', fontSize: 12, marginTop: 4 }}>
          {error}
        </Typography.Text>
      )}
    </>
  );
}
