/**
 * 审计日志详情弹窗（只读）。
 *
 * 比通用详情弹窗更贴合日志：先看结论/动作，再读详细信息正文；右侧放调用链、上下文等辅助信息。
 * 正文以纯文本节点输出，不解析 HTML；复制、附近日志与星尘调用链都在这里完成。
 */
import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Modal, Tag, Tooltip } from 'antd';
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  CopyOutlined,
  ExportOutlined,
  FileTextOutlined,
  HistoryOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Link } from 'react-router-dom';
import { api } from '@/api';
import { t } from '@/i18n';
import { resolveUrl } from '@/utils/url';
import { toFieldMeta, type FieldMeta } from '@/types/field';
import { copyText } from '@/utils/shareLink';
import { formatDetailValue } from './detailValue';
import { buildAuditDetailModel } from './auditDetail';
import type { DetailDialogProps } from './DetailDialog';
import './auditDetail.css';

export default function AuditLogDetailDialog({
  open,
  apiPrefix,
  id,
  fields,
  row,
  onClose,
  linkFields,
}: DetailDialogProps) {
  const { message } = App.useApp();
  const [detail, setDetail] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!open || id == null) {
      setDetail(null);
      setLoading(false);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setDetail(null);
    setFailed(false);
    setLoading(true);
    api.page
      .getDetail<Record<string, unknown>>(apiPrefix, String(id))
      .then((res) => {
        if (cancelled) return;
        setDetail(res.data ?? {});
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(true);
        setDetail(row ?? {});
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // row 只作为失败兜底，不参与重新请求
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, apiPrefix, id, reloadToken]);

  const data = useMemo(() => detail ?? row ?? {}, [detail, row]);
  const metas = useMemo(() => fields.map((field) => toFieldMeta(field.field)), [fields]);
  const linkMetas = useMemo(
    () => (linkFields?.length ? linkFields : fields).map((field) => toFieldMeta(field.field)),
    [fields, linkFields],
  );
  const model = useMemo(() => buildAuditDetailModel(data, metas, linkMetas), [data, metas, linkMetas]);

  const copy = async (value: string) => {
    if (!value) return;
    const ok = await copyText(value);
    if (ok) message.success(t('已复制到剪贴板'));
    else message.error(t('复制失败，请手动选择文本'));
  };

  const timeMeta: FieldMeta = model.timeMeta ?? {
    name: 'CreateTime',
    displayName: t('时间'),
    typeName: 'DateTime',
  };
  const timeNode = formatDetailValue(timeMeta, model.timeValue);
  const traceTitle = model.traceTitle ? resolveUrl(model.traceTitle, data) : undefined;
  const nearbyHref = model.id ? `/Admin/Log?act=near&id=${encodeURIComponent(model.id)}&range=10` : '';
  const hasOutcome = model.outcome !== 'unknown';
  const outcomeLabel = model.outcome === 'success' ? t('成功') : t('失败');

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={
        <div className="cube-audit-detail-footer">
          {nearbyHref ? (
            <Link className="cube-audit-detail-nearby" to={nearbyHref} onClick={onClose}>
              <HistoryOutlined />
              {t('附近日志')}
            </Link>
          ) : (
            <span />
          )}
          <Button onClick={onClose}>{t('关闭')}</Button>
        </div>
      }
      title={
        <span className="cube-audit-detail-modal-title">
          <FileTextOutlined />
          {t('日志详情')}
        </span>
      }
      width={1040}
      centered
      destroyOnHidden
      className="cube-audit-detail-modal"
      styles={{ body: { padding: 0 } }}
    >
      <div className={`cube-audit-detail is-${model.outcome}`} aria-busy={loading}>
        <div className="cube-audit-detail-scroll">
          {failed && (
            <Alert
              className="cube-audit-detail-alert"
              type="warning"
              showIcon
              title={t('加载详情失败')}
              action={
                <Button size="small" onClick={() => setReloadToken((value) => value + 1)}>
                  {t('重试')}
                </Button>
              }
            />
          )}

          <header className={`cube-audit-detail-hero is-${model.outcome}`}>
            <div className="cube-audit-detail-hero-main">
              <div className="cube-audit-detail-kicker">
                <span>{model.category || '—'}</span>
                {model.id && (
                  <span className="cube-audit-detail-id" title={model.id}>
                    #{model.id}
                  </span>
                )}
              </div>
              <div className="cube-audit-detail-heading">
                <h2>{model.action || t('日志详情')}</h2>
                {hasOutcome && (
                  <Tag
                    className="cube-audit-detail-outcome"
                    color={model.outcome === 'success' ? 'success' : 'error'}
                    icon={model.outcome === 'success' ? <CheckCircleFilled /> : <CloseCircleFilled />}
                  >
                    {outcomeLabel}
                  </Tag>
                )}
              </div>
            </div>
            <dl className="cube-audit-detail-stamp">
              <div>
                <dt>
                  <UserOutlined />
                  {t('用户名')}
                </dt>
                <dd>{model.userName || '—'}</dd>
              </div>
              <div>
                <dt>
                  <ClockCircleOutlined />
                  {t('时间')}
                </dt>
                <dd>{timeNode}</dd>
              </div>
            </dl>
          </header>

          <div className="cube-audit-detail-layout">
            <article className="cube-audit-detail-article">
              <header className="cube-audit-detail-card-head">
                <div className="cube-audit-detail-card-title">
                  <h3>{model.remarkMeta?.displayName || t('操作详情')}</h3>
                  <span className="cube-audit-detail-count">
                    {t('{{count}} 个字符', { count: model.remark.length })}
                  </span>
                </div>
                <Button
                  size="small"
                  type="text"
                  icon={<CopyOutlined />}
                  disabled={!model.remark}
                  onClick={() => void copy(model.remark)}
                >
                  {t('复制')}
                </Button>
              </header>
              {model.remark ? (
                <div className="cube-audit-detail-body" tabIndex={0}>
                  {model.remark}
                </div>
              ) : (
                <div className="cube-audit-detail-empty">{t('暂无详细信息')}</div>
              )}
            </article>

            <aside className="cube-audit-detail-side">
              {model.traceId && (
                <section className="cube-audit-detail-panel cube-audit-detail-trace" aria-label={t('调用链')}>
                  <h3>{t('调用链')}</h3>
                  <div className="cube-audit-detail-trace-id">
                    <code title={model.traceId}>{model.traceId}</code>
                    <Tooltip title={t('复制')}>
                      <Button
                        size="small"
                        type="text"
                        icon={<CopyOutlined />}
                        aria-label={t('复制')}
                        onClick={() => void copy(model.traceId)}
                      />
                    </Tooltip>
                  </div>
                  {model.traceHref ? (
                    <a
                      className="cube-audit-detail-trace-link"
                      href={model.traceHref}
                      target={model.traceTarget}
                      rel={model.traceTarget === '_blank' ? 'noopener noreferrer' : undefined}
                      title={traceTitle}
                    >
                      <ExportOutlined />
                      {t('查看调用链')}
                    </a>
                  ) : (
                    <p className="cube-audit-detail-hint">{t('未配置星尘追踪地址')}</p>
                  )}
                </section>
              )}

              {model.facts.length > 0 && (
                <section className="cube-audit-detail-panel cube-audit-detail-other" aria-label={t('其他信息')}>
                  <h3>{t('其他信息')}</h3>
                  <dl className="cube-audit-detail-facts">
                    {model.facts.map((fact) => (
                      <div key={fact.name} data-field={fact.name}>
                        <dt>{fact.label}</dt>
                        <dd>{formatDetailValue(fact.meta, fact.value)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
            </aside>
          </div>
        </div>
      </div>
    </Modal>
  );
}
