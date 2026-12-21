import { describe, expect, it } from 'vitest';
import { hasLinkPlaceholder, linkTemplateHasValue } from '@/utils/linkTemplate';

describe('linkTemplateHasValue', () => {
  it('行占位符缺失或为空时返回 false，避免空 TraceId 拼出坏链接', () => {
    const template = 'https://star.example.com/trace?id={TraceId}';
    expect(linkTemplateHasValue(template, { TraceId: '' })).toBe(false);
    expect(linkTemplateHasValue(template, {})).toBe(false);
    expect(linkTemplateHasValue(template, { traceId: 'abc' })).toBe(true);
  });

  it('多个行占位符需全部有值，{page:参数} 不参与行值校验', () => {
    expect(linkTemplateHasValue('/Detail?id={Id}&type={Type}', { Id: 1 })).toBe(false);
    expect(linkTemplateHasValue('/Detail?id={Id}&type={Type}', { id: 1, type: 'A' })).toBe(true);
    expect(linkTemplateHasValue('/Detail?id={Id}&q={page:q}', { Id: 1 })).toBe(true);
  });

  it('静态 URL 没有占位符时始终有效', () => {
    expect(linkTemplateHasValue('/Admin/TenantUser/Manage?tenantId=1', {})).toBe(true);
    expect(hasLinkPlaceholder('/Admin/TenantUser/Manage?tenantId=1')).toBe(false);
    expect(hasLinkPlaceholder('/Detail/{TraceId}')).toBe(true);
  });
});
