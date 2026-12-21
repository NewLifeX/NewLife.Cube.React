import { describe, expect, it } from 'vitest';
import type { FieldMeta } from '@/types/field';
import { buildAuditDetailModel } from '../auditDetail';

function meta(name: string, displayName = name, extra: Partial<FieldMeta> = {}): FieldMeta {
  return { name, displayName, typeName: 'String', ...extra };
}

const detailMetas = [
  meta('Id', '编号'),
  meta('Category', '类别'),
  meta('Action', '操作'),
  meta('Success', '结果', { typeName: 'Boolean' }),
  meta('UserName', '用户名'),
  meta('TraceId', '性能追踪'),
  meta('CreateTime', '时间', { typeName: 'DateTime' }),
  meta('Remark', '详细信息'),
  meta('LinkId', '链接', { typeName: 'Int64' }),
  meta('CreateIP', 'IP 地址'),
  meta('Ex1', '扩展1', { typeName: 'Int32' }),
  meta('Ex2', '扩展2', { typeName: 'Int32' }),
];

const listMetas = [
  meta('TraceId', '追踪', {
    url: 'https://star.example.com/trace?id={TraceId}',
    target: '_blank',
    title: 'Distributed tracing for APM; restores the call chain of this event',
  }),
];

const data = {
  Id: 42,
  Category: '用户',
  Action: '修改',
  Success: false,
  UserName: '管理员',
  TraceId: 'abc123',
  CreateTime: '2026-12-21 10:25:50',
  Remark: 'Id=1,在线=False -> True\n  缩进第二行',
  LinkId: 0,
  CreateIP: '',
  Ex1: 0,
  Ex2: 0,
};

describe('buildAuditDetailModel', () => {
  it('先从数据中挑出结论/动作/用户/正文，再复用列表元数据生成星尘链接', () => {
    const model = buildAuditDetailModel(data, detailMetas, listMetas);

    expect(model.id).toBe('42');
    expect(model.category).toBe('用户');
    expect(model.action).toBe('修改');
    expect(model.userName).toBe('管理员');
    expect(model.outcome).toBe('failure');
    expect(model.remark).toBe('Id=1,在线=False -> True\n  缩进第二行');
    expect(model.remarkMeta?.displayName).toBe('详细信息');
    expect(model.traceId).toBe('abc123');
    expect(model.traceHref).toBe('https://star.example.com/trace?id=abc123');
    expect(model.traceTarget).toBe('_blank');
    expect(model.traceTitle).toContain('Distributed tracing');
    // LinkId=0、Ex1/2=0、空 IP 不进入辅助信息
    expect(model.facts.map((fact) => fact.name)).toEqual(['Id']);
  });

  it('空 TraceId 不生成坏链接，静态链接模板不受影响', () => {
    const model = buildAuditDetailModel({ ...data, TraceId: '' }, detailMetas, listMetas);
    expect(model.traceId).toBe('');
    expect(model.traceHref).toBeUndefined();

    const noPlaceholder = [{ ...listMetas[0], url: 'https://star.example.com/traces' }];
    expect(buildAuditDetailModel({ ...data, TraceId: '' }, detailMetas, noPlaceholder).traceHref).toBeUndefined();
  });

  it('结论兼容布尔与字符串，空值不误判为失败', () => {
    expect(buildAuditDetailModel({ ...data, Success: true }, detailMetas).outcome).toBe('success');
    expect(buildAuditDetailModel({ ...data, Success: '1' }, detailMetas).outcome).toBe('success');
    expect(buildAuditDetailModel({ ...data, Success: '0' }, detailMetas).outcome).toBe('failure');
    expect(buildAuditDetailModel({ ...data, Success: '' }, detailMetas).outcome).toBe('unknown');
    expect(buildAuditDetailModel({ ...data, Success: null }, detailMetas).outcome).toBe('unknown');
  });

  it('缺失详情元数据时仍保留正文，非空扩展字段进入其他信息', () => {
    const model = buildAuditDetailModel(
      { ...data, LinkId: 7, Ex1: 5, CreateIP: '10.0.0.8', Remark: '纯文本正文' },
      [meta('Id', '编号'), meta('LinkId', '链接'), meta('Ex1', '扩展1'), meta('CreateIP', 'IP 地址')],
    );
    expect(model.remark).toBe('纯文本正文');
    expect(model.remarkMeta).toBeUndefined();
    expect(model.facts.map((fact) => fact.name)).toEqual(['Id', 'LinkId', 'Ex1', 'CreateIP']);
  });
});
