/**
 * 远程用户模糊选择
 *
 * 用于日志等大基数关联字段（后端 `itemType=user`）：输入用户名/昵称/手机号，
 * 调 `/Cube/UserSearch` 取前 20 条建议，提交用户编号。
 */
import { useEffect, useRef, useState } from 'react';
import { Select } from 'antd';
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
  const [loading, setLoading] = useState(false);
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
      const list = rows.map(toOption).filter((item): item is UserOption => item != null);
      // 搜索结果可能不含当前选中用户，保留原选项避免回显变成编号
      if (selectedId) {
        const currentOption = options.find((item) => item.value === selectedId);
        if (currentOption && !list.some((item) => item.value === currentOption.value)) list.unshift(currentOption);
      }
      setOptions(list);
    } catch {
      if (current === seq.current) setOptions([]);
    } finally {
      if (current === seq.current) setLoading(false);
    }
  };

  const onSearch = (keyword: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(keyword.trim()), 300);
  };

  useEffect(() => {
    void load('');
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // 仅在挂载时拉一次首屏建议
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // 外部回填（如 URL userId）但当前选项没有该用户时，补一个编号占位选项
    if (!selectedId || options.some((item) => item.value === selectedId)) return;
    setOptions((prev) => [{ value: selectedId, label: `#${selectedId}` }, ...prev]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  return (
    <Select
      showSearch
      allowClear
      filterOption={false}
      value={selectedId}
      loading={loading}
      disabled={disabled}
      placeholder={placeholder || t('请输入用户名')}
      options={options}
      onSearch={onSearch}
      onChange={(next) => onChange?.(next == null ? undefined : Number(next))}
      onOpenChange={(open) => open && options.length === 0 && void load('')}
      notFoundContent={loading ? t('加载中') : t('暂无数据')}
      style={{ width: '100%' }}
    />
  );
}
