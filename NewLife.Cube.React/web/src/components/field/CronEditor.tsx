/**
 * Cron 表达式编辑器（SPA-34r，对齐 Vue 皮肤 core/components/CronEditor.vue）
 *
 * `itemType=cron` 的字段不再用纯文本框，而是三种用法叠加：
 * - 常用模板一键套用（每分钟 / 工作日 9 点 …）；
 * - 六段分栏自由输入（秒 分 时 日 月 周）；
 * - 当前表达式的人话预览。
 *
 * 星期支持 `MON` 等英文缩写，输入变化即归一为数字后回写模型，
 * 提交给后端的永远是数字写法；段数不足时给出明确提示而不是静默补齐。
 */
import { Input, Space, Tag, Typography } from 'antd';
import {
  CRON_PRESETS,
  CRON_RANGES,
  CRON_SEGMENTS,
  describeCron,
  normalizeCronWeek,
  splitCron,
  validateCronDetail,
  type CronSegment,
  type CronSegmentText,
} from '@/utils/cron';
import { t } from '@/i18n';

export interface CronEditorProps {
  /** 当前表达式（受控） */
  value?: string | null;
  /** 表达式变更回调（已归一星期缩写） */
  onChange?: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

/** 段名 → 词条 */
const SEGMENT_LABELS: Record<CronSegment, string> = {
  second: '秒',
  minute: '分',
  hour: '时',
  day: '日',
  month: '月',
  week: '周',
};

/** 段名 → 「单位」词（人话预览用） */
const SEGMENT_UNITS: Record<CronSegment, string> = {
  second: '秒',
  minute: '分钟',
  hour: '小时',
  day: '日',
  month: '月',
  week: '周',
};

/** 单段结构化描述 → 人话 */
export function cronSegmentText(text: CronSegmentText): string {
  const unit = t(SEGMENT_UNITS[text.segment]);
  switch (text.kind) {
    case 'every':
      return t('每{{unit}}', { unit });
    case 'any':
      return t('{{unit}}不限', { unit });
    case 'step':
      return t('每 {{step}} {{unit}}', { step: text.step, unit });
    case 'range':
      return t('{{unit}} {{from}} 至 {{to}}', { unit, from: text.from, to: text.to });
    case 'list':
      return t('{{unit}} {{list}}', { unit, list: text.items.join(' / ') });
    default:
      // 星期整词（MON 等）直接显示，其它段套「第 x 秒」模板
      return text.segment === 'week' ? text.value : t('{{unit}} 为 {{value}}', { unit, value: text.value });
  }
}

/** 表达式 → 人话预览 */
export function cronSummary(expression: string | null | undefined): string {
  const parts = describeCron(expression);
  return parts.map(cronSegmentText).join(t('，'));
}

export default function CronEditor({ value, onChange, disabled, placeholder }: CronEditorProps) {
  const text = normalizeCronWeek(value ?? '');
  const { parts, complete } = splitCron(text);
  const detail = validateCronDetail(text);
  // 空表达式不预览也不告警（非必填字段）
  const summary = detail.valid && text.trim() ? cronSummary(text) : '';

  /**
   * 提交新表达式：星期归一后再回写，避免后端解析器不认 MON
   *
   * @param next 新表达式
   */
  const commit = (next: string) => {
    if (disabled) return;
    onChange?.(normalizeCronWeek(next.trim()));
  };

  /** 单段输入：只替换该段，其余段保持原值 */
  const onSegment = (index: number, raw: string) => {
    const next = [...parts];
    next[index] = raw.trim() || '*';
    commit(next.join(' '));
  };

  return (
    <div className="cube-cron-editor" data-testid="cron-editor">
      <Space size={[6, 6]} wrap className="cube-cron-presets">
        {CRON_PRESETS.map((preset) => (
          <Tag
            key={preset.value}
            color={text === preset.value ? 'blue' : undefined}
            style={{ cursor: disabled ? 'not-allowed' : 'pointer', userSelect: 'none' }}
            onClick={() => commit(preset.value)}
            data-testid={`cron-preset-${preset.value}`}
          >
            {t(preset.name)}
          </Tag>
        ))}
      </Space>

      <div
        className="cube-cron-segments"
        style={{ display: 'grid', gridTemplateColumns: 'repeat(6, minmax(0, 1fr))', gap: 6, marginTop: 8 }}
      >
        {CRON_SEGMENTS.map((segment, index) => {
          // 越界段标红（提交校验在 FormFieldItem，这里只做即时视觉反馈）
          const invalid = !detail.valid && (detail.error ? detail.error.index === index : false);
          return (
            <div key={segment} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                {t(SEGMENT_LABELS[segment])}
              </Typography.Text>
              <Input
                size="small"
                aria-label={t(SEGMENT_LABELS[segment])}
                aria-invalid={invalid || undefined}
                status={invalid ? 'error' : undefined}
                disabled={disabled}
                placeholder={CRON_RANGES[segment]}
                value={parts[index]}
                onChange={(e) => onSegment(index, e.target.value)}
              />
            </div>
          );
        })}
      </div>

      <Input
        style={{ marginTop: 8 }}
        disabled={disabled}
        addonBefore={t('表达式')}
        placeholder={placeholder || t('六段 Cron：秒 分 时 日 月 周')}
        value={text}
        onChange={(e) => {
          if (disabled) return;
          onChange?.(normalizeCronWeek(e.target.value));
        }}
        data-testid="cron-raw"
      />

      {summary ? (
        <Typography.Text type="secondary" style={{ display: 'block', marginTop: 6, fontSize: 12 }} data-testid="cron-summary">
          {summary}
        </Typography.Text>
      ) : text.trim() ? (
        <Typography.Text type="warning" style={{ display: 'block', marginTop: 6, fontSize: 12 }} role="alert" data-testid="cron-warning">
          {detail.error
            ? t('第 {{index}} 段（{{label}}）的值 {{value}} 超出范围 {{range}}', {
                index: detail.error.index + 1,
                label: t(detail.error.label),
                value: detail.error.value,
                range: detail.error.range,
              })
            : t('Cron 表达式需要六段：秒 分 时 日 月 周（当前 {{count}} 段）', { count: detail.count })}
        </Typography.Text>
      ) : null}
    </div>
  );
}
