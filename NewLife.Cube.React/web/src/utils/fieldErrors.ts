/**
 * 字段级错误通道（D-04）
 *
 * 统一请求层收到 `fieldErrors` 时通过本通道广播，表单（FormPage / FormDialog）订阅后
 * 把错误就地显示到对应 Form.Item 下方，而不是只弹全局 toast。
 * 未订阅的表单不产生额外开销；全局 toast 仍由 api 层保留作为兜底。
 */
import type { FieldError } from '@newlifex/cube';

type Listener = (errors: FieldError[]) => void;

const listeners = new Set<Listener>();

/**
 * 订阅字段级错误
 *
 * @param listener 收到错误数组的回调
 * @returns 取消订阅函数
 */
export function subscribeFieldErrors(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * 广播字段级错误（由 api 层调用）
 *
 * @param errors 字段级错误
 */
export function emitFieldErrors(errors: FieldError[] | undefined | null): void {
  if (!errors?.length) return;
  for (const listener of listeners) {
    try {
      listener(errors);
    } catch {
      // 单个订阅方异常不影响其它表单
    }
  }
}

/** 清空订阅（测试用） */
export function clearFieldErrorListeners(): void {
  listeners.clear();
}
