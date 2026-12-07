/**
 * 列表分享工具单元测试（K-01/SPA-61）
 *
 * 覆盖：查询条件（含数组、空值）拼入分享地址、无参数时只返回路径、复制文本走 Clipboard API。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildShareUrl, copyText } from '@/utils/shareLink';

describe('buildShareUrl 分享地址', () => {
  it('携带当前查询条件，忽略空值', () => {
    expect(buildShareUrl('/Admin/Log', { q: 'error', success: 'false', empty: '', none: null }, 'https://host')).toBe(
      'https://host/Admin/Log?q=error&success=false',
    );
  });

  it('数组值展开为重复参数', () => {
    expect(buildShareUrl('/Admin/Log', { role: [1, 2] }, 'https://host')).toBe('https://host/Admin/Log?role=1&role=2');
  });

  it('无查询条件时只返回路径', () => {
    expect(buildShareUrl('/Admin/User', {}, 'https://host')).toBe('https://host/Admin/User');
  });
});

describe('copyText 复制文本', () => {
  const original = navigator.clipboard;

  afterEach(() => {
    Object.defineProperty(navigator, 'clipboard', { value: original, configurable: true });
  });

  it('优先使用 Clipboard API', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });

    await expect(copyText('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('Clipboard API 失败时回退 execCommand', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    document.execCommand = vi.fn().mockReturnValue(true);

    await expect(copyText('hello')).resolves.toBe(true);
    expect(document.execCommand).toHaveBeenCalledWith('copy');
  });
});
