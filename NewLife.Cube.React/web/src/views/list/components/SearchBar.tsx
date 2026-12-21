/**
 * 搜索栏（动态搜索控件）
 *
 * 依据 resolveSearchControl 渲染 text / numberRange / dateRange / datetimeRange /
 * timeRange / lov / lovMulti / switch / fileExists 控件。
 * 布局：条件与操作按钮（搜索/重置/展开）同一 flex-wrap 容器，按钮落在最后一行右侧，
 * 行满时自动换行并靠右对齐（对齐主流 QueryFilter 与规范 §7.2）。
 * 搜索参数约定（对齐 Vue）：
 * - 文本/值集/开关 → formData[field]
 * - 数值/时间范围 → formData[`${field}_min`] / formData[`${field}_max`]
 * - 日期/日期时间范围 → formData[field] = [start, end]
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, DatePicker, Input, InputNumber, Select, Space, TimePicker, Tooltip } from 'antd';
import { DownOutlined, QuestionCircleOutlined, UpOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import LovSelect from '@/components/field/LovSelect';
import FocusClearInput from '@/components/field/FocusClearInput';
import AreaCascader from '@/components/field/AreaCascader';
import UserSearchSelect from './UserSearchSelect';
import MapSelect from './MapSelect';
import { resolveSearchControl, resolveAreaMaxLevel } from '@/utils/fieldControl';
import { toFieldMeta } from '@/types/field';
import { getFieldRenderer } from '@/rendering/fieldRenderers';
import type { FieldMapping } from '@newlifex/cube';
import type { FieldMeta, SearchControlType } from '@/types/field';
import { useReactSetting } from '@/stores/reactSetting';
import { t } from '@/i18n';
import {
  buildSearchParams,
  resolveSearchRangeControl,
  searchLockKeys,
  splitSearchFields,
} from '../utils/searchParams';

export { splitSearchFields } from '../utils/searchParams';

export interface SearchBarProps {
  fields: FieldMapping[];
  onSearch: (params: Record<string, unknown>) => void;
  onReset: () => void;
  /** 外部 URL 查询参数映射的初始搜索值（如工作台指标卡跳转日志页），变化时回填表单 */
  initialValues?: Record<string, unknown>;
  /** 页面扩展插槽（META-6）：追加在搜索/重置按钮右侧 */
  extra?: React.ReactNode;
  /** 由当前 URL 带入的固定条件（除 q 外不可被搜索/重置改写） */
  lockedQuery?: Record<string, unknown>;
}

/** 范围类控件（占 2 格，避免被压缩） */
const RANGE_CONTROLS: SearchControlType[] = ['numberRange', 'dateRange', 'datetimeRange', 'timeRange'];

/** 最小格子宽度，与 entity.css 中 .cube-search-grid 的 minmax 保持一致 */
const MIN_CELL = 200;

/** 折叠时最多显示的行数（规范 §7.2：条件多时折叠，避免挤压表格） */
const MAX_ROWS = 2;

/** 是否范围类控件 */
function isRangeControl(control: SearchControlType): boolean {
  return RANGE_CONTROLS.includes(control);
}

