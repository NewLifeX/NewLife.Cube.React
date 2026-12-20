/**
 * 未保存修改守卫（D-04）
 *
 * - 路由内跳转：react-router useBlocker 拦截，弹窗「继续编辑 / 放弃修改」
 * - 浏览器关闭/刷新：beforeunload 原生确认
 *
 * @example
 * ```tsx
 * useUnsavedChanges(dirty);
 * ```
 */
import { useEffect } from 'react';
import { Modal } from 'antd';
import { useBlocker } from 'react-router-dom';
import { t } from '@/i18n';

/**
 * 拦截未保存修改的离开操作
 *
 * @param dirty 是否有未保存修改
 */
export function useUnsavedChanges(dirty: boolean): void {
  // 刷新/关闭浏览器：原生确认
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // 部分浏览器要求设置 returnValue 才显示确认
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // SPA 内路由跳转：阻塞并确认
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search ||
        currentLocation.hash !== nextLocation.hash),
  );

  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    Modal.confirm({
      title: t('有未保存的修改'),
      content: t('离开后修改的内容将丢失，确定离开吗？'),
      okText: t('放弃修改'),
      cancelText: t('继续编辑'),
      okButtonProps: { danger: true },
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset(),
    });
  }, [blocker]);
}

export default useUnsavedChanges;
