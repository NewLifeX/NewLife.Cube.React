/**
 * 角色工作区未保存确认：切换角色前统一询问，确认才丢弃草稿。
 */
import { t } from '@/i18n';

export interface DiscardConfirmConfig {
  title: string;
  content: string;
  okText: string;
  cancelText: string;
  okButtonProps: { danger: boolean };
  onOk: () => void;
  onCancel: () => void;
}

export interface ConfirmModalLike {
  confirm: (config: DiscardConfirmConfig) => unknown;
}

/**
 * 弹出统一的未保存确认框。
 *
 * @param modal antd App.useApp() 提供的 modal 实例
 * @returns 用户选择放弃修改 resolve(true)，取消/关闭 resolve(false)
 */
export function confirmDiscardChanges(modal: ConfirmModalLike): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const settle = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    modal.confirm({
      title: t('有未保存的修改'),
      content: t('离开后修改的内容将丢失，确定离开吗？'),
      okText: t('放弃修改'),
      cancelText: t('继续编辑'),
      okButtonProps: { danger: true },
      onOk: () => settle(true),
      onCancel: () => settle(false),
    });
  });
}
