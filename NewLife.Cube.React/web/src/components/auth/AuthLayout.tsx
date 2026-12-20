/**
 * 认证页统一布局
 *
 * 为登录、注册、激活、找回密码等页面提供统一的品牌区与表单区壳层。
 */
import type { ReactNode } from 'react';
import { t } from '@/i18n';
import { Card, Space, Tag } from 'antd';
import { AppstoreOutlined } from '@ant-design/icons';
import LanguageSwitch from '@/components/LanguageSwitch';
import { useSiteStore } from '@/stores/site';
import { sanitizeHtml, sanitizeLoginBackground } from '@/utils/safeLink';

export interface AuthHighlight {
  icon?: ReactNode;
  title: ReactNode;
  description: ReactNode;
}

export interface AuthLayoutProps {
  badge?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  logo?: ReactNode;
  brandTitle: ReactNode;
  brandSubtitle?: ReactNode;
  highlights?: AuthHighlight[];
  actions?: ReactNode;
  /** 普通页脚内容（纯文本或 ReactNode），不按 HTML 执行 */
  footer?: ReactNode;
  /** 站点版权 HTML：经 DOMPurify 清洗后才渲染 */
  copyright?: string;
  /** 登录背景地址：仅接受 HTTPS 或站内绝对路径，非法值不写入样式 */
  background?: string;
  children: ReactNode;
}

export default function AuthLayout({
  badge,
  title,
  description,
  logo,
  brandTitle,
  brandSubtitle,
  highlights = [],
  actions,
  footer,
  copyright,
  background,
  children,
}: AuthLayoutProps) {
  // 站点关闭切换或锁定语言时，不在认证壳层渲染语言入口（顶部导航组件自身也遵守同一策略）
  const allowSwitch = useSiteStore((state) => state.config?.language?.allowSwitch);
  const siteLocked = useSiteStore((state) => !!state.config?.language?.locked);
  const showLanguage = allowSwitch !== false && !siteLocked;
  const safeBackground = sanitizeLoginBackground(background);
  const safeCopyright = copyright ? sanitizeHtml(copyright) : '';
  const shellStyle = safeBackground ? { backgroundImage: `url("${safeBackground}")` } : undefined;

  return (
    <div className="cube-auth-layout" style={shellStyle}>
      <div className="cube-auth-shell">
        <aside className="cube-auth-aside">
          <div className="cube-auth-aside-glow" />
          <div className="cube-auth-brand">
            <div className="cube-auth-brand-mark">{logo}</div>
            <div className="cube-auth-brand-text">
              <div className="cube-auth-brand-title">{brandTitle}</div>
              {brandSubtitle ? <div className="cube-auth-brand-subtitle">{brandSubtitle}</div> : null}
            </div>
          </div>

          <div className="cube-auth-intro">
            <Tag color="blue" variant="filled" className="cube-auth-eyebrow">
              React 19 + Ant Design 6
            </Tag>
            <h1 className="cube-auth-hero-title">{t('管理后台，也该像个产品。')}</h1>
            <p className="cube-auth-hero-desc">
              {t('统一身份入口、动态字段驱动、权限菜单与高频业务操作，在同一套现代化界面中自然协作。')}
            </p>
          </div>

          {highlights.length > 0 ? (
            <div className="cube-auth-highlights">
              {highlights.map((item, index) => (
                <div key={index} className="cube-auth-highlight">
                  <div className="cube-auth-highlight-icon">{item.icon}</div>
                  <div className="cube-auth-highlight-body">
                    <div className="cube-auth-highlight-title">{item.title}</div>
                    <div className="cube-auth-highlight-desc">{item.description}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          {actions ? <div className="cube-auth-aside-actions">{actions}</div> : null}
        </aside>

        {/* 品牌行：Logo + 站点名 + 副标题，右侧语言切换（对齐设计稿 auth-brand-row） */}
        <div className="cube-auth-topbar">
          <div className="cube-auth-brand-inline">
            <div className="cube-auth-brand-mark">{logo || <AppstoreOutlined />}</div>
            <div className="cube-auth-brand-text">
              <div className="cube-auth-brand-title">{brandTitle}</div>
              {brandSubtitle ? <div className="cube-auth-brand-subtitle">{brandSubtitle}</div> : null}
            </div>
          </div>
          {/* 登录前也允许切换语言；偏好写入 localStorage 与语言 Cookie，刷新页面后服务端文案同步 */}
          {showLanguage ? (
            <div className="cube-auth-lang">
              <LanguageSwitch />
            </div>
          ) : null}
        </div>

        <section className="cube-auth-panel">
          <Card variant="borderless" className="cube-auth-card">
            <Space orientation="vertical" size={20} style={{ width: '100%' }}>
              <div className="cube-auth-card-head">
                {badge ? <div className="cube-auth-card-badge">{badge}</div> : null}
                <div className="cube-auth-card-title">{title}</div>
                {description ? <div className="cube-auth-card-desc">{description}</div> : null}
              </div>

              <div className="cube-auth-card-body">{children}</div>

              {footer || safeCopyright ? (
                <div className="cube-auth-card-footer">
                  {footer}
                  {safeCopyright ? <span dangerouslySetInnerHTML={{ __html: safeCopyright }} /> : null}
                </div>
              ) : null}
            </Space>
          </Card>
        </section>
      </div>
    </div>
  );
}
