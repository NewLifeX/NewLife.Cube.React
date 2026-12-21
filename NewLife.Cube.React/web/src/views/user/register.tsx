/**
 * 用户页内置扩展
 *
 * - 旧版 Cube 包仍下发 MVC 时代的 Link/Token/Log/OAuthLog 导航列，React 列表里没有数据值，
 *   通过 preset 默认移除；新版后端已在 API 元数据中移除。
 * - 首列合并头像、昵称与 @账号/脱敏联系方式，整格点击进入用户详情路由页。
 */
import { Link } from 'react-router-dom';
import { registerPagePreset } from '@newlifex/cube';
import { registerPageExtension, type RowLinkExtension } from '@/rendering/pageExtensions';
import { t } from '@/i18n';
import { getValueByKey, resolveUrl } from '@/utils/url';
import UserIdentityCell from './UserIdentityCell';

registerPagePreset('/Admin/User', {
  list: {
    remove: [
      'Id',
      'AvatarImage',
      'Name',
      'DisplayName',
      'Sex',
      'Mail',
      'Mobile',
      'AreaName',
      // 旧版 Cube 包仍下发 MVC 时代的导航列，兼容旧包时一并兜底移除
      'Link',
      'Token',
      'Log',
      'OAuthLog',
    ],
  },
});

const rowLink: RowLinkExtension = {
  fields: ['AvatarImage', 'Name', 'DisplayName'],
  title: t('查看用户详情'),
  to: (row) => {
    const id = getValueByKey(row, 'Id');
    if (!id) return null;

    const url = resolveUrl('/Admin/User/Detail/{Id}', row);
    // 带上列表当前地址（含搜索条件），详情页“返回用户列表”可原样回去
    const from = `${window.location.pathname}${window.location.search}`;
    return `${url}?from=${encodeURIComponent(from)}`;
  },
};

registerPageExtension('Admin/User', {
  leadingColumns: (ctx) => [
    {
      title: t('用户'),
      key: '__user_identity',
      width: 260,
      render: (_, row) => {
        const to = rowLink.to(row, ctx);
        const content = <UserIdentityCell row={row} />;
        if (!to) return content;
        return (
          <Link
            className="cube-cell-activate cube-user-identity-link"
            to={to}
            title={t('查看用户详情')}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            {content}
          </Link>
        );
      },
    },
  ],
  rowLink,
});
