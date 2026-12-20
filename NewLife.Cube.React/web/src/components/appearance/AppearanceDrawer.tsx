/**
 * 外观抽屉：六套主题气质 × 浅色/深色 + 舒适/紧凑密度。
 *
 * 只写用户本机偏好，不覆盖站点设置，也不改变布局结构。
 */
import { Drawer } from 'antd';
import { CheckOutlined, CloseOutlined, MoonOutlined, SunOutlined } from '@ant-design/icons';
import { resetAppearance, useDensityStore, useThemeStore } from '@/stores/theme';
import {
  APPEARANCE_DENSITIES,
  APPEARANCE_FAMILIES,
  APPEARANCE_MODES,
  APPEARANCE_TEXT,
} from './labels';
import './appearance.css';

export interface AppearanceDrawerProps {
  open: boolean;
  onClose: () => void;
}

export default function AppearanceDrawer({ open, onClose }: AppearanceDrawerProps) {
  const family = useThemeStore((s) => s.family);
  const mode = useThemeStore((s) => s.mode);
  const setFamily = useThemeStore((s) => s.setFamily);
  const setMode = useThemeStore((s) => s.setMode);
  const density = useDensityStore((s) => s.density);
  const setDensity = useDensityStore((s) => s.setDensity);

  const familyLabel = APPEARANCE_FAMILIES.find((item) => item.id === family)?.label ?? '清岚';
  const modeLabel = APPEARANCE_MODES.find((item) => item.id === mode)?.label ?? APPEARANCE_TEXT.light;
  const densityLabel =
    APPEARANCE_DENSITIES.find((item) => item.id === density)?.label ?? APPEARANCE_TEXT.densityComfortable;
  const currentLabel = `${familyLabel} · ${modeLabel} · ${densityLabel}`;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement="right"
      size={388}
      closable={false}
      title={APPEARANCE_TEXT.trigger}
      rootClassName="cube-appearance-drawer"
      styles={{ header: { display: 'none' }, body: { padding: 0 } }}
    >
      <div className="appearance-panel" data-testid="appearance-drawer">
        <header className="ap-head">
          <div>
            <span className="ap-kicker">{APPEARANCE_TEXT.trigger}</span>
            <h2>{APPEARANCE_TEXT.title}</h2>
            <p>{APPEARANCE_TEXT.subtitle}</p>
          </div>
          <button type="button" className="ap-close" aria-label={APPEARANCE_TEXT.close} onClick={onClose}>
            <CloseOutlined />
          </button>
        </header>

        <div className="ap-body">
          <section className="ap-section" aria-labelledby="ap-theme-title">
            <div className="ap-section-head">
              <h3 id="ap-theme-title">{APPEARANCE_TEXT.theme}</h3>
              <span>{APPEARANCE_TEXT.themeHint}</span>
            </div>
            <div className="ap-theme-grid">
              {APPEARANCE_FAMILIES.map((item) => {
                const active = family === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`ap-theme-card${active ? ' active' : ''}`}
                    aria-pressed={active}
                    data-testid={`theme-${item.id}`}
                    onClick={() => setFamily(item.id)}
                  >
                    <span
                      className="ap-preview theme-preview"
                      data-preview-family={item.id}
                      aria-hidden="true"
                    >
                      <i className="ap-pv-side" />
                      <span className="ap-pv-main">
                        <i className="ap-pv-top" />
                        <i className="ap-pv-line" />
                        <i className="ap-pv-block" />
                      </span>
                      <b className="ap-check">
                        <CheckOutlined />
                      </b>
                    </span>
                    <span className="ap-theme-name">
                      {item.label}
                      {item.recommended && <em>{APPEARANCE_TEXT.recommended}</em>}
                    </span>
                    <span className="ap-theme-desc">{item.description}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="ap-section" aria-labelledby="ap-mode-title">
            <div className="ap-section-head">
              <h3 id="ap-mode-title">{APPEARANCE_TEXT.mode}</h3>
              <span>{APPEARANCE_TEXT.modeHint}</span>
            </div>
            <div className="ap-choice-grid">
              {APPEARANCE_MODES.map((item) => {
                const active = mode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`ap-choice${active ? ' active' : ''}`}
                    aria-pressed={active}
                    data-testid={`mode-${item.id}`}
                    onClick={() => setMode(item.id)}
                  >
                    <span className="ap-choice-icon">
                      {item.id === 'light' ? <SunOutlined /> : <MoonOutlined />}
                    </span>
                    <span className="ap-choice-text">
                      <strong>{item.label}</strong>
                      <small>{item.description}</small>
                    </span>
                    <span className="ap-choice-check" aria-hidden="true">
                      <CheckOutlined />
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="ap-section" aria-labelledby="ap-density-title">
            <div className="ap-section-head">
              <h3 id="ap-density-title">{APPEARANCE_TEXT.density}</h3>
              <span>{APPEARANCE_TEXT.densityHint}</span>
            </div>
            <div className="ap-choice-grid">
              {APPEARANCE_DENSITIES.map((item) => {
                const active = density === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`ap-choice ap-density-choice${active ? ' active' : ''}`}
                    aria-pressed={active}
                    data-testid={`density-${item.id}`}
                    onClick={() => setDensity(item.id)}
                  >
                    <span className="ap-choice-icon ap-rows-icon" aria-hidden="true">
                      {item.rows.map((line) => (
                        <i key={line} style={{ top: `${line}px` }} />
                      ))}
                    </span>
                    <span className="ap-choice-text">
                      <strong>{item.label}</strong>
                      <small>{item.description}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <div className="ap-note">
            <span className="ap-note-mark" aria-hidden="true">
              i
            </span>
            <p>{APPEARANCE_TEXT.note}</p>
          </div>
        </div>

        <footer className="ap-foot">
          <span data-testid="appearance-current">
            {APPEARANCE_TEXT.current} {currentLabel}
          </span>
          <button type="button" className="ap-reset" data-testid="appearance-reset" onClick={resetAppearance}>
            {APPEARANCE_TEXT.reset}
          </button>
        </footer>
      </div>
    </Drawer>
  );
}
