import { describe, expect, it } from 'vitest';
import { validateEntryName } from '../fileEntry';

describe('文件/文件夹名称校验', () => {
  it('拒绝空名与路径穿越字符', () => {
    expect(validateEntryName('')).toBe('empty');
    expect(validateEntryName('   ')).toBe('empty');
    expect(validateEntryName('a/b')).toBe('invalid');
    expect(validateEntryName('a\\b')).toBe('invalid');
    expect(validateEntryName('../etc')).toBe('invalid');
    expect(validateEntryName('正常名称')).toBe('');
  });
});
