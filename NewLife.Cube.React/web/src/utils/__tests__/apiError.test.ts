/**
 * API 错误消息提取单测
 *
 * 覆盖 ApiError、真实 HTTP 400（AxiosError.response.data.message）、ProblemDetails 与状态码兜底。
 */
import { describe, expect, it } from 'vitest';
import { ApiError } from '@newlifex/cube';
import { resolveApiErrorMessage } from '../apiError';

describe('resolveApiErrorMessage', () => {
  it('ApiError 优先使用 response.message', () => {
    const error = new ApiError({ code: 7, message: 'server reason', data: null });

    expect(resolveApiErrorMessage(error, 'fallback')).toBe('server reason');
  });

  it('HTTP 400 从 response.data.message 提取服务端原因', () => {
    const error = {
      isAxiosError: true,
      message: 'Request failed with status code 400',
      response: { status: 400, data: { code: 400, message: 'tenant disabled' } },
    };

    expect(resolveApiErrorMessage(error, 'fallback')).toBe('tenant disabled');
  });

  it('ProblemDetails 使用 title 作为兜底原因', () => {
    const error = {
      isAxiosError: true,
      message: 'Request failed with status code 400',
      response: { status: 400, data: { title: 'The tenantId field is required.' } },
    };

    expect(resolveApiErrorMessage(error, 'fallback')).toBe('The tenantId field is required.');
  });

  it('只有 axios 状态码消息时回退页面文案', () => {
    const error = {
      isAxiosError: true,
      message: 'Request failed with status code 400',
      response: { status: 400, data: {} },
    };

    expect(resolveApiErrorMessage(error, '切换租户失败')).toBe('切换租户失败');
  });
});