/**
 * 表单弹层壳组件：统一右侧抽屉与居中弹窗的页头、滚动内容区和底部操作区。
 *
 * 只负责呈现与关闭回调，不取业务数据、不改表单值。
 * - 桌面：Drawer 从右侧打开；Modal 居中显示；
 * - ≤760px：两种壳都占满视口，字段单列由表单样式负责；
 * - 内容区独立滚动，footer 固定在底部不随内容滚走。
 */
import type { ReactNode } from 'react';
import { Drawer, Modal } from 'antd';
import { normalizeFormSurface, type FormSurface as FormSurfaceMode } from '@/stores/formSurface';
import './FormSurface.css';

/** 默认弹层宽度（调用方按字段数量传 width 覆盖） */
export const DEFAULT_FORM_SURFACE_WIDTH = 720;

/** 表单打开方式类型别名（与组件名区分） */
export type { FormSurfaceMode };

export interface FormSurfaceProps {
  /** 是否打开 */
  open: boolean;
  /** 打开方式，默认 drawer；非法值运行时回退 drawer */
  mode?: FormSurfaceMode;
  /** 页头主标题 */
  title?: ReactNode;
  /** 页头补充说明（位于标题下方） */
  subtitle?: ReactNode;
  /** 滚动内容区 */
  children?: ReactNode;
  /** 底部操作区（直接传按钮节点；缺省不渲染底部栏） */
  footer?: ReactNode;
  /** 点击关闭图标、取消按钮、Esc 或遮罩时的回调（受控组件，由调用方决定是否关闭） */
  onCancel?: () => void;
  /** 桌面宽度：Drawer 右侧宽度 / Modal 对话框宽度，默认 720 */
  width?: number | string;
  /** 追加到壳层根节点的类名 */
  className?: string;
  /** 关闭后是否销毁内容，默认 true */
  destroyOnHidden?: boolean;
  /** 点击遮罩是否触发 onCancel，默认沿用 AntD（true） */
  maskClosable?: boolean;
  /** Esc 是否触发 onCancel，默认 true */
  keyboard?: boolean;
  /** 打开/关闭动画结束回调 */
  afterOpenChange?: (open: boolean) => void;
}

/** 统一的标题 + 说明节点 */
function SurfaceHeading({ title, subtitle }: { title?: ReactNode; subtitle?: ReactNode }) {
  if ((title === undefined || title === null || title === '') && (subtitle === undefined || subtitle === null || subtitle === '')) {
    return null;
  }
  return (
    <div className="cube-form-surface-heading">
      {title !== undefined && title !== null && title !== '' && (
        <div className="cube-form-surface-title">{title}</div>
      )}
      {subtitle !== undefined && subtitle !== null && subtitle !== '' && (
        <div className="cube-form-surface-subtitle">{subtitle}</div>
      )}
    </div>
  );
}

/**
 * 表单弹层外壳。
 *
 * @example
 * ```tsx
 * <FormSurface
 *   open={open}
 *   mode={surface}
 *   title="编辑用户"
 *   subtitle="修改后点击保存"
 *   footer={<Button type="primary" htmlType="submit" form={formId}>保存</Button>}
 *   onCancel={handleCancel}
 * >
 *   <Form id={formId}>...</Form>
 * </FormSurface>
 * ```
 */
export default function FormSurface({
  open,
  mode = 'drawer',
  title,
  subtitle,
  children,
  footer,
  onCancel,
  width = DEFAULT_FORM_SURFACE_WIDTH,
  className,
  destroyOnHidden = true,
  maskClosable,
  keyboard = true,
  afterOpenChange,
}: FormSurfaceProps) {
  const surface = normalizeFormSurface(mode);
  const rootClassName = `cube-form-surface cube-form-surface--${surface}${className ? ` ${className}` : ''}`;
  const heading = <SurfaceHeading title={title} subtitle={subtitle} />;
  const mask = maskClosable === undefined ? undefined : { closable: maskClosable };
  const handleCancel = () => onCancel?.();

  if (surface === 'modal') {
    return (
      <Modal
        open={open}
        centered
        title={heading}
        footer={footer ?? null}
        onCancel={handleCancel}
        width={width}
        destroyOnHidden={destroyOnHidden}
        rootClassName={rootClassName}
        classNames={{
          container: 'cube-form-surface__panel',
          header: 'cube-form-surface__header',
          body: 'cube-form-surface__body',
          footer: 'cube-form-surface__footer',
        }}
        mask={mask}
        keyboard={keyboard}
        afterOpenChange={afterOpenChange}
      >
        {children}
      </Modal>
    );
  }

  return (
    <Drawer
      open={open}
      placement="right"
      title={heading}
      footer={footer}
      onClose={handleCancel}
      size={width}
      destroyOnHidden={destroyOnHidden}
      rootClassName={rootClassName}
      classNames={{
        section: 'cube-form-surface__panel',
        header: 'cube-form-surface__header',
        body: 'cube-form-surface__body',
        footer: 'cube-form-surface__footer',
      }}
      mask={mask}
      keyboard={keyboard}
      afterOpenChange={afterOpenChange}
    >
      {children}
    </Drawer>
  );
}
