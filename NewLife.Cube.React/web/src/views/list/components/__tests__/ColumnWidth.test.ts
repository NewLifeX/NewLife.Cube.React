/**
 * 列宽最小最大自适应 + 审计结论列（SPA-21s / SPA-66r）
 *
 * 覆盖：区间解析（等值退化为固定宽）、未声明列保持原样、结论字段识别与文案。
 */
import { describe, expect, it } from 'vitest';
import { isOutcomeField, resolveColumnWidthRange, resolveOutcomeKind, resolveOutcomeText } from '../TableContent';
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

  it('只声明一侧时另一侧按默认上下限补齐，未声明的列返回 undefined（保持原定宽）', () => {
    expect(resolveColumnWidthRange(meta({ columnMaxWidth: 180 }))).toEqual({ min: 120, max: 180, auto: true });
    expect(resolveColumnWidthRange(meta({ minWidth: 90 }))).toEqual({ min: 90, max: 420, auto: true });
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

  it('按字段名分派语义：Passed→通过/未通过、Valid→有效/无效、Enable→是/否', () => {
    expect(resolveOutcomeKind(meta({ name: 'Passed', typeName: 'Boolean' }))).toBe('passed');
    expect(resolveOutcomeText(true, 'passed')).toBe('通过');
    expect(resolveOutcomeText(false, 'passed')).toBe('未通过');
    expect(resolveOutcomeKind(meta({ name: 'Valid', typeName: 'Boolean' }))).toBe('valid');
    expect(resolveOutcomeText(true, 'valid')).toBe('有效');
    expect(resolveOutcomeText(false, 'valid')).toBe('无效');
    expect(resolveOutcomeKind(meta({ name: 'Enable', typeName: 'Boolean' }))).toBe('enable');
    expect(resolveOutcomeText(false, 'enable')).toBe('否');
    expect(resolveOutcomeKind(meta({ name: 'Success', typeName: 'Boolean' }))).toBe('result');
  });

  it('按字段名而非 displayName 判定（后端把 Success 显示成 Result）', () => {
    // displayName=Result 但字段名仍是 Success → 仍是成功/失败结论列
    expect(resolveOutcomeKind(meta({ name: 'Success', displayName: 'Result', typeName: 'Boolean' }))).toBe('result');
    // 字段名 Result 的布尔列不在语义表里，不会被误着色
    expect(resolveOutcomeKind(meta({ name: 'Result', displayName: 'Result', typeName: 'Boolean' }))).toBeUndefined();
    expect(resolveOutcomeKind(meta({ name: 'Deleted', displayName: '已删除', typeName: 'Boolean' }))).toBeUndefined();
  });
});