/** 单字段搜索控件 */
function SearchControl({
  field,
  control,
  value,
  onChange,
}: {
  field: FieldMapping;
  control: SearchControlType;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const meta = toFieldMeta(field.field);
  const placeholder = t('请输入{{name}}', { name: meta.displayName || meta.name });
  const label = meta.displayName || meta.name;
  // React 皮肤设置：搜索文本框清除图标开关
  const { inputClear } = useReactSetting();

  // 字段级渲染器优先（后端下发 view，前端注册组件）
  const external = getFieldRenderer(meta.view);
  if (external) {
    const Comp = external.component;
    return <Comp field={meta} value={value} onChange={onChange} />;
  }

  switch (control) {
    case 'text':
      return (
        <FocusClearInput
          showClear={inputClear}
          placeholder={placeholder}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
      );
    case 'numberRange': {
      const range = Array.isArray(value) ? (value as [number | null, number | null]) : [null, null];
      return (
        <Space.Compact style={{ width: '100%' }}>
          <InputNumber
            placeholder={t('最小值')}
            value={range[0]}
            onChange={(v) => onChange([v, range[1]])}
            style={{ width: '50%' }}
          />
          <InputNumber
            placeholder={t('最大值')}
            value={range[1]}
            onChange={(v) => onChange([range[0], v])}
            style={{ width: '50%' }}
          />
        </Space.Compact>
      );
    }
    case 'dateRange': {
      const range = Array.isArray(value) ? (value as [string, string]) : null;
      return (
        <Space.Compact style={{ width: '100%' }}>
          <DatePicker.RangePicker
            value={range ? [dayjs(range[0]), dayjs(range[1])] : null}
            onChange={(dates) => onChange(dates ? [dates[0]?.format('YYYY-MM-DD'), dates[1]?.format('YYYY-MM-DD')] : undefined)}
            style={{ width: '100%' }}
          />
          {/* 上一/下一周期：整体平移同等长度的时间窗，长周期报表不用反复手填（与 MVC 三皮肤一致）。
              只在已选定完整区间时提供，否则平移长度无从计算 */}
          {range?.[0] && range?.[1] && (
            <>
              <Tooltip title={t('上一周期')}>
                <Button
                  aria-label={t('上一周期')}
                  data-range-step="prev"
                  onClick={() => {
                    const start = dayjs(range[0]);
                    const end = dayjs(range[1]);
                    // 区间长度 = 天数 + 1（含首尾两天），平移后长度保持不变
                    const step = end.diff(start, 'day') + 1;
                    onChange([start.subtract(step, 'day').format('YYYY-MM-DD'), end.subtract(step, 'day').format('YYYY-MM-DD')]);
                  }}
                >
                  ‹
                </Button>
              </Tooltip>
              <Tooltip title={t('下一周期')}>
                <Button
                  aria-label={t('下一周期')}
                  data-range-step="next"
                  onClick={() => {
                    const start = dayjs(range[0]);
                    const end = dayjs(range[1]);
                    const step = end.diff(start, 'day') + 1;
                    onChange([start.add(step, 'day').format('YYYY-MM-DD'), end.add(step, 'day').format('YYYY-MM-DD')]);
                  }}
                >
                  ›
                </Button>
              </Tooltip>
            </>
          )}
        </Space.Compact>
      );
    }
    case 'datetimeRange': {
      const range = Array.isArray(value) ? (value as [string, string]) : null;
      return (
        <DatePicker.RangePicker
          showTime
          value={range ? [dayjs(range[0]), dayjs(range[1])] : null}
          onChange={(dates) =>
            onChange(dates ? [dates[0]?.toISOString(), dates[1]?.toISOString()] : undefined)
          }
          style={{ width: '100%' }}
        />
      );
    }
    case 'timeRange': {
      const range = Array.isArray(value) ? (value as [string, string]) : [null, null];
      return (
        <Space.Compact>
          <TimePicker
            placeholder={t('起')}
            value={range[0] ? dayjs(range[0], 'HH:mm:ss') : null}
            onChange={(d) => onChange([d ? d.format('HH:mm:ss') : null, range[1]])}
            style={{ width: '100%' }}
          />
          <TimePicker
            placeholder={t('止')}
            value={range[1] ? dayjs(range[1], 'HH:mm:ss') : null}
            onChange={(d) => onChange([range[0], d ? d.format('HH:mm:ss') : null])}
            style={{ width: '100%' }}
          />
        </Space.Compact>
      );
    }
    case 'lov':
      return (
        <LovSelect
          lovCode={meta.lovCode}
          dataSource={meta.dataSource}
          placeholder={t('请选择{{label}}', { label })}
          value={value as string}
          onChange={onChange}
        />
      );
    case 'lovMulti':
      return (
        <LovSelect
          lovCode={meta.lovCode}
          dataSource={meta.dataSource}
          multiple
          placeholder={t('请选择{{label}}', { label })}
          value={value as string[]}
          onChange={onChange}
        />
      );
    case 'user':
      return (
        <UserSearchSelect
          value={value as number | string | null | undefined}
          onChange={onChange}
          placeholder={placeholder}
        />
      );
    case 'map':
      // 关联表映射（mapProvider）：远程模糊选择，提交关联键，不退化成数值区间（SPA-20r）
      return meta.mapProvider ? (
        <MapSelect
          provider={meta.mapProvider}
          value={value as number | string | null | undefined}
          onChange={onChange}
          placeholder={placeholder}
        />
      ) : (
        <FocusClearInput
          showClear={inputClear}
          placeholder={placeholder}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
      );
    case 'hidden':
      // 无数据源、无映射的纯数值列：按约定不提供该搜索项
      return null;
    case 'areaCascader':
      // 省市区级联选择：层级由后端 ItemType 后缀（area1~4）推导，值提交最后选中的地区编号
      return (
        <AreaCascader
          maxLevel={resolveAreaMaxLevel(meta)}
          value={typeof value === 'number' ? value : value != null && value !== '' ? Number(value) : undefined}
          onChange={(v) => onChange(v)}
        />
      );
    case 'switch':
      return (
        <Select
          allowClear
          placeholder={t('全部')}
          value={value == null ? undefined : value === true || value === 'true' ? '1' : '0'}
          onChange={(v) => onChange(v == null ? undefined : v === '1')}
          options={[
            { value: '1', label: t('是') },
            { value: '0', label: t('否') },
          ]}
          style={{ width: '100%' }}
        />
      );
    case 'fileExists':
      return (
        <Select
          allowClear
          placeholder={t('全部')}
          value={value == null ? undefined : value === true || value === '1' ? '1' : '0'}
          onChange={(v) => onChange(v == null ? undefined : v === '1')}
          options={[
            { value: '1', label: t('有附件') },
            { value: '0', label: t('无附件') },
          ]}
          style={{ width: '100%' }}
        />
      );
    default:
      return (
        <FocusClearInput
          showClear={inputClear}
          placeholder={placeholder}
          value={(value as string) ?? ''}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
      );
  }
}

/** 待渲染的搜索单元格 */
interface SearchCell {
  fm: FieldMapping;
  wide: boolean;
  range: boolean;
}

export default function SearchBar({
  fields,
  onSearch,
  onReset,
  initialValues,
  extra,
  lockedQuery,
}: SearchBarProps) {
  const [formData, setFormData] = useState<Record<string, unknown>>({});
  const [expanded, setExpanded] = useState(false);
  const [visibleCount, setVisibleCount] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  // React 皮肤设置：搜索文本框清除图标开关
  const { inputClear } = useReactSetting();

  // 单元格顺序：普通条件 → 区间条件（区间占 2 格）；关键字单独放在动作区、紧邻搜索按钮
  const cells = useMemo<SearchCell[]>(() => {
    const groups = splitSearchFields(fields);
    const list: SearchCell[] = [];
    for (const fm of groups.normals) {
      const control = resolveSearchControl(toFieldMeta(fm.field));
      // hidden：无数据源、无映射的纯数值列，不渲染该搜索项（也不占折叠格子）
      if (control === 'hidden') continue;
      list.push({ fm, wide: isRangeControl(control), range: false });
    }
    for (const fm of groups.ranges) list.push({ fm, wide: true, range: true });
    return list;
  }, [fields]);

  /** 关键字查询项（kind=keyword）：作为最后一个查询项紧邻搜索按钮，不显示标签 */
  const keywordField = useMemo(() => splitSearchFields(fields).keyword, [fields]);
  const keywordName = keywordField ? toFieldMeta(keywordField.field).name : 'q';
  const keywordPlaceholder = keywordField
    ? t('请输入{{name}}', { name: toFieldMeta(keywordField.field).displayName || t('关键字') })
    : t('请输入关键字');
  const lockedKeys = useMemo(
    () => new Set(Object.keys(lockedQuery ?? {}).map((key) => key.toLowerCase())),
    [lockedQuery],
  );
  const isCellLocked = useCallback(
    (cell: SearchCell) => {
      const meta = toFieldMeta(cell.fm.field);
      const control = cell.range ? resolveSearchRangeControl(meta) : resolveSearchControl(meta);
      return searchLockKeys(meta, control, cell.range).some((key) => lockedKeys.has(key));
    },
    [lockedKeys],
  );
  const lockedFieldNames = useMemo(
    () => new Set(cells.filter(isCellLocked).map((cell) => toFieldMeta(cell.fm.field).name)),
    [cells, isCellLocked],
  );
  const editableFields = useMemo(
    () =>
      fields.filter((fm) => {
        const meta = toFieldMeta(fm.field);
        const controls = splitSearchFields([fm]);
        const control = controls.ranges.length
          ? resolveSearchRangeControl(meta)
          : resolveSearchControl(meta);
        return !searchLockKeys(meta, control, controls.ranges.length > 0).some((key) => lockedKeys.has(key));
      }),
    [fields, lockedKeys],
  );

  // 字段变化时重置；外部 URL 参数（initialValues）优先回显
  useEffect(() => {
    setFormData(initialValues && Object.keys(initialValues).length ? { ...initialValues } : {});
    setExpanded(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields]);

  // 外部查询条件变化（URL 跳转、列表内「下级」等同页筛选链接）：回填表单值；
  // 条件清空（如重置后 URL 变化）时同步清空，避免旧条件残留在输入框里
  useEffect(() => {
    setFormData(initialValues ? { ...initialValues } : {});
  }, [initialValues]);

  // 折叠可见数：按容器宽度估算列数，折叠时最多显示 MAX_ROWS 行（区间控件占 2 格）
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;

    const calc = () => {
      const width = el.clientWidth;
      // 预留操作按钮区宽度，让「搜索/重置/展开」尽量留在最后一行右侧
      const actionsWidth = actionsRef.current?.offsetWidth ?? 0;
      const cols = Math.max(1, Math.floor((width - actionsWidth) / MIN_CELL));
      let used = 0;
      let count = 0;
      for (const c of cells) {
        const need = cols > 1 && c.wide ? 2 : 1;
        if (used + need > cols * MAX_ROWS) break;
        used += need;
        count++;
      }
      setVisibleCount(count);
    };

    calc();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(calc);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [cells]);

  const setValue = (key: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [key]: value }));
  };

  const handleSearch = (override?: Record<string, unknown>) => {
    // 固定范围由父级 withFixed 最终合并；搜索表单只提交可编辑项
    onSearch(buildSearchParams(editableFields, override ?? formData));
  };

  const handleReset = () => {
    setFormData((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([key]) => lockedFieldNames.has(key))),
    );
    onReset();
  };

  // 没有条件也没有关键字项时才不渲染搜索区；只有关键字项时仍显示关键字框 + 查询按钮
  if (!cells.length && !keywordField) return null;

  // 存在已填/回显条件时自动展开，避免条件被折叠隐藏（如工作台指标卡跳转携带 dtStart/success=false）
  const hasFilled =
    (keywordField != null && formData[keywordName] != null && formData[keywordName] !== '') ||
    Object.keys(formData).some(
      (k) => formData[k] != null && formData[k] !== '' && !(Array.isArray(formData[k]) && (formData[k] as unknown[]).length === 0),
    );
  const visibleCells = expanded || hasFilled ? cells : cells.slice(0, visibleCount);
  const canCollapse = cells.length > visibleCount;

  return (
    <div className="cube-search-panel">
      <div ref={gridRef} className="cube-search-fields">
        {visibleCells.map((c) => {
          const meta = toFieldMeta(c.fm.field);
          const control = c.range ? resolveSearchRangeControl(meta) : resolveSearchControl(meta);
          const locked = isCellLocked(c);
          return (
            <div
              key={meta.name}
              className={c.wide ? 'cube-search-item cube-search-item--wide' : 'cube-search-item'}
            >
              <span className="cube-search-label">
                {meta.displayName || meta.name}
                {meta.description ? (
                  <Tooltip title={meta.description}>
                    <QuestionCircleOutlined className="cube-search-help" aria-label={meta.description} />
                  </Tooltip>
                ) : null}
              </span>
              <div className="cube-search-control">
                {locked ? (
                  control === 'areaCascader' ? (
                    <AreaCascader
                      disabled
                      maxLevel={resolveAreaMaxLevel(meta)}
                      value={toAreaId(formData[meta.name])}
                      onChange={() => undefined}
                    />
                  ) : (
                    <Input
                      disabled
                      aria-label={meta.displayName || meta.name}
                      value={
                        Array.isArray(formData[meta.name])
                          ? (formData[meta.name] as unknown[])
                              .filter((item) => item !== null && item !== undefined)
                              .join(' ~ ')
                          : String(formData[meta.name] ?? '')
                      }
                    />
                  )
                ) : (
                  <SearchControl
                    field={c.fm}
                    control={control}
                    value={formData[meta.name]}
                    onChange={(v) => setValue(meta.name, v)}
                  />
                )}
              </div>
            </div>
          );
        })}
        {/* 操作按钮与关键字同行：关键字紧邻搜索按钮、无标签，作为最后一个查询项 */}
        <div ref={actionsRef} className="cube-search-actions">
          {keywordField && (
            <FocusClearInput
              showClear={inputClear}
              className="cube-search-keyword"
              placeholder={keywordPlaceholder}
              value={(formData[keywordName] as string) ?? ''}
              onChange={(e) => setValue(keywordName, e.target.value || undefined)}
              onClear={() => {
                const next = { ...formData, [keywordName]: undefined };
                setFormData(next);
                handleSearch(next);
              }}
              onPressEnter={() => handleSearch()}
            />
          )}
          <Button type="primary" onClick={() => handleSearch()}>
            {t('搜索')}
          </Button>
          <Button onClick={handleReset}>{t('重置')}</Button>
          {canCollapse && (
            <Button type="link" size="small" onClick={() => setExpanded((v) => !v)}>
              {expanded ? (
                <>
                  {t('收起')} <UpOutlined />
                </>
              ) : (
                <>
                  {t('展开')} <DownOutlined />
                </>
              )}
            </Button>
          )}
          {/* 页面扩展插槽（META-6）：业务自定义搜索区域追加在按钮右侧 */}
          {extra}
        </div>
      </div>
    </div>
  );
}

/** URL/表单中的地区编号统一转成 AreaCascader 需要的数字；无效值返回 undefined */
function toAreaId(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const id = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(id) && id > 0 ? id : undefined;
}
