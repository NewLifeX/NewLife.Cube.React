/**
 * 加载状态页（对齐 Vue PageLoading）
 *
 * 使用骨架屏占位与品牌化说明，避免首屏空白/跳动；角色和 aria 状态帮助辅助技术识别正在加载。
 * 该静态路由只负责展示态，不自行轮询或改写 redirect（React 路由为静态表，无动态路由初始化阶段）。
 */
import { Card, Skeleton, Spin } from 'antd';
import { t } from '@/i18n';

const LOADING_TITLE = '正在整理数据';
const LOADING_DESC =
  '首次打开使用骨架屏，避免页面跳动；翻页、筛选等局部更新只显示轻量加载，不会让整页闪一下。';
const LOADING_TIP = '正在加载，请稍候';

export default function LoadingPage() {
  return (
    <div
      className="cube-status-page cube-loading-page"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="page-loading"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        minHeight: '100vh',
        width: '100%',
        padding: '32px 20px',
        overflowX: 'hidden',
      }}
    >
      <Card
        className="cube-loading-card"
        style={{ width: 'min(100%, 620px)', maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden' }}
        styles={{ body: { padding: 'clamp(20px, 5vw, 32px)' } }}
      >
        <div aria-hidden="true" style={{ marginBottom: 18 }}>
          <Skeleton active title={{ width: '33%' }} paragraph={{ rows: 4, width: ['82%', '54%', '100%', '100%'] }} />
        </div>
        <div>
          <div style={{ color: 'var(--cube-primary, #1677ff)', fontSize: 12, fontWeight: 600, letterSpacing: '0.08em' }}>
            {t('加载中')}
          </div>
          <h1 style={{ margin: '4px 0 8px', fontSize: 'clamp(20px, 5vw, 23px)', lineHeight: 1.35 }}>
            {LOADING_TITLE}
          </h1>
          <p style={{ margin: '0 0 18px', color: 'var(--cube-text-muted, #666)', fontSize: 13.5, lineHeight: 1.75 }}>
            {LOADING_DESC}
          </p>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: 'var(--cube-text-muted, #666)', fontSize: 12.5 }}>
            <Spin size="small" />
            <span>{LOADING_TIP}</span>
          </div>
        </div>
      </Card>
    </div>
  );
}
