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
import type { LoginConfig, OAuthPendingInfo } from '@newlifex/cube';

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
  const [pendingActivation, setPendingActivation] = useState<{ account: string } | null>(null);
  const { redirectKey } = getConfig().auth;
  const redirect = params.get(redirectKey) || params.get('redirect') || '/';
  const oauthToken = params.get('oauthToken') || '';

  const sending = useRegisterStore((s) => s.sending);
  const submitting = useRegisterStore((s) => s.submitting);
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
    const values = await form.validateFields([channel === 'mobile' ? 'mobile' : 'email']);
    const account = channel === 'mobile' ? values.mobile : values.email;
    const ok =
      channel === 'mobile'
        ? await useRegisterStore.getState().sendSmsCode(account)
        : await useRegisterStore.getState().sendMailCode(account);
    if (ok) message.success(t('验证码已发送'));
  };

  const handleSubmit = async () => {
    const values = await form.validateFields();
    const payload = { ...values, confirmPassword: undefined };
    let ok: boolean;
    if (oauthToken) {
      // OAuth 回跳注册：category=oauth + oauthToken 绑定第三方账号
      ok = await useRegisterStore.getState().registerByOAuth({ ...payload, oauthToken } as never);
    } else if (category === 'mobile') ok = await useRegisterStore.getState().registerByPhone(payload);
    else if (category === 'mail') ok = await useRegisterStore.getState().registerByEmail(payload);
    else ok = await useRegisterStore.getState().registerByPassword(payload);
    if (ok) {
      // 注册成功：已自动登录则直接进入系统；否则提示待激活（不静默返回登录页）
      if (api.tokenManager.getToken()) {
        message.success(t('注册成功'));
        useUserStore.getState().fetchUserInfo().catch(() => {});
        useUserStore.getState().fetchMenus().then((menus) => useMenuStore.getState().setFlatMenus(menus)).catch(() => {});
        navigate(redirect);
      } else {
        const account = values.mobile || values.email || values.username || '';
        setPendingActivation({ account });
        message.success(t('注册成功，请先激活账号'));
      }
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
        <Alert type="info" showIcon message={t('待激活账号：{{account}}', { account: pendingActivation.account || '—' })} />
        <Button type="primary" block size="large" onClick={() => navigate(`/activate?account=${encodeURIComponent(pendingActivation.account)}`)}>
          {t('去激活')}
        </Button>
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
              disabled={countdown > 0 || sending}
              onClick={() => void sendCode(category)}
            >
              {countdown > 0 ? `${countdown}s` : t('获取验证码')}
            </Button>
          </Space.Compact>
        </Form.Item>
      )}

      <Form.Item name="password" label={t('密码')} rules={[{ required: true, message: t('请输入密码') }, { min: 6, message: t('密码至少 6 位') }]}>
        <Input.Password placeholder={t('请输入密码')} autoComplete="new-password" />
      </Form.Item>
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
