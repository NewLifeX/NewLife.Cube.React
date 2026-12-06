import { describe, expect, it } from 'vitest';
import { compactJsonText, formatJsonText, isValidJsonText, jsonPreview, parseJsonText } from '../json';

describe('json 工具', () => {
  it('解析合法、空值与非法文本', () => {
    expect(parseJsonText('{"a":1}')).toEqual({ ok: true, value: { a: 1 } });
    expect(parseJsonText('')).toEqual({ ok: true, value: undefined });
    expect(parseJsonText('{bad').ok).toBe(false);
    expect(isValidJsonText('{"a":1}')).toBe(true);
  });

  it('格式化与压缩', () => {
    expect(formatJsonText('{"a":1}')).toBe('{\n  "a": 1\n}');
    expect(compactJsonText('{\n  "a": 1\n}')).toBe('{"a":1}');
  });

  it('非法文本原样保留', () => {
    const text = '{"a":}';
    expect(formatJsonText(text)).toBe(text);
    expect(compactJsonText(text)).toBe(text);
  });

  it('列表摘要压缩并截断', () => {
    expect(jsonPreview('{\n  "a": 1\n}', 5)).toBe('{"a":…');
  });
});
