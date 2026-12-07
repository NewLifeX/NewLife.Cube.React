/**
 * 页面开发与定制抽屉（K-07 / SPA-67）
 *
 * 仅在后端 `/meta` 声明 `canDevelop`（开发模式 + 系统管理员）时由列表栏入口打开。
 * - 展示当前页面已注册的扩展点（`rendering/pageExtensions.ts`）；
 * - 勾选需要的扩展点后生成可直接落盘的 `*.extension.tsx` 骨架，支持复制与下载；
 * - 说明接入方式（builtin.ts 导入 → type-check/test:unit），把「生成结果」交回开发者。
 */
import { useMemo, useState } from 'react';
import { Alert, App, Button, Checkbox, Drawer, Space, Tag, Typography } from 'antd';
import { CopyOutlined, DownloadOutlined } from '@ant-design/icons';
import {
  EXTENSION_KINDS,
  extensionFileName,
  generateExtensionSkeleton,
  registeredKinds,
  type ExtensionKind,
} from '@/rendering/customize';
import { copyText } from '@/utils/shareLink';
import { t } from '@/i18n';

export interface CustomizeDrawerProps {
  open: boolean;
  /** 实体 API 前缀，如 `/Admin/User` */
  type: string;
  onClose: () => void;
}

export default function CustomizeDrawer({ open, type, onClose }: CustomizeDrawerProps) {
  const { message } = App.useApp();
  const [kinds, setKinds] = useState<ExtensionKind[]>(['extraColumns']);

  const active = useMemo(() => (open ? registeredKinds(type) : []), [open, type]);
  const skeleton = useMemo(() => generateExtensionSkeleton(type, kinds), [type, kinds]);
  const fileName = extensionFileName(type);

  const handleCopy = async () => {
    const ok = await copyText(skeleton);
    if (ok) message.success(t('已复制到剪贴板'));
    else message.error(t('复制失败，请手动选择文本'));
  };

  const handleDownload = () => {
    const blob = new Blob([skeleton], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Drawer open={open} onClose={onClose} width={720} title={t('页面定制')} destroyOnHidden>
      <Space direction="vertical" size={16} style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          title={t('扩展点按页面注册，未注册时列表页完全走默认渲染')}
          description={t('在开发模式下，本面板生成的是扩展骨架源码；修改后加入 src/rendering/builtin.ts 即生效。')}
        />

        <div>
          <Typography.Text strong>{t('当前已注册')}</Typography.Text>
          <div style={{ marginTop: 8 }}>
            {active.length ? (
              active.map((kind) => (
                <Tag key={kind} color="blue" style={{ marginInlineEnd: 6 }}>
                  {EXTENSION_KINDS.find((k) => k.kind === kind)?.label || kind}
                </Tag>
              ))
            ) : (
              <Typography.Text type="secondary">{t('暂无')}</Typography.Text>
            )}
          </div>
        </div>

        <div>
          <Typography.Text strong>{t('选择要生成的扩展点')}</Typography.Text>
          <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
            {EXTENSION_KINDS.map((item) => (
              <Checkbox
                key={item.kind}
                checked={kinds.includes(item.kind)}
                onChange={(e) =>
                  setKinds((prev) => (e.target.checked ? [...prev, item.kind] : prev.filter((k) => k !== item.kind)))
                }
              >
                <span style={{ fontWeight: 600 }}>{t(item.label)}</span>
                <span style={{ marginLeft: 8, color: 'var(--cube-text-muted)', fontSize: 12 }}>{t(item.description)}</span>
              </Checkbox>
            ))}
          </div>
        </div>

        <div>
          <Space style={{ marginBottom: 8 }}>
            <Typography.Text strong>{fileName}</Typography.Text>
            <Button size="small" icon={<CopyOutlined />} onClick={() => void handleCopy()}>
              {t('复制')}
            </Button>
            <Button size="small" icon={<DownloadOutlined />} onClick={handleDownload}>
              {t('下载')}
            </Button>
          </Space>
          <pre
            style={{
              margin: 0,
              padding: 12,
              maxHeight: 360,
              overflow: 'auto',
              borderRadius: 8,
              background: 'var(--cube-surface-muted)',
              border: '1px solid var(--cube-border-soft)',
              fontSize: 12,
            }}
          >
            {skeleton}
          </pre>
        </div>
      </Space>
    </Drawer>
  );
}
