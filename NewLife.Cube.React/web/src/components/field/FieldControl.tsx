/**
 * 字段控件渲染器（表单/编辑控件）
 *
 * 依据 utils/fieldControl.resolveControl 解析的控件类型，渲染对应 AntD 控件。
 * 本组件是表单页 / 表单弹窗共用的唯一控件渲染入口。
 */
import dayjs from 'dayjs';
import { ColorPicker, DatePicker, Input, InputNumber, Switch, TimePicker } from 'antd';
import LovSelect from './LovSelect';
import LovSelectTable from './LovSelectTable';
import Uploader from './Uploader';
import JsonEditor from './JsonEditor';
import IconSelector from './IconSelector';
import RichEditor from './RichEditor';
import FocusClearInput from './FocusClearInput';
import AreaCascader from './AreaCascader';
import TimeSpanInput from './TimeSpanInput';
import CronEditor from './CronEditor';
import UserSearchSelect from '@/views/list/components/UserSearchSelect';
import MapSelect from '@/views/list/components/MapSelect';
import { resolveControl, isFullWidthControl, resolveNumberPrecision, resolveAreaMaxLevel, resolveUploadAccept, isNumericMapKey } from '@/utils/fieldControl';
import { getFieldRenderer } from '@/rendering/fieldRenderers';
import type { FieldMeta } from '@/types/field';
import { useReactSetting } from '@/stores/reactSetting';

export interface FieldControlProps {
  /** 字段元数据 */
  field: FieldMeta;
  /** 当前值 */
  value?: unknown;
  /** 值变更回调 */
  onChange?: (value: unknown) => void;
  /** 实体路径前缀（上传需要，如 '/Admin/User'） */
  apiPrefix?: string;
  /** 主记录主键（上传需要，0=新增） */
  recordId?: number | string;
  /** 是否禁用 */
  disabled?: boolean;
  /** 级联父字段当前值（子字典按 parent 过滤） */
  parent?: unknown;
}

/** 布尔值归一（后端可能返回 'true'/'false' 字符串） */
function toBool(v: unknown): boolean {
  return v === true || v === 'true' || v === 1 || v === '1';
}

