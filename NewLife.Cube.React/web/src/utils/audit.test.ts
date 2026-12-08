import { describe, expect, it } from 'vitest';
import { auditColumnKind, isAuditLogPage } from '@/utils/audit';

describe('isAuditLogPage', () => {
  it('按实体名识别日志页', () => {
    expect(isAuditLogPage('XLog', undefined)).toBe(true);
    expect(isAuditLogPage('Log', '/Admin/User')).toBe(true);
  });

  it('按路径识别日志页', () => {
    expect(isAuditLogPage(undefined, '/Admin/Log')).toBe(true);
    expect(isAuditLogPage(undefined, '/Admin/Logs')).toBe(true);
    expect(isAuditLogPage(undefined, '/Admin/Log/')).toBe(true);
  });

  it('普通实体页不算日志页', () => {
    expect(isAuditLogPage('User', '/Admin/User')).toBe(false);
    expect(isAuditLogPage(undefined, '/Admin/LoginLogish')).toBe(false);
  });
});

describe('auditColumnKind', () => {
  it('结论列与详情列分别识别', () => {
    expect(auditColumnKind('Success')).toBe('conclusion');
    expect(auditColumnKind('result')).toBe('conclusion');
    expect(auditColumnKind('Remark')).toBe('detail');
    expect(auditColumnKind('TraceId')).toBe('detail');
  });

  it('其余列为空', () => {
    expect(auditColumnKind('UserName')).toBe('');
    expect(auditColumnKind(undefined)).toBe('');
  });
});
