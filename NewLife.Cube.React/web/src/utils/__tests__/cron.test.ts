/**
 * Cron 表达式纯函数（SPA-34r）
 *
 * 覆盖：分段与六段校验、星期英文缩写归一、人话预览结构、提交序列化归一。
 */
import { describe, expect, it } from 'vitest';
import {
  CRON_PRESETS,
  describeCron,
  describeCronSegment,
  joinCron,
  normalizeCronWeek,
  splitCron,
  validateCron,
} from '../cron';
import { serializeSubmitModel, resolveControl } from '@/utils/fieldControl';
import type { FieldMeta } from '@/types/field';

/** Cron 字段元数据（后端 itemType=cron） */
function cronField(name = 'Cron'): FieldMeta {
  return { name, displayName: 'Cron 表达式', typeName: 'String', itemType: 'cron' };
}

describe('Cron 表达式工具', () => {
  it('拆分六段：缺失段补 *，段数不足时标记不完整', () => {
    expect(splitCron('0 0 9 * * *').parts).toEqual(['0', '0', '9', '*', '*', '*']);
    expect(splitCron('0 0 9').complete).toBe(false);
    expect(splitCron('0  0   9 * * *').count).toBe(6);
    // 多余空白不影响分段
    expect(splitCron('  0 0 9 ? * 1-5  ').parts[5]).toBe('1-5');
  });

  it('星期英文缩写归一为数字（只处理第六段）', () => {
    expect(normalizeCronWeek('0 0 9 ? * MON')).toBe('0 0 9 ? * 1');
    expect(normalizeCronWeek('0 0 9 ? * MON-FRI')).toBe('0 0 9 ? * 1-5');
    expect(normalizeCronWeek('0 0 9 ? * MON,WED,FRI')).toBe('0 0 9 ? * 1,3,5');
    // 其它段里的字母不受影响（不误伤）
    expect(normalizeCronWeek('0 0 9 * * sun')).toBe('0 0 9 * * 0');
  });

  it('段数校验：六段有效，不足/超出给出真实段数', () => {
    expect(validateCron('0 0 9 * * *')).toEqual({ valid: true, count: 6 });
    expect(validateCron('0 0 9')).toEqual({ valid: false, count: 3 });
    expect(validateCron('')).toEqual({ valid: false, count: 0 });
  });

  it('合并六段：缺失段补 * 并归一星期', () => {
    expect(joinCron(['0', '0', '9', '?', '*', 'MON'])).toBe('0 0 9 ? * 1');
    expect(joinCron(['0', '', '9'])).toBe('0 * 9 * * *');
  });

  it('人话预览：通配/步进/区间/枚举四种写法都有结构化描述', () => {
    expect(describeCronSegment('second', '*')).toEqual({ kind: 'every', segment: 'second' });
    expect(describeCronSegment('minute', '*/5')).toEqual({ kind: 'step', segment: 'minute', step: 5 });
    expect(describeCronSegment('week', '1-5')).toEqual({ kind: 'range', segment: 'week', from: 'MON', to: 'FRI' });
    expect(describeCronSegment('week', '1,3')).toEqual({ kind: 'list', segment: 'week', items: ['MON', 'WED'] });
    // 段数不足时不给预览（由界面提示补齐）
    expect(describeCron('0 0 9')).toEqual([]);
  });

  it('常用模板：全部是可解析的六段表达式', () => {
    expect(CRON_PRESETS.length).toBeGreaterThanOrEqual(5);
    for (const preset of CRON_PRESETS) {
      expect(validateCron(preset.value).valid, preset.name).toBe(true);
    }
  });
});

describe('Cron 字段接线', () => {
  it('resolveControl 对 itemType=cron 优先返回 cron 编辑器', () => {
    expect(resolveControl(cronField())).toBe('cron');
    // 即使字段名以 s 结尾、或被当成枚举类型名，也不会被别的分支抢走
    expect(resolveControl({ ...cronField('Crons') })).toBe('cron');
  });

  it('提交序列化：星期缩写归一为数字后再提交', () => {
    const out = serializeSubmitModel({ Cron: '0 0 9 ? * MON-FRI' }, [cronField()]);
    expect(out.Cron).toBe('0 0 9 ? * 1-5');
  });
});
