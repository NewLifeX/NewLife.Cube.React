/**
 * 上传组件（图片 / 文件）
 *
 * 调用附件上传 API（POST /{type}/attachments），返回 URL 写入表单值。
 * 图片模式带预览，文件模式带下载链接。
 */
import { useState } from 'react';
import { App, Button, Image, Input, Space, Upload } from 'antd';
import { DeleteOutlined, UploadOutlined } from '@ant-design/icons';
import { api } from '@/api';
import { t } from '@/i18n';
import { DEFAULT_UPLOAD_MAX_MB, validateUpload } from '@/utils/uploadRules';

export interface UploaderProps {
  value?: string;
  onChange?: (value: string | undefined) => void;
  /** 实体路径前缀（如 '/Admin/User'），附件上传需要 */
  type?: string;
  /** 主记录主键（0=新增） */
  recordId?: number | string;
  /** 图片模式 */
  image?: boolean;
  /** 可选文件类型（由字段 ItemType 推导，如 `image-png` → image/png）；未传时图片模式默认 image/* */
  accept?: string;
  placeholder?: string;
  disabled?: boolean;
}

export default function Uploader({ value, onChange, type, recordId, image, accept, placeholder, disabled }: UploaderProps) {
  const { message } = App.useApp();
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File) => {
    if (!type) {
      message.warning(t('缺少上传路径配置'));
      return false;
    }
    // J-04：先做大小/类型提示，避免无效上传
    const check = validateUpload(file, { accept: accept || (image ? 'image/*' : undefined) });
    if (!check.ok) {
      if (check.error === 'size') message.error(t('文件大小不能超过 {{size}} MB', { size: DEFAULT_UPLOAD_MAX_MB }));
      else message.error(t('不支持的文件类型'));
      return false;
    }
    setUploading(true);
    try {
      const res = await api.page.uploadFile(type, file, { id: Number(recordId ?? 0) });
      const data = (res?.data ?? {}) as Record<string, unknown>;
      // 后端可能以 HTTP 200 + error/code 字段返回业务错误（如 User 头像仅限当前登录用户）
      if (data.error || (typeof data.code === 'number' && data.code !== 0)) {
        message.error(String(data.error ?? data.message ?? t('上传失败')));
        return false;
      }
      // 兼容字段名差异：旧版返回 url，新版返回 filePath
      const url = String(data.url ?? data.filePath ?? '');
      if (!url) {
        message.error(t('上传失败：未返回文件地址'));
        return false;
      }
      onChange?.(url);
      message.success(t('上传成功'));
      return false;
    } catch {
      message.error(t('上传失败'));
      return false;
    } finally {
      setUploading(false);
    }
  };

  if (image) {
    return (
      <Space orientation="vertical" size={8}>
        {value ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Image src={value} width={80} height={80} style={{ objectFit: 'cover', borderRadius: 4 }} />
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              disabled={disabled}
              onClick={() => onChange?.(undefined)}
            />
          </div>
        ) : (
          <Upload
            accept={accept || 'image/*'}
            showUploadList={false}
            beforeUpload={handleUpload}
            disabled={disabled || uploading}
          >
            <Button icon={<UploadOutlined />} loading={uploading}>
              {t('上传图片')}
            </Button>
          </Upload>
        )}
      </Space>
    );
  }

  // 文件模式：URL 展示 + 上传按钮
  return (
    <Space orientation="vertical" size={8} style={{ width: '100%' }}>
      <Upload accept={accept} showUploadList={false} beforeUpload={handleUpload} disabled={disabled || uploading}>
        <Button icon={<UploadOutlined />} loading={uploading}>
          {t('上传文件')}
        </Button>
      </Upload>
      {value && (
        <Space>
          <a href={value} target="_blank" rel="noreferrer">
            {t('查看文件')}
          </a>
          <Button size="small" danger icon={<DeleteOutlined />} disabled={disabled} onClick={() => onChange?.(undefined)} />
        </Space>
      )}
      {placeholder && <Input value={value ?? ''} readOnly placeholder={placeholder} size="small" />}
    </Space>
  );
}
