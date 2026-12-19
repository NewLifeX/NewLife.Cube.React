/**
 * 安全中心展示层纯函数测试
 *
 * 覆盖：密码强度 0–4 档、安全评分权重与 MFA 不可用时的分母处理、
 * 下一步建议优先级。
 */
import { describe, expect, it } from 'vitest';
import {
  computeSecurityScore,
  nextSecurityAction,
  scorePasswordStrength,
} from '../securityLogic';

describe('securityLogic —— 密码强度', () => {
  it('空密码为 0；非空至少 1 档', () => {
    expect(scorePasswordStrength('')).toBe(0);
    expect(scorePasswordStrength('abc')).toBe(1);
    expect(scorePasswordStrength('abcdefgh')).toBe(1);
  });

  it('长度、大小写、数字、符号越多档位越高（最高 4）', () => {
    expect(scorePasswordStrength('abcdefgh1')).toBe(2); // 长度 + 数字 → 2/5 → 2
    expect(scorePasswordStrength('Abcdefgh1')).toBe(3); // 长度 + 大小写 + 数字 → 3/5 → 3
    expect(scorePasswordStrength('Abcdefgh1!')).toBe(4); // 4/5 → 4
    expect(scorePasswordStrength('Abcdefghij1!')).toBe(4); // 5/5 → 4
    expect(scorePasswordStrength('aB3$aB3$aB3$aB3$')).toBe(4);
  });
});

describe('securityLogic —— 安全评分', () => {
  it('账号启用 20 / 邮箱 20 / 手机 20 / MFA 40；MFA 不可用不进分母', () => {
    expect(
      computeSecurityScore({
        enable: true,
        mailVerified: true,
        mobileVerified: false,
        mfaAvailable: true,
        mfaEnabled: true,
      }),
    ).toBe(80);
    // MFA 不可用：60 满分，启用 + 邮箱 = 40/60 → 67
    expect(
      computeSecurityScore({
        enable: true,
        mailVerified: true,
        mobileVerified: false,
        mfaAvailable: false,
        mfaEnabled: false,
      }),
    ).toBe(67);
    expect(
      computeSecurityScore({
        enable: true,
        mailVerified: true,
        mobileVerified: true,
        mfaAvailable: false,
      }),
    ).toBe(100);
  });

  it('全部开启且 MFA 可用为 100；全部未开启为 0', () => {
    expect(
      computeSecurityScore({
        enable: true,
        mailVerified: true,
        mobileVerified: true,
        mfaAvailable: true,
        mfaEnabled: true,
      }),
    ).toBe(100);
    expect(
      computeSecurityScore({
        enable: false,
        mailVerified: false,
        mobileVerified: false,
        mfaAvailable: true,
        mfaEnabled: false,
      }),
    ).toBe(0);
  });
});

describe('securityLogic —— 下一步建议', () => {
  it('依次优先邮箱、手机、MFA，全部完成后为 none', () => {
    expect(nextSecurityAction({ mailVerified: false, mobileVerified: false, mfaAvailable: true })).toBe(
      'mail',
    );
    expect(nextSecurityAction({ mailVerified: true, mobileVerified: false, mfaAvailable: true })).toBe(
      'mobile',
    );
    expect(
      nextSecurityAction({
        mailVerified: true,
        mobileVerified: true,
        mfaAvailable: true,
        mfaEnabled: false,
      }),
    ).toBe('mfa');
    expect(
      nextSecurityAction({
        mailVerified: true,
        mobileVerified: true,
        mfaAvailable: true,
        mfaEnabled: true,
      }),
    ).toBe('none');
    // 后端未开放 MFA 时不给「开启 MFA」建议
    expect(
      nextSecurityAction({
        mailVerified: true,
        mobileVerified: true,
        mfaAvailable: false,
        mfaEnabled: false,
      }),
    ).toBe('none');
  });
});
