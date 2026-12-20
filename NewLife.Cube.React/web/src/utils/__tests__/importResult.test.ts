import { describe, expect, it } from 'vitest';
import {
  importErrorsToCsv,
  normalizeImportReport,
  parseImportedRows,
} from '../importResult';

describe('导入结果归一', () => {
  it('解析后端逐行明细', () => {
    const report = normalizeImportReport({
      code: 0,
      message: 'Imported [x.xlsx], 12 rows.',
      data: {
        total: 12,
        success: 10,
        invalid: 1,
        failed: 1,
        errors: [{ row: 7, message: 'bad format', sheet: 'User' }],
      },
    });

    expect(report).toMatchObject({ total: 12, success: 10, invalid: 1, failed: 1, failedAll: false });
    expect(report.errors).toEqual([{ row: 7, message: 'bad format', sheet: 'User' }]);
  });

  it('兼容被拆包的报告与旧版仅消息', () => {
    const unwrapped = normalizeImportReport({ total: 3, success: 2, failed: 1, errors: [] });
    expect(unwrapped.success).toBe(2);
    expect(unwrapped.invalid).toBe(0);
    expect(unwrapped.total).toBe(3);

    const legacy = normalizeImportReport({ code: 0, message: 'Imported [a.zip], 8 rows.', data: null });
    expect(legacy.success).toBe(8);
    expect(legacy.failed).toBe(0);
    expect(legacy.errors).toEqual([]);
  });

  it('批次级失败行（row=0）保留明细并标记整体失败', () => {
    const report = normalizeImportReport({
      code: -2,
      message: 'Import failed.',
      data: { total: 5, success: 0, failed: 1, errors: [{ row: 0, message: 'db offline' }] },
    });
    expect(report.failedAll).toBe(true);
    expect(report.errors[0].row).toBe(0);
  });

  it('解析行数消息', () => {
    expect(parseImportedRows('Imported [x], 12 rows.')).toBe(12);
    expect(parseImportedRows('no digits')).toBe(0);
  });

  it('成功码但零行导入标记为 zeroRows（含中英文旧文案）', () => {
    expect(normalizeImportReport({ code: 0, message: '共0行', data: { total: 0, success: 0 } }).zeroRows).toBe(true);
    expect(normalizeImportReport({ code: 0, message: '成功[0]行', data: null }).zeroRows).toBe(true);
    expect(normalizeImportReport({ code: 0, message: 'Imported [x.csv], 0 rows.', data: null }).zeroRows).toBe(true);
    expect(normalizeImportReport({ code: 0, data: 0 }).zeroRows).toBe(true);
    expect(normalizeImportReport({ code: 0, message: 'Imported 5 rows', data: { success: 5 } }).zeroRows).toBe(false);
    expect(
      normalizeImportReport({ code: -2, message: '共0行', data: { total: 0, success: 0, failed: 1 } }).zeroRows,
    ).toBe(false);
  });
});

describe('失败行 CSV', () => {
  it('输出列头并转义逗号、引号与换行', () => {
    const csv = importErrorsToCsv([
      { row: 7, message: 'Input "x", expected number', sheet: 'User' },
      { row: 0, message: 'batch\nfailed' },
    ]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('行号,来源,原因');
    expect(lines[1]).toBe('7,User,"Input ""x"", expected number"');
    expect(lines[2]).toBe(',,"batch\nfailed"');
  });
});
