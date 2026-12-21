/**
 * 用户列表复合身份单元格
 *
 * 一个单元格承载头像、显示名与 @账号/脱敏联系方式，
 * 取代分散的头像、名称、昵称、手机、邮箱等列。
 */
import { Avatar, theme } from 'antd';
import { getValueByKey } from '@/utils/url';

/** 用户身份单元格的可展示数据 */
export interface UserIdentityView {
  id: string;
  name: string;
  account: string;
  secondary: string;
  avatar: string;
  initial: string;
}

function textOf(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

/** 手机号脱敏；非手机号原样返回 */
export function maskContact(value: unknown): string {
  const text = textOf(value);
  if (!text) return '';
  const compact = text.replace(/[\s-]/g, '');
  if (/^\+?\d{7,}$/.test(compact)) {
    return compact.length >= 11
      ? `${compact.slice(0, 3)}****${compact.slice(-4)}`
      : `${compact.slice(0, 2)}***${compact.slice(-2)}`;
  }
  return text;
}

/**
 * 账号 + 联系方式摘要
 *
 * 次行始终以 `@账号` 开头；有手机号时附脱敏手机号，否则附邮箱。
 */
export function buildUserSecondary(account: unknown, mobile: unknown, mail: unknown): string {
  const parts: string[] = [];
  const name = textOf(account);
  if (name) parts.push(name.startsWith('@') ? name : `@${name}`);
  const contact = textOf(mobile) ? maskContact(mobile) : textOf(mail);
  if (contact) parts.push(contact);
  return parts.join(' · ');
}

/** 从列表行提取用户身份展示信息（键名大小写不敏感） */
export function resolveUserIdentity(row: Record<string, unknown>): UserIdentityView {
  const id = textOf(getValueByKey(row, 'Id'));
  const account = textOf(getValueByKey(row, 'Name'));
  const displayName = textOf(getValueByKey(row, 'DisplayName'));
  const name = displayName || account || (id ? `#${id}` : '');
  const secondary = buildUserSecondary(account, getValueByKey(row, 'Mobile'), getValueByKey(row, 'Mail'));
  const initial = Array.from(name.replace(/^[@#]/, ''))[0] || '?';
  return {
    id,
    name,
    account,
    secondary,
    avatar: textOf(getValueByKey(row, 'AvatarImage')),
    initial,
  };
}

/** 头像底色档位：按主键/账号稳定分配，避免列表刷新时颜色跳动 */
export function userIdentityTone(row: Record<string, unknown>): 0 | 1 | 2 | 3 {
  const seed = textOf(getValueByKey(row, 'Id')) || textOf(getValueByKey(row, 'Name'));
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return (hash % 4) as 0 | 1 | 2 | 3;
}

/** 用户列表单元格内容 */
export default function UserIdentityCell({ row }: { row: Record<string, unknown> }) {
  const { token } = theme.useToken();
  const view = resolveUserIdentity(row);
  const tones = [
    { color: token.colorPrimary, backgroundColor: token.colorPrimaryBg },
    { color: token.colorSuccess, backgroundColor: token.colorSuccessBg },
    { color: token.colorWarning, backgroundColor: token.colorWarningBg },
    { color: token.colorError, backgroundColor: token.colorErrorBg },
  ];

  return (
    <span className="cube-user-identity">
      <Avatar
        size={36}
        src={view.avatar || undefined}
        alt=""
        className="cube-user-identity__avatar"
        style={tones[userIdentityTone(row)]}
      >
        {view.initial}
      </Avatar>
      <span className="cube-user-identity__copy">
        <span className="cube-user-identity__name">{view.name}</span>
        {view.secondary && (
          <span className="cube-user-identity__meta" title={view.secondary}>
            {view.secondary}
          </span>
        )}
      </span>
    </span>
  );
}
