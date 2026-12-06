/**
 * 页面标题栏
 *
 * 对齐设计稿 `.page-head`：左侧标题 + 描述，右侧菜单说明 + 页面级操作。
 * 列表页等由菜单驱动的动态页面用它承接页面名，避免只靠顶栏面包屑与多标签。
 */
import type { ReactNode } from 'react';

export interface PageHeaderProps {
  /** 页面标题 */
  title: ReactNode;
  /** 右侧菜单描述（/Cube/MenuTree 的 remark），过长省略、hover 显示全文 */
  remark?: string;
  /** 描述行（总数、当前角色等） */
  description?: ReactNode;
  /** 右侧操作区 */
  extra?: ReactNode;
}

export default function PageHeader({ title, remark, description, extra }: PageHeaderProps) {
  const remarkText = remark?.trim();
  const hasSide = !!remarkText || !!extra;
  return (
    <div className="cube-page-head">
      <div className="cube-page-head-main">
        <h1 className="cube-page-title">{title}</h1>
        {description && (
          <div className="cube-page-desc">
            <span className="cube-page-desc-text">{description}</span>
          </div>
        )}
      </div>
      {hasSide && (
        <div className="cube-page-head-side">
          {remarkText ? (
            <span className="cube-page-remark" title={remarkText}>
              {remarkText}
            </span>
          ) : null}
          {extra ? <div className="cube-page-actions">{extra}</div> : null}
        </div>
      )}
    </div>
  );
}
