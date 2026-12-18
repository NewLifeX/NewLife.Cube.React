let mutationVersion = 0;
const watchers = new Set<() => void>();
export function externalMutationSignal(_resource: string) {
  mutationVersion += 1;
  for (const watcher of watchers) watcher();
}
export function subscribeMutations(listener: () => void) {
  watchers.add(listener);
  return () => {
    watchers.delete(listener);
  };
}
export function readMutationSignal() {
  return mutationVersion;
}

/** 规范化实体路径，供页面内的跨入口状态比较使用。 */
export function normalizeResourcePath(path: string): string {
  return path.replace(/^\/+|\/+$/g, '').toLowerCase();
}

/** 取实体提交模型里的主键，兼容大小写及空主键。 */
export function resolvedRowKey(row: Record<string, unknown> | null | undefined): string | null {
  if (!row) return null;
  const id = Object.entries(row).find(([key]) => key.toLowerCase() === 'id')?.[1];
  return id === null || id === undefined || id === '' ? null : String(id);
}
