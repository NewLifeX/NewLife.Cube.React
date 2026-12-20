/**
 * 状态页纯逻辑：错误编号读取、剪贴板降级与历史回退判定。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  copyTextToClipboard,
  readHistoryBack,
  readTraceCode,
} from '@/pages/statePageLogic';

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
const originalExecCommand = Object.getOwnPropertyDescriptor(document, 'execCommand');

afterEach(() => {
  if (originalClipboard) Object.defineProperty(navigator, 'clipboard', originalClipboard);
  else delete (navigator as unknown as Record<string, unknown>).clipboard;
  if (originalExecCommand) Object.defineProperty(document, 'execCommand', originalExecCommand);
  else delete (document as unknown as Record<string, unknown>).execCommand;
});

describe('readTraceCode', () => {
  it('支持 traceId / traceID / errorCode / errorId、数字与数组首项', () => {
    expect(readTraceCode({ traceId: 'TRACE-1' })).toBe('TRACE-1');
    expect(readTraceCode({ traceID: 'TRACE-2' })).toBe('TRACE-2');
    expect(readTraceCode({ traceid: 'TRACE-3' })).toBe('TRACE-3');
    expect(readTraceCode({ errorCode: 'E-4' })).toBe('E-4');
    expect(readTraceCode({ errorId: ['E-5', 'E-6'] })).toBe('E-5');
    expect(readTraceCode({ traceId: 123 })).toBe('123');
  });

  it('空白、缺失、非法类型返回空串，超长编号截断到 80 字符', () => {
    expect(readTraceCode({ traceId: '  ' })).toBe('');
    expect(readTraceCode({ traceId: { nested: true } })).toBe('');
    expect(readTraceCode({})).toBe('');
    expect(readTraceCode(null)).toBe('');
    expect(readTraceCode({ traceId: 'x'.repeat(200) })).toHaveLength(80);
  });
});

describe('readHistoryBack', () => {
  it('仅非空字符串 back 视为可回退', () => {
    expect(readHistoryBack({ back: '/previous' })).toBe('/previous');
    expect(readHistoryBack({ back: null })).toBeNull();
    expect(readHistoryBack({ back: '' })).toBeNull();
    expect(readHistoryBack({})).toBeNull();
    expect(readHistoryBack(null)).toBeNull();
    expect(readHistoryBack('back')).toBeNull();
  });
});

describe('copyTextToClipboard', () => {
  it('优先 Clipboard API，空文本直接失败', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });

    await expect(copyTextToClipboard('  TRACE-9  ')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('TRACE-9');
    await expect(copyTextToClipboard('')).resolves.toBe(false);
    await expect(copyTextToClipboard('   ')).resolves.toBe(false);
  });

  it('Clipboard 被拒时退回 textarea+execCommand，并清理临时节点', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    const execCommand = vi.fn().mockReturnValue(true);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    Object.defineProperty(document, 'execCommand', { configurable: true, value: execCommand });

    await expect(copyTextToClipboard('TRACE-FALLBACK')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
    expect(document.querySelectorAll('textarea')).toHaveLength(0);
  });

  it('Clipboard 与 execCommand 都失败时返回 false', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    Object.defineProperty(document, 'execCommand', {
      configurable: true,
      value: vi.fn().mockReturnValue(false),
    });
    await expect(copyTextToClipboard('TRACE-FAIL')).resolves.toBe(false);
  });
});
