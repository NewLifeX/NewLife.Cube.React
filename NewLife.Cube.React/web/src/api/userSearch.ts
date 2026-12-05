/**
 * 用户模糊搜索（服务路由 `/Cube/UserSearch`）
 *
 * 用于日志等大基数关联搜索：只取前 20 条建议，不预加载全量用户。
 */
import { serviceClient } from '@/api';

/** 用户搜索建议 */
export interface UserSearchItem {
  id: number;
  code?: string;
  name?: string;
  displayName?: string;
}

/** 统一取响应信封 */
function unwrap(res: { data?: unknown }): UserSearchItem[] {
  const body = res?.data as { data?: UserSearchItem[] } | UserSearchItem[] | undefined;
  if (Array.isArray(body)) return body;
  return body?.data ?? [];
}

/** 按关键字搜索用户；空关键字返回前 20 条 */
export async function searchUsers(keyword?: string): Promise<UserSearchItem[]> {
  const res = await serviceClient.get('/Cube/UserSearch', {
    params: { key: keyword?.trim() || undefined },
  });
  return unwrap(res);
}
