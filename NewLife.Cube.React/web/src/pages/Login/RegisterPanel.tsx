/**
 * 注册面板（对齐 Vue 皮肤 pages/RegisterForm.vue）
 *
 * 能力开关驱动：password / sms / mail 三方式 + OAuth 预填。
 * 使用 @newlifex/cube/zustand 的注册 store。
 */
import { useEffect, useState } from 'react';
import { Alert, App, Button, Form, Input, Space } from 'antd';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { createZustandRegisterStore } from '@newlifex/cube/zustand';
import { api } from '@/api';
import { useUserStore } from '@/stores/user';
import { useMenuStore } from '@/stores/menu';
import { getConfig } from '@/configure';
import { t } from '@/i18n';
import { useCaptcha } from '@/hooks/useLoginConfig';
import { parsePasswordRules } from '@/utils/passwordRules';
import { resolveApiErrorMessage } from '@/utils/apiError';
import { normalizeAuthRedirect } from '@/utils/safeLink';
import type { LoginConfig, LoginResult, OAuthPendingInfo } from '@newlifex/cube';

const useRegisterStore = createZustandRegisterStore(api);

export interface RegisterPanelProps {
  config: LoginConfig;
  onBack: () => void;
}

export default function RegisterPanel({ config, onBack }: RegisterPanelProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const register = config.register;
  const { captcha, refresh } = useCaptcha(!!register?.captcha);
  // 首选注册方式：按 register.* 能力开关决定（A-02），无密码能力时自动落到手机/邮箱
  const [category, setCategory] = useState<'password' | 'mobile' | 'mail'>(
    register?.password !== false ? 'password' : register?.sms ? 'mobile' : register?.mail ? 'mail' : 'password',
  );
  const [oauthPending, setOauthPending] = useState<OAuthPendingInfo | null>(null);
  // 注册成功但未自动登录（需要激活）时展示待激活提示（A-02）
  const [pendingActivation, setPendingActivation] = useState<(Partial<LoginResult> & { account?: string }) | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const passwordValue = (Form.useWatch('password', form) as string | undefined) ?? '';
  // 密码规则由后端安全策略驱动；passwordComplexity=false 时关闭复杂度校验，只保留必填
  const passwordRuleDefs =
    config.security?.passwordComplexity === false ? [] : parsePasswordRules(config.security?.passwordStrength);
  const { redirectKey } = getConfig().auth;
  const redirect = normalizeAuthRedirect(params.get(redirectKey) || params.get('redirect') || '/');
  const oauthToken = params.get('oauthToken') || '';

  const sending = useRegisterStore((s) => s.sending);
  const countdown = useRegisterStore((s) => s.countdown);
  const error = useRegisterStore((s) => s.error);

  // OAuth 回跳注册（A-06）：预填第三方返回的用户名/邮箱/手机，提交时携带 oauthToken + category=oauth
  useEffect(() => {
    if (oauthToken) {
      useRegisterStore
        .getState()
        .loadOAuthPendingInfo(oauthToken)
        .then((info) => {
          if (!info) return;
          setOauthPending(info);
          form.setFieldsValue({
            username: info.username,
            email: info.email,
            mobile: info.mobile,
          });
          if (info.email) setCategory('mail');
          else if (info.mobile) setCategory('mobile');
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (error) message.error(error);
  }, [error, message]);

  const canPassword = register?.password !== false;
  const canSms = !!register?.sms;
  const canMail = !!register?.mail;
  // 注册后必须激活邮箱/手机时，对应字段强制填写（A-02）
  const requireMail = !!register?.requireMailVerify;
  const requireMobile = !!register?.requireMobileVerify;

  const sendCode = async (channel: 'mobile' | 'mail') => {
    const field = channel === 'mobile' ? 'mobile' : 'email';
    let values: Record<string, unknown>;
    try {
      values = await form.validateFields([field]);
    } catch {
      return;
    }
    const account = String(values[field] ?? '').trim();
    const ok =
      channel === 'mobile'
        ? await useRegisterStore.getState().sendSmsCode(account)
        : await useRegisterStore.getState().sendMailCode(account);
    if (ok) message.success(t('验证码已发送'));
  };

  const handleSubmit = async () => {
    if (submitting) return;
    let values: Record<string, unknown>;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }

    // 直接调用注册接口以保留服务端返回的待激活 targets/channels；共享 store 只返回布尔结果会丢失这些字段
    const registerCategory = oauthToken
      ? 'oauth'
      : category === 'mobile'
        ? 'mobile'
        : category === 'mail'
          ? 'mail'
          : '';
    const payload = {
      ...values,
      username: typeof values.username === 'string' ? values.username.trim() : values.username,
      email: typeof values.email === 'string' ? values.email.trim() : values.email,
      mobile: typeof values.mobile === 'string' ? values.mobile.trim() : values.mobile,
      confirmPassword: values.confirmPassword,
      category: registerCategory,
      ...(oauthToken ? { oauthToken } : {}),
      ...(register?.captcha ? { captchaId: captcha?.captchaId, captchaCode: values.captchaCode } : {}),
    };
    setSubmitting(true);
    try {
      const res = await api.user.register(payload as Parameters<typeof api.user.register>[0]);
      if (res && typeof res.code === 'number' && res.code !== 0) {
        message.error(res.message || '注册失败，请稍后重试');
        return;
      }
      const data = (res?.data ?? null) as Partial<LoginResult> | null;
      if (data?.accessToken) {
        // 注册成功且后端已颁发令牌：与共享认证逻辑一致写入本地并进入系统
        api.tokenManager.setToken(data.accessToken, data.expireIn);
        message.success(t('注册成功'));
        useUserStore.getState().fetchUserInfo().catch(() => {});
        useUserStore.getState().fetchMenus().then((menus) => useMenuStore.getState().setFlatMenus(menus)).catch(() => {});
        navigate(redirect);
        return;
      }
      // 注册成功但未自动登录：原样保留服务端 targets/channels，并保留当前账号作为无 targets 时的兜底
      const fallbackAccount = String(values.mobile || values.email || values.username || '');
      setPendingActivation({
        pendingActivation: true,
        channels: Array.isArray(data?.channels) ? data.channels : [],
        targets: Array.isArray(data?.targets) ? data.targets : [],
        account: fallbackAccount,
      });
      message.success(t('注册成功，请先激活账号'));
    } catch (err) {
      message.error(resolveApiErrorMessage(err, '注册失败，请稍后重试'));
    } finally {
      setSubmitting(false);
    }
  };

  const pendingTargets = (pendingActivation?.targets ?? []).map((item) => String(item ?? '')).filter(Boolean);
  const pendingAccount = pendingActivation?.account || '';
  const displayedTargets = pendingTargets.length > 0 ? pendingTargets : pendingAccount ? [pendingAccount] : [];
  const pendingChannels = (pendingActivation?.channels ?? [])
    .map((item) => String(item ?? '').toLowerCase())
    .filter((item) => item === 'sms' || item === 'mail');
  const channelLabel = Array.from(
    new Set(
      pendingChannels.length > 0
        ? pendingChannels
        : displayedTargets.map((target) => (/^1[3-9]\d{9}$/.test(target) ? 'sms' : 'mail')),
    ),
  )
    .map((item) => (item === 'sms' ? t('短信') : t('邮件')))
    .join(' / ');
  const resendTarget = displayedTargets[0] || '';
  const activationAccount = resendTarget || pendingAccount;

  /** 待激活重发：优先按服务端 channels 判断渠道，缺失时按手机号格式推断 */
  const handleResendPending = async () => {
    if (!resendTarget || resending) return;
    const inferred = pendingChannels[0] || (/^1[3-9]\d{9}$/.test(resendTarget) ? 'sms' : 'mail');
    setResending(true);
    try {
      const res = await api.user.sendActivateCode(inferred === 'sms' ? 'Sms' : 'Mail', resendTarget);
      if (res && typeof res.code === 'number' && res.code !== 0) {
        message.error(res.message || t('发送失败'));
        return;
      }
      message.success(
        res?.data?.target ? t('已发送至 {{target}}', { target: res.data.target }) : t('验证码已发送'),
      );
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('发送失败')));
    } finally {
      setResending(false);
    }
  };

  // 注册成功待激活：给出明确下一步（去激活页 / 返回登录）
  if (pendingActivation) {
    return (
      <div className="cube-auth-status-list">
        <Alert
          type="success"
          showIcon
          message={t('注册成功')}
          description={t('账号注册成功，请先通过邮箱或手机验证码激活后再登录。')}
        />
        <Alert
          type="info"
          showIcon
          message={t('待激活账号：{{account}}', { account: displayedTargets.join(', ') || '—' })}
          description={channelLabel ? `${t('发送渠道')}：${channelLabel}` : undefined}
        />
        <Button type="primary" block size="large" disabled={!activationAccount} onClick={() => navigate(`/activate?account=${encodeURIComponent(activationAccount)}`)}>
          {t('去激活')}
        </Button>
        {resendTarget ? (
          <Button block loading={resending} disabled={resending} onClick={() => void handleResendPending()}>
            {t('重新发送')}
          </Button>
        ) : null}
        <Button block onClick={onBack}>
          {t('返回登录')}
        </Button>
      </div>
    );
  }

  return (
    <Form form={form} layout="vertical" requiredMark={false} style={{ maxWidth: 380, margin: '0 auto' }} onFinish={() => void handleSubmit()}>
      {oauthPending && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message={t('第三方账号注册')}
          description={t('已从 {{provider}} 获取账号信息，确认后将绑定并创建账号。', {
            provider: oauthPending.provider || t('第三方'),
          })}
        />
      )}
      {/* 注册方式切换 */}
      {(canPassword || canSms || canMail) && (
        <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
          {canPassword && (
            <Button size="small" type={category === 'password' ? 'primary' : 'default'} onClick={() => setCategory('password')}>
              {t('账号密码')}
            </Button>
          )}
          {canSms && (
            <Button size="small" type={category === 'mobile' ? 'primary' : 'default'} onClick={() => setCategory('mobile')}>
              {t('手机注册')}
            </Button>
          )}
          {canMail && (
            <Button size="small" type={category === 'mail' ? 'primary' : 'default'} onClick={() => setCategory('mail')}>
              {t('邮箱注册')}
            </Button>
          )}
        </div>
      )}

      {category === 'password' && (
        <>
          <Form.Item name="username" label={t('用户名')} rules={[{ required: true, message: t('请输入用户名') }, { min: 2, message: t('用户名至少 2 个字符') }]}>
            <Input placeholder={t('请输入用户名')} autoComplete="username" />
          </Form.Item>
          {canMail && (
            <Form.Item
              name="email"
              label={t('邮箱')}
              rules={[
                { required: requireMail, message: t('请输入邮箱') },
                { type: 'email', message: t('邮箱格式不正确') },
              ]}
              extra={requireMail ? <span className="cube-auth-channel-hint">{t('注册后需验证邮箱才能登录')}</span> : undefined}
            >
              <Input placeholder={t('请输入邮箱')} />
            </Form.Item>
          )}
          {canSms && (
            <Form.Item
              name="mobile"
              label={t('手机号')}
              rules={[
                { required: requireMobile, message: t('请输入手机号') },
                { pattern: /^1\d{10}$/, message: t('手机号格式不正确') },
              ]}
              extra={requireMobile ? <span className="cube-auth-channel-hint">{t('注册后需验证手机才能登录')}</span> : undefined}
            >
              <Input placeholder={t('请输入手机号')} />
            </Form.Item>
          )}
        </>
      )}
      {category === 'mobile' && (
        <Form.Item name="mobile" label={t('手机号')} rules={[{ required: true, pattern: /^1\d{10}$/, message: t('请输入正确手机号') }]}>
          <Input placeholder={t('请输入手机号')} />
        </Form.Item>
      )}
      {category === 'mail' && (
        <Form.Item name="email" label={t('邮箱')} rules={[{ required: true, type: 'email', message: t('请输入正确邮箱') }]}>
          <Input placeholder={t('请输入邮箱')} />
        </Form.Item>
      )}

      {(category === 'mobile' || category === 'mail') && (
        <Form.Item name="code" label={t('验证码')} rules={[{ required: true, message: t('请输入验证码') }]}>
          <Space.Compact style={{ width: '100%' }}>
            <Input placeholder={t('验证码')} />
            <Button
              loading={sending}
              disabled={countdown > 0 || sending}
              onClick={() => void sendCode(category)}
            >
              {countdown > 0 ? `${countdown}s` : t('获取验证码')}
            </Button>
          </Space.Compact>
        </Form.Item>
      )}

      <Form.Item
        name="password"
        label={t('密码')}
        rules={[
          { required: true, message: t('请输入密码') },
          ...(passwordRuleDefs.length > 0
            ? [
                {
                  validator: (_: unknown, value: unknown) => {
                    if (!value) return Promise.resolve();
                    const failed = passwordRuleDefs.find((rule) => !rule.test(String(value)));
                    return failed
                      ? Promise.reject(new Error(`密码不符合要求：${failed.label}`))
                      : Promise.resolve();
                  },
                },
              ]
            : []),
        ]}
      >
        <Input.Password placeholder={t('请输入密码')} autoComplete="new-password" />
      </Form.Item>
      {passwordValue && passwordRuleDefs.length > 0 ? (
        <div className="cube-auth-password-rules" data-testid="register-password-rules">
          {passwordRuleDefs.map((rule, index) => {
            const satisfied = rule.test(passwordValue);
            return (
              <div key={index} className={satisfied ? 'cube-auth-password-rule-ok' : undefined}>
                {satisfied ? '✓' : '○'} {rule.label}
              </div>
            );
          })}
        </div>
      ) : null}
      <Form.Item name="confirmPassword" label={t('确认密码')} dependencies={['password']} rules={[
        { required: true, message: t('请确认密码') },
        ({ getFieldValue }) => ({
          validator(_, value) {
            if (!value || getFieldValue('password') === value) return Promise.resolve();
            return Promise.reject(new Error(t('两次输入的密码不一致')));
          },
        }),
      ]}>
        <Input.Password placeholder={t('请再次输入密码')} autoComplete="new-password" />
      </Form.Item>

      {register?.captcha && (
        <Form.Item name="captchaCode" label={t('验证码')} rules={[{ required: true, message: t('请输入图形验证码') }]}>
          <Space.Compact style={{ width: '100%' }}>
            <Input placeholder={t('图形验证码')} />
            {captcha?.image && (
              <img
                src={`data:image/svg+xml;utf8,${encodeURIComponent(captcha.image)}`}
                onClick={refresh}
                style={{ width: 100, height: 32, cursor: 'pointer', border: '1px solid #d9d9d9', borderRadius: 4 }}
                alt="captcha"
                title={t('点击刷新')}
              />
            )}
          </Space.Compact>
        </Form.Item>
      )}

      <Button type="primary" block size="large" htmlType="submit" loading={submitting} style={{ marginTop: 8 }}>
        {t('注册')}
      </Button>
      <div style={{ textAlign: 'center', marginTop: 12 }}>
        <Button type="link" size="small" onClick={onBack}>
          {t('已有账号？去登录')}
        </Button>
      </div>
    </Form>
  );
}
