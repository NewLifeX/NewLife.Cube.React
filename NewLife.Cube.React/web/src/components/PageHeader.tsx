/**
 * 页面标题栏
 *
 * 对齐设计稿 `.page-head`：左侧标题 + 描述/权限提示，右侧页面级操作。
 * 列表页等由菜单驱动的动态页面用它承接页面名，避免只靠顶栏面包屑与多标签。
 */
import type { ReactNode } from 'react';
import { Tag } from 'antd';
import { t } from '@/i18n';

/** 权限位提示（对齐魔方 PermissionFlags，0x01/0x02/0x04/0x08/0x20） */
export interface PagePermissionHint {
  /** 权限名（如 查看） */
  label: string;
  /** 权限位（如 0x01） */
  code: string;
  /** 是否授予 */
  granted: boolean;
}

export interface PageHeaderProps {
  /** 页面标题 */
  title: ReactNode;
  /** 描述行（总数、当前角色等） */
  description?: ReactNode;
  /** 权限位提示 */
  permissions?: PagePermissionHint[];
  /** 右侧操作区 */
  extra?: ReactNode;
}

/** 由列表权限生成页面标题栏权限提示 */
export function buildListPermissions(flags: {
  canView?: boolean;
  canAdd?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  canExport?: boolean;
}): PagePermissionHint[] {
  return [
    { label: t('查看'), code: '0x01', granted: flags.canView !== false },
    { label: t('新增'), code: '0x02', granted: !!flags.canAdd },
    { label: t('编辑'), code: '0x04', granted: !!flags.canEdit },
    { label: t('删除'), code: '0x08', granted: !!flags.canDelete },
    { label: t('导出'), code: '0x20', granted: !!flags.canExport },
  ];
}

export default function PageHeader({ title, description, permissions, extra }: PageHeaderProps) {
  return (
    <div className="cube-page-head">
      <div className="cube-page-head-main">
        <h1 className="cube-page-title">{title}</h1>
        {(description || permissions?.length) && (
          <div className="cube-page-desc">
            {description ? <span className="cube-page-desc-text">{description}</span> : null}
            {permissions?.length ? (
              <span className="cube-page-perms">
                {permissions.map((item) => (
                  <Tag key={item.code} className={`cube-page-perm${item.granted ? ' is-on' : ''}`} variant="outlined">
                    {item.label} {item.code}
                  </Tag>
                ))}
              </span>
            ) : null}
          </div>
        )}
      </div>
      {extra ? <div className="cube-page-actions">{extra}</div> : null}
    </div>
  );
}
