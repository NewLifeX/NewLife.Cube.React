/**
 * API 基础地址（实体请求 baseURL）
 *
 * 实体接口与页面接口使用该地址（可能带 `/api` 前缀）；服务路由（`/Notify/*`、`/Ai/*`）
 * 需再经 `getServiceBaseUrl` 去掉 `/api`。
 */
import { getConfig } from '@/configure';

/** 取配置中的请求基础地址 */
export function getApiBaseUrl(): string {
  return getConfig().request.baseUrl ?? '';
}

export default getApiBaseUrl;
