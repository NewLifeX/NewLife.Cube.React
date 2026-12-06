/**
 * API 错误消息提取
 *
 * 共享包对业务码错误抛 ApiError（message 位于 response.message），
 * 对 HTTP 非 2xx 错误保留 axios AxiosError（服务端消息位于 response.data.message）。
 * 页面统一从这里取原因，避免把 "Request failed with status code 400" 当成业务提示。
 */
import { ApiError } from '@newlifex/cube';

/** 仅接受非空字符串 */
function toText(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/** 从响应体提取消息：业务 message 优先，兼容 ProblemDetails 与常见错误字段 */
function fromBody(body: unknown): string {
  if (typeof body === 'string') return toText(body);
  if (!body || typeof body !== 'object') return '';

  const data = body as Record<string, unknown>;
  for (const key of ['message', 'error', 'detail', 'description', 'title', 'detailsMessage']) {
    const text = toText(data[key]);
    if (text) return text;
  }
  return '';
}

/**
 * 精确提取可展示的错误原因
 *
 * @param error 捕获到的异常（ApiError / AxiosError / Error）
 * @param fallback 无法提取服务端原因时的兜底文案
 * @returns 服务端业务消息或兜底文案，不返回 axios 状态码占位消息
 */
export function resolveApiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return toText(error.response?.message) || fallback;
  }

  if (error && typeof error === 'object') {
    const err = error as { message?: unknown; response?: { data?: unknown } };
    const bodyMessage = fromBody(err.response?.data);
    if (bodyMessage) return bodyMessage;

    const message = toText(err.message);
    // axios 的默认状态码消息没有业务含义，不能直接展示
    if (message && !/^Request failed with status code \d+$/i.test(message) && !/^Network Error$/i.test(message)) {
      return message;
    }
  }

  return fallback;
}