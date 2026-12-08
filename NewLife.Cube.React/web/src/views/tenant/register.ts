/**
 * 租户页内置扩展（SPA-63r：成员管理入口可达）
 *
 * 租户列表的每一行都要有进入成员管理的入口。成员页 `/Admin/TenantUser` 要求 `tenantId`，
 * 因此这里在操作列追加「成员」按钮，带上当前行租户编号跳转；租户关系新增也支持
 * `?tenantId=` 预填（见 FormDialog/FormPage 的查询参数预填）。
 */
import { registerPageExtension } from '@/rendering/pageExtensions';
import { t } from '@/i18n';
import { getValueByKey } from '@/utils/url';

/** 成员管理页路由（后端 TenantUserController 强制要求 tenantId） */
export const TENANT_MEMBER_PATH = '/Admin/TenantUser';

/**
 * 由租户行构造成员管理页地址
 *
 * @param row 租户行
 * @returns 带 tenantId 的成员管理地址；无有效租户编号时 null
 */
export function tenantMemberUrl(row: Record<string, unknown>): string | null {
  const id = Number(getValueByKey(row, 'Id') ?? getValueByKey(row, 'TenantId') ?? 0);
  return Number.isFinite(id) && id > 0 ? `${TENANT_MEMBER_PATH}?tenantId=${id}` : null;
}

registerPageExtension('Admin/Tenant', {
  rowActions: ({ row }) => {
    const url = tenantMemberUrl(row);
    if (!url) return [];
    return [
      {
        key: 'members',
        label: t('成员'),
        className: 'cube-op-btn-members',
        onClick: () => {
          // 用整页跳转而不是路由 push：成员页是独立管理页，保留浏览器返回语义
          window.location.href = url;
        },
      },
    ];
  },
});

/**
 * 租户关系页（TenantUser 的实体列表）同样保留「成员管理」入口，
 * 便于从关系列表直接进入对应租户的成员页。
 */
registerPageExtension('Admin/TenantUserRelation', {
  rowActions: ({ row }) => {
    const url = tenantMemberUrl(row);
    if (!url) return [];
    return [
      {
        key: 'members',
        label: t('成员'),
        className: 'cube-op-btn-members',
        onClick: () => {
          window.location.href = url;
        },
      },
    ];
  },
});
