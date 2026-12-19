/**
 * 安全中心展示层纯函数。
 *
 * 安全评分与密码强度只由现有 `/Auth/Info`、MFA 状态与输入密码派生；
 * 不伪造设备、在线会话或最近安全事件等没有真实接口的数据。
 */

/** 计算安全评分所需的现状输入 */
export interface SecurityPosture {
  /** 账号是否启用（由 /Auth/Info 下发，缺省按启用处理） */
  enable?: boolean;
  /** 邮箱是否已验证 */
  mailVerified?: boolean;
  /** 手机是否已验证 */
  mobileVerified?: boolean;
  /** 后端是否开放 MFA */
  mfaAvailable?: boolean;
  /** MFA 是否已开启 */
  mfaEnabled?: boolean;
}

/** 下一步建议的安全动作 */
export type SecurityNextAction = 'mail' | 'mobile' | 'mfa' | 'none';

/**
 * 为密码输入计算即时强度（0–4 档）。
 *
 * 空串为 0；非空至少 1。长度、大小写混用、数字与符号越多分越高；
 * 仅用于即时强度条展示，不改变既有提交校验。
 *
 * @param password 输入的新密码
 * @returns 0–4 的强度档位
 */
export function scorePasswordStrength(password: string): number {
  if (!password) return 0;

  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^a-zA-Z0-9]/.test(password)) points += 1;

  return Math.max(1, Math.min(4, Math.ceil((points / 5) * 4)));
}

/**
 * 根据账号真实保护状态计算 0–100 的安全评分。
 *
 * 权重：账号启用 20、邮箱验证 20、手机验证 20、MFA 40；后端未开放 MFA 时
 * 不把该项计入分母，避免无端扣分或给出无法完成的建议。
 *
 * @param posture 当前账号真实状态
 * @returns 0–100 的整数评分
 */
export function computeSecurityScore(posture: SecurityPosture): number {
  const factors: Array<{ weight: number; earned: boolean }> = [
    { weight: 20, earned: posture.enable === true },
    { weight: 20, earned: posture.mailVerified === true },
    { weight: 20, earned: posture.mobileVerified === true },
  ];
  if (posture.mfaAvailable === true) {
    factors.push({ weight: 40, earned: posture.mfaEnabled === true });
  }

  const total = factors.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0) return 0;
  const earned = factors.reduce((sum, item) => sum + (item.earned ? item.weight : 0), 0);
  return Math.round((earned / total) * 100);
}

/**
 * 按真实状态给出下一条安全建议。
 *
 * @param posture 当前账号真实状态
 * @returns mail=验证邮箱，mobile=验证手机，mfa=开启 MFA，none=当前保护已完善
 */
export function nextSecurityAction(posture: SecurityPosture): SecurityNextAction {
  if (posture.mailVerified !== true) return 'mail';
  if (posture.mobileVerified !== true) return 'mobile';
  if (posture.mfaAvailable === true && posture.mfaEnabled !== true) return 'mfa';
  return 'none';
}
