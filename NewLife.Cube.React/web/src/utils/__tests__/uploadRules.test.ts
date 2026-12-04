/**
 * 上传校验测试（J-04）
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_UPLOAD_MAX_MB, matchAccept, validateUpload } from '@/utils/uploadRules';

describe('matchAccept', () => {
  it('空 accept 视为匹配', () => {
    expect(matchAccept(undefined, { name: 'a.bin', type: '' })).toBe(true);
    expect(matchAccept('*/*', { name: 'a.bin', type: '' })).toBe(true);
  });

  it('image/* 匹配图片 MIME', () => {
    expect(matchAccept('image/*', { name: 'a.png', type: 'image/png' })).toBe(true);
    expect(matchAccept('image/*', { name: 'a.pdf', type: 'application/pdf' })).toBe(false);
  });

  it('具体 MIME 与后缀写法', () => {
    expect(matchAccept('image/png', { name: 'a.png', type: 'image/png' })).toBe(true);
    expect(matchAccept('.pdf,.zip', { name: 'a.ZIP', type: 'application/zip' })).toBe(true);
    expect(matchAccept('.pdf', { name: 'a.doc', type: 'application/msword' })).toBe(false);
  });
});

describe('validateUpload', () => {
  it('超过大小上限返回 size 错误', () => {
    const r = validateUpload({ name: 'a.pdf', size: DEFAULT_UPLOAD_MAX_MB * 1024 * 1024 + 1 });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('size');
  });

  it('类型不匹配返回 type 错误', () => {
    const r = validateUpload({ name: 'a.exe', size: 10, type: 'application/x-msdownload' }, { accept: 'image/*' });
    expect(r.ok).toBe(false);
    expect(r.error).toBe('type');
  });

  it('正常文件通过', () => {
    const r = validateUpload({ name: 'a.png', size: 1024, type: 'image/png' }, { accept: 'image/*', maxSizeMb: 1 });
    expect(r.ok).toBe(true);
  });
});
