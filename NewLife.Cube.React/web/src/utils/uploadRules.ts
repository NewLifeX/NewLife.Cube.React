/**
 * 上传校验（J-04）
 *
 * 前端先做文件大小与类型提示，减少无效上传；最终限制仍以服务端为准
 * （`CubeSetting.UploadMaxSize` 与附件接口校验）。
 */

/** 默认大小上限（MB）。服务端未下发时用于即时提示 */
export const DEFAULT_UPLOAD_MAX_MB = 50;

/** 校验结果错误码 */
export type UploadError = 'size' | 'type';

export interface UploadValidation {
  /** 是否通过 */
  ok: boolean;
  /** 失败原因 */
  error?: UploadError;
  /** 允许的最大字节数 */
  maxBytes: number;
}

/** 文件名后缀（小写，含点） */
function extOf(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

/**
 * `accept` 是否匹配文件
 *
 * 支持 `image/*`、`image/png`、`.pdf` 三类写法，逗号或空格分隔。
 *
 * @param accept accept 字符串
 * @param file 文件信息
 * @returns 无 accept 时视为匹配
 */
export function matchAccept(accept: string | undefined, file: { name: string; type?: string }): boolean {
  const text = (accept ?? '').trim();
  if (!text || text === '*/*' || text === '*') return true;
  const type = (file.type ?? '').toLowerCase();
  const ext = extOf(file.name);

  for (const raw of text.split(/[,\s]+/).filter(Boolean)) {
    const pattern = raw.toLowerCase();
    if (pattern.startsWith('.')) {
      if (ext === pattern) return true;
      continue;
    }
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -1);
      if (type.startsWith(prefix)) return true;
      continue;
    }
    if (pattern.includes('/')) {
      if (type === pattern) return true;
      continue;
    }
    // 裸后缀（如 pdf）
    if (ext === `.${pattern}`) return true;
  }
  return false;
}

/**
 * 校验上传文件大小与类型
 *
 * @param file 文件（浏览器 File 或等价结构）
 * @param options.accept 允许类型（来自字段 ItemType 或上传按钮配置）
 * @param options.maxSizeMb 大小上限（MB）
 * @returns 校验结果
 */
export function validateUpload(
  file: { name: string; size: number; type?: string },
  options: { accept?: string; maxSizeMb?: number } = {},
): UploadValidation {
  const maxMb = options.maxSizeMb && options.maxSizeMb > 0 ? options.maxSizeMb : DEFAULT_UPLOAD_MAX_MB;
  const maxBytes = maxMb * 1024 * 1024;
  if (file.size > maxBytes) return { ok: false, error: 'size', maxBytes };
  if (!matchAccept(options.accept, file)) return { ok: false, error: 'type', maxBytes };
  return { ok: true, maxBytes };
}

export default validateUpload;
