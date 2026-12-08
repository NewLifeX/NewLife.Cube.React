/**
 * 列宽最小最大自适应 + 审计结论列（SPA-21s / SPA-66r）
 *
 * 覆盖：区间解析（等值退化为固定宽）、未声明列保持原样、结论字段识别与文案。
 */
import { describe, expect, it } from 'vitest';
import { isOutcomeField, resolveColumnWidthRange, resolveOutcomeText } from '../TableContent';
import type { FieldMeta } from '@/types/field';

/** 构造字段元数据 */
function meta(partial: Partial<FieldMeta>): FieldMeta {
  return { name: 'Field', typeName: 'String', ...partial };
}

describe('列宽区间（SPA-21s）', () => {
  it('声明 min/max 时返回区间并启用 auto 列宽', () => {
    expect(resolveColumnWidthRange(meta({ minWidth: 120, columnMaxWidth: 260 }))).toEqual({
      min: 120,
      max: 260,
      auto: true,
    });
  });

  it('区间相等等价固定宽度（不切 auto）', () => {
    expect(resolveColumnWidthRange(meta({ minWidth: 100, columnMaxWidth: 100 }))).toEqual({
      min: 100,
      max: 100,
      auto: false,
    });
  });

  it('只声明一侧时另一侧跟随，未声明的列返回 undefined（保持原定宽）', () => {
    expect(resolveColumnWidthRange(meta({ columnMaxWidth: 180 }))).toEqual({ min: 180, max: 180, auto: false });
    expect(resolveColumnWidthRange(meta({ minWidth: 90 }))).toEqual({ min: 90, max: 90, auto: false });
    expect(resolveColumnWidthRange(meta({}))).toBeUndefined();
  });

  it('min > max 时按数值区间纠正顺序', () => {
    expect(resolveColumnWidthRange(meta({ minWidth: 300, columnMaxWidth: 200 }))).toEqual({
      min: 200,
      max: 300,
      auto: true,
    });
  });
});

describe('审计结论列（SPA-66r）', () => {
  it('只把布尔结论字段当结论列', () => {
    expect(isOutcomeField(meta({ name: 'Success', typeName: 'Boolean' }))).toBe(true);
    expect(isOutcomeField(meta({ name: 'IsOk', typeName: 'Boolean' }))).toBe(true);
    // 非布尔、或布尔但非结论语义（如 Deleted）不算
    expect(isOutcomeField(meta({ name: 'Success', typeName: 'Int32' }))).toBe(false);
    expect(isOutcomeField(meta({ name: 'Deleted', typeName: 'Boolean' }))).toBe(false);
  });

  it('结论文案：成功/失败，兼容 true/"true"/1/"1" 写法', () => {
    expect(resolveOutcomeText(true)).toBe('成功');
    expect(resolveOutcomeText('true')).toBe('成功');
    expect(resolveOutcomeText(1)).toBe('成功');
    expect(resolveOutcomeText('1')).toBe('成功');
    expect(resolveOutcomeText(false)).toBe('失败');
    expect(resolveOutcomeText('0')).toBe('失败');
  });
});