export default function FieldControl({ field, value, onChange, apiPrefix, recordId, disabled, parent }: FieldControlProps) {
  const control = resolveControl(field);
  // 占位提示用显示名；字段 Description 已由 FormFieldItem 同排展示，不再重复作占位
  const placeholder = field.displayName;
  const commonProps = { disabled };
  // React 皮肤设置：文本框清除图标开关（默认关闭，对齐 MVC 与主流表单输入框）
  const { inputClear } = useReactSetting();

  // 字段级渲染器优先（后端下发 view，前端注册组件）；未注册时降级内置控件
  const external = getFieldRenderer(field.view);
  if (external) {
    const Comp = external.component;
    return <Comp field={field} value={value} disabled={disabled} onChange={onChange} />;
  }

  const renderByControl = () => {
    switch (control) {
      case 'input':
      case 'email':
      case 'tel':
      case 'url': {
        const typeMap = { email: 'email', tel: 'tel', url: 'url' } as const;
        return (
          <FocusClearInput
            {...commonProps}
            showClear={inputClear}
            type={control === 'input' ? 'text' : typeMap[control as 'email' | 'tel' | 'url']}
            value={(value as string) ?? ''}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={placeholder}
            style={{ width: '100%' }}
          />
        );
      }
      case 'textarea':
        return (
          <Input.TextArea
            {...commonProps}
            value={(value as string) ?? ''}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={placeholder}
            rows={3}
            style={{ width: '100%' }}
          />
        );
      case 'inputNumber':
        return (
          <InputNumber
            {...commonProps}
            value={typeof value === 'number' ? value : value != null && value !== '' ? Number(value) : undefined}
            onChange={(v) => onChange?.(v)}
            precision={resolveNumberPrecision(field)}
            placeholder={placeholder}
            style={{ width: '100%' }}
          />
        );
      case 'switch':
        return <Switch {...commonProps} checked={toBool(value)} onChange={(v) => onChange?.(v)} />;
      case 'password':
        // 密码/敏感字段：遮蔽输入，禁止浏览器自动填充旧值
        return (
          <Input.Password
            {...commonProps}
            value={(value as string) ?? ''}
            onChange={(e) => onChange?.(e.target.value)}
            placeholder={placeholder}
            autoComplete="new-password"
            style={{ width: '100%' }}
          />
        );
      case 'date':
        return (
          <DatePicker
            {...commonProps}
            value={value ? dayjs(value as string) : null}
            onChange={(d) => onChange?.(d ? d.format('YYYY-MM-DD') : null)}
            style={{ width: '100%' }}
          />
        );
      case 'datePicker':
        return (
          <DatePicker
            {...commonProps}
            showTime
            value={value ? dayjs(value as string) : null}
            onChange={(d) => onChange?.(d ? d.toISOString() : null)}
            style={{ width: '100%' }}
          />
        );
      case 'timePicker':
        return (
          <TimePicker
            {...commonProps}
            value={value ? dayjs(value as string) : null}
            onChange={(d) => onChange?.(d ? d.format('HH:mm:ss') : null)}
            style={{ width: '100%' }}
          />
        );
      case 'timeSpan':
        // 时长（ItemType=TimeSpan）：时:分:秒 分栏输入，单位按描述推断，对外仍是原始存储值
        return (
          <TimeSpanInput
            {...commonProps}
            value={value}
            description={field.description}
            onChange={(v) => onChange?.(v)}
          />
        );
      case 'cron':
        // Cron 表达式（ItemType=cron）：六段输入 + 模板 + 人话预览，星期缩写输入即归一（SPA-34r）
        return (
          <CronEditor
            {...commonProps}
            value={value as string}
            onChange={(v) => onChange?.(v)}
            placeholder={placeholder}
          />
        );
      case 'mapSelect':
        // 映射字段（RoleName→RoleId）：显示关联表名称，提交关联键
        return (
          <LovSelect
            {...commonProps}
            value={value as string}
            onChange={(v) => onChange?.(v)}
            dataSource={field.dataSource}
            parent={parent}
            placeholder={placeholder}
          />
        );
      case 'mapInput':
        // 映射字段无数据源（关联表过大）时退回键值输入（对齐 MVC _Form_Map 的数字回退）
        return (
          <InputNumber
            {...commonProps}
            value={typeof value === 'number' ? value : value != null && value !== '' ? Number(value) : undefined}
            onChange={(v) => onChange?.(v)}
            precision={isNumericMapKey(field) ? 0 : undefined}
            placeholder={placeholder}
            style={{ width: '100%' }}
          />
        );
      case 'lov':
        // 表格弹窗模式（itemType=lovtable）：LIST 型值集数据量大时用表格浏览选择
        if ((field.itemType ?? '').toLowerCase() === 'lovtable') {
          return (
            <LovSelectTable
              {...commonProps}
              value={value as string}
              onChange={(v) => onChange?.(v as string)}
              lovCode={field.lovCode}
              placeholder={placeholder}
            />
          );
        }
        return (
          <LovSelect
            {...commonProps}
            value={value as string}
            onChange={(v) => onChange?.(v)}
            lovCode={field.lovCode}
            dataSource={field.dataSource}
            parent={parent}
            placeholder={placeholder}
          />
        );
      case 'lovMulti':
        // 表格弹窗模式（itemType=lovtablemulti）
        if ((field.itemType ?? '').toLowerCase() === 'lovtablemulti') {
          return (
            <LovSelectTable
              {...commonProps}
              value={value as string[]}
              onChange={(v) => onChange?.(v as string[])}
              lovCode={field.lovCode}
              multiple
              placeholder={placeholder}
            />
          );
        }
        return (
          <LovSelect
            {...commonProps}
            value={value as string[]}
            onChange={(v) => onChange?.(v)}
            lovCode={field.lovCode}
            dataSource={field.dataSource}
            parent={parent}
            multiple
            placeholder={placeholder}
          />
        );
      case 'userSelect':
        // 用户/大基数关联（ItemType=user）：远程模糊查询并选择，提交用户编号
        return (
          <UserSearchSelect
            {...commonProps}
            value={value as number | string | null | undefined}
            onChange={onChange}
            placeholder={placeholder}
          />
        );
      case 'mapRemote':
        // 关联表映射但无数据源（mapProvider）：远程模糊查询关联表，提交关联键（SPA-20r）；
        // 理论上 resolveControl 已保证 mapProvider 存在，这里兜底为键值输入而不是白屏
        return field.mapProvider ? (
          <MapSelect
            {...commonProps}
            provider={field.mapProvider}
            value={value as number | string | null | undefined}
            onChange={onChange}
            placeholder={placeholder}
          />
        ) : (
          <InputNumber
            {...commonProps}
            value={typeof value === 'number' ? value : value != null && value !== '' ? Number(value) : undefined}
            onChange={(v) => onChange?.(v)}
            placeholder={placeholder}
            style={{ width: '100%' }}
          />
        );
      case 'areaCascader':
        // 省市区级联选择：层级由后端 ItemType 后缀（area1~4）推导，值提交最后选中的地区编号
        return (
          <AreaCascader
            {...commonProps}
            maxLevel={resolveAreaMaxLevel(field)}
            value={(value as number) ?? undefined}
            onChange={(v) => onChange?.(v)}
          />
        );
      case 'image':
        return (
          <Uploader
            {...commonProps}
            value={value as string}
            onChange={(v) => onChange?.(v)}
            type={apiPrefix}
            recordId={recordId}
            image
            accept={resolveUploadAccept(field)}
            placeholder={placeholder}
          />
        );
      case 'upload':
        return (
          <Uploader
            {...commonProps}
            value={value as string}
            onChange={(v) => onChange?.(v)}
            type={apiPrefix}
            recordId={recordId}
            accept={resolveUploadAccept(field)}
            placeholder={placeholder}
          />
        );
      case 'json':
        return <JsonEditor {...commonProps} value={value as string} onChange={(v) => onChange?.(v)} placeholder={placeholder} />;
      case 'richHtml':
        return <RichEditor {...commonProps} value={value as string} onChange={(v) => onChange?.(v)} placeholder={placeholder} />;
      case 'richMarkdown':
        return <RichEditor {...commonProps} markdown value={value as string} onChange={(v) => onChange?.(v)} placeholder={placeholder} />;
      case 'color':
        return (
          <ColorPicker
            {...commonProps}
            value={(value as string) || undefined}
            onChange={(_, hex) => onChange?.(hex)}
            showText
          />
        );
      case 'icon':
        return <IconSelector {...commonProps} value={value as string} onChange={(v) => onChange?.(v)} placeholder={placeholder} />;
      case 'readonly':
      default:
        return <span>{String(value ?? '')}</span>;
    }
  };

  return <div style={isFullWidthControl(control) ? { width: '100%' } : undefined}>{renderByControl()}</div>;
}
