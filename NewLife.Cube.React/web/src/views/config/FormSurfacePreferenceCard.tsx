/**
 * 「表单打开方式」双预览选择卡。
 *
 * 受控组件：只展示 draft 与当前已生效值，并把用户选择交给设置页草稿；
 * 点击选项不会立即改变全站打开方式，后端保存成功后才由设置页 setAndPersist。
 */
import { useId, useRef, type KeyboardEvent } from 'react';
import { CheckOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { t } from '@/i18n';
import type { FormSurface } from '@/stores/formSurface';
import './config.css';

const SURFACE_OPTIONS: ReadonlyArray<{
  value: FormSurface;
  title: string;
  description: string;
}> = [
  {
    value: 'drawer',
    title: '右侧抽屉',
    description: '保留列表上下文，适合需要对照数据、连续处理多条记录的管理场景。',
  },
  {
    value: 'modal',
    title: '居中弹窗',
    description: '聚焦当前表单，适合字段较少、一次只需完成一件事的场景。',
  },
];

function surfaceLabel(surface: FormSurface): string {
  return surface === 'modal' ? t('居中弹窗') : t('右侧抽屉');
}

export interface FormSurfacePreferenceCardProps {
  /** 当前已生效（上次成功保存）的方式 */
  effective: FormSurface;
  /** 设置页草稿中的方式 */
  draft: FormSurface;
  /** 选择草稿值；保存由设置页统一执行 */
  onChange: (next: FormSurface) => void;
  /** 加载中、保存中或不可保存时禁用选择 */
  disabled?: boolean;
}

export default function FormSurfacePreferenceCard({
  effective,
  draft,
  onChange,
  disabled = false,
}: FormSurfacePreferenceCardProps) {
  const headingId = useId();
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const changed = draft !== effective;
  const effectiveText = t('当前生效：{{name}}', { name: surfaceLabel(effective) });

  const choose = (next: FormSurface) => {
    if (disabled || next === draft) return;
    onChange(next);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (disabled) return;
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      nextIndex = (index + 1) % SURFACE_OPTIONS.length;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      nextIndex = (index - 1 + SURFACE_OPTIONS.length) % SURFACE_OPTIONS.length;
    }
    if (nextIndex === null) return;
    event.preventDefault();
    choose(SURFACE_OPTIONS[nextIndex].value);
    optionRefs.current[nextIndex]?.focus();
  };

  return (
    <section
      className="cube-surface-preference"
      aria-labelledby={headingId}
      data-testid="form-surface-preference"
    >
      <header className="cube-surface-head">
        <div className="cube-surface-head-copy">
          <h3 id={headingId}>{t('表单打开方式')}</h3>
          <p>{t('新增、编辑等操作统一使用同一种呈现方式，避免同一个站点里两种方式混用。')}</p>
        </div>
        <div className="cube-surface-state-wrap">
          <span
            className={`cube-surface-state${changed ? ' is-dirty' : ''}`}
            role="status"
            data-testid="form-surface-status"
          >
            {changed ? t('草稿已修改，保存后生效') : effectiveText}
          </span>
          {changed && <span className="cube-surface-effective">{effectiveText}</span>}
        </div>
      </header>

      <div className="cube-surface-options" role="radiogroup" aria-label={t('表单打开方式')}>
        {SURFACE_OPTIONS.map((option, index) => {
          const checked = draft === option.value;
          return (
            <button
              key={option.value}
              ref={(el) => {
                optionRefs.current[index] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              disabled={disabled}
              className={`cube-surface-option${checked ? ' is-active' : ''}`}
              data-surface-option={option.value}
              onClick={() => choose(option.value)}
              onKeyDown={(event) => handleKeyDown(event, index)}
            >
              <span
                className={`cube-surface-preview ${
                  option.value === 'drawer' ? 'cube-surface-drawer-preview' : 'cube-surface-modal-preview'
                }`}
                aria-hidden="true"
              >
                <span className="cube-surface-page">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                {option.value === 'modal' && <span className="cube-surface-dim" />}
                <span className="cube-surface-panel">
                  <b />
                  <i />
                  <i />
                  <i />
                  {option.value === 'drawer' && <em />}
                </span>
              </span>
              <span className="cube-surface-copy">
                <strong className="cube-surface-name">
                  {t(option.title)}
                  {option.value === 'drawer' && (
                    <small className="cube-surface-recommended">{t('推荐')}</small>
                  )}
                </strong>
                <span className="cube-surface-desc">{t(option.description)}</span>
              </span>
              <span className="cube-surface-radio" aria-hidden="true">
                {checked && <CheckOutlined />}
              </span>
            </button>
          );
        })}
      </div>

      <div className="cube-surface-scope-note" role="note">
        <InfoCircleOutlined className="cube-surface-scope-icon" aria-hidden="true" />
        <div>
          <p>
            {t(
              '轻量确认、删除二次确认仍使用确认框，不受此设置影响；手机端两种方式都会适配为单栏全屏。',
            )}
          </p>
          <p>
            <strong>{t('当前版本仅保存到本浏览器，尚未接入服务端全员同步。')}</strong>
          </p>
        </div>
      </div>
    </section>
  );
}
