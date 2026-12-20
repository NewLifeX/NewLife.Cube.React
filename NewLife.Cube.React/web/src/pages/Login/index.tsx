/**
 * 登录页（对齐 Vue 皮肤 pages/LoginPage.vue + LoginForm.vue）
 *
 * 功能：
 * 1. 并行加载 /Cube/Site（品牌/语言/功能开关）与 /Auth/LoginConfig（登录能力），支持 ?tenant= 租户标识
 * 2. 密码登录自动 RSA-OAEP Challenge 加密（@newlifex/cube 内置）
 * 3. 图片验证码（login.captcha=true 时显示）
 * 4. MFA 二步验证（登录返回 mfa_required 时进入）
 * 5. 账号未激活时展示重发激活入口
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Checkbox, Form, Input, Segmented, Space, Spin, Tabs } from 'antd';
import type { InputRef } from 'antd';
import { AppstoreOutlined, LockOutlined, SafetyOutlined, ThunderboltOutlined, UserOutlined } from '@ant-design/icons';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AuthLayout from '@/components/auth/AuthLayout';
import { api } from '@/api';
import { useUserStore } from '@/stores/user';
import { getConfig } from '@/configure';
import { t } from '@/i18n';
import { useLoginConfig, useCaptcha } from '@/hooks/useLoginConfig';
import { useSiteConfig } from '@/hooks/useSiteConfig';
import { parsePasswordRules } from '@/utils/passwordRules';
import { resolveApiErrorMessage } from '@/utils/apiError';
import { normalizeAuthRedirect } from '@/utils/safeLink';
import LoginTenantTip from './LoginTenantTip';
import RegisterPanel from './RegisterPanel';
import type { LoginTenantConfig } from '@/types/loginTenant';
import { clearTenantHeader, setTenantHeader } from '@/api/tenantHeader';
import { applyLoginSession, getRememberLogin, setRememberLogin } from '@/utils/tokenRefresh';
import { MfaLoginLogic, type AuthCategory, type LoginResult } from '@newlifex/cube';

const useAuthStore = useUserStore;

/** 短信登录账号（中国大陆手机号） */
export const LOGIN_SMS_PATTERN = /^1[3-9]\d{9}$/;
/** 邮箱登录账号 */
export const LOGIN_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** 从登录响应消息中提取 MFA 令牌（消息形如 "mfa_required:xxx"） */
export function extractMfaToken(message?: string): string {
  if (!message) return '';
  const match = message.match(/mfa_required:\s*([^\s]+)/);
  return match?.[1]?.trim() || '';
}

/**
 * 解析登录响应/异常中的 MFA 挑战
 *
 * 兼容三种后端契约：`data.mfaToken`、业务码 `449`、旧消息 `mfa_required:<token>`；
 * 传入 ApiError 时读取其 `response` 信封，因此真实拦截器把 449 作为异常抛出时仍可进入二步验证。
 *
 * @param value 登录的 resolved 响应或 rejected ApiError（含 response 信封的对象）
 * @returns 是否需要 MFA 以及提取到的令牌
 */
export function parseLoginMfa(value: unknown): { required: boolean; token: string } {
  if (!value || typeof value !== 'object') return { required: false, token: '' };
  const outer = value as Record<string, unknown>;
  const envelope =
    outer.response && typeof outer.response === 'object'
      ? (outer.response as Record<string, unknown>)
      : outer;
  const data =
    envelope.data && typeof envelope.data === 'object'
      ? (envelope.data as Record<string, unknown>)
      : undefined;
  const rawToken = data?.mfaToken ?? data?.MfaToken;
  const message =
    typeof envelope.message === 'string'
      ? envelope.message
      : value instanceof Error
        ? value.message
        : '';
  const token =
    (typeof rawToken === 'string' ? rawToken.trim() : '') || extractMfaToken(message);
  const rawCode = envelope.code ?? outer.code;
  const code = typeof rawCode === 'number' ? rawCode : Number(rawCode);
  return {
    required: code === 449 || !!token || message.includes('mfa_required:'),
    token,
  };
}

/** 判断验证码登录账号格式（发送验证码与提交登录共用） */
export function isValidLoginAccount(mode: 'sms' | 'mail', account: string): boolean {
  const value = account.trim();
  if (!value) return false;
  return mode === 'sms' ? LOGIN_SMS_PATTERN.test(value) : LOGIN_EMAIL_PATTERN.test(value);
}

export default function LoginPage() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const passwordRef = useRef<InputRef>(null);
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // 登录链接可用 ?tenant={id|code|name} 指定租户，透传给站点配置与登录能力接口
  const tenant = params.get('tenant') || undefined;
  const { config, loading, error: configError } = useLoginConfig(tenant);
  // 站点品牌（名称/Logo/背景/版权/登录提示）由匿名接口 /Cube/Site 提供，失败时回退内置品牌
  const { config: siteConfig } = useSiteConfig(tenant);

  // 登录阶段的租户标识要进请求头：后端优先读 Cookie，但首次登录还没有 Cookie，
  // 不带该头会让普通用户被判成「没有有效租户」而登录失败
  useEffect(() => {
    setTenantHeader(tenant);
  }, [tenant]);
  // 登录本身或发送验证码需要图形验证码时加载；配置异步加载完成后自动首次拉取
  const captchaEnabled = !!(config?.login?.captcha || config?.login?.sendCode);
  const { captcha, refresh } = useCaptcha(captchaEnabled);
  const { redirectKey } = getConfig().auth;
  const tokenRefreshEnabled = getConfig().auth.tokenRefresh?.enabled === true;

  const redirect = normalizeAuthRedirect(params.get(redirectKey) || params.get('redirect') || '/');

  // 登录页切换租户：只重载登录配置（此时还没登录，不调用切换接口），
  // 与 Vue 的 LoginPage 一致——改写 ?tenant= 并让 useLoginConfig/siteConfig 重新拉取
  const handleTenantSwitch = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('tenant', value);
    navigate({ search: next.toString() }, { replace: true });
  };
  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [mode, setMode] = useState<'password' | 'sms' | 'mail'>('password');
  const [submitting, setSubmitting] = useState(false);
  const [mfaToken, setMfaToken] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  // 发码请求防重与竞态保护：切换登录方式后旧请求的结果不再回写当前界面
  const [codeSending, setCodeSending] = useState(false);
  const codeSendingRef = useRef(false);
  const sendSeqRef = useRef(0);
  // MFA 二步验证逻辑由共享包承载（请求、令牌持久化、错误状态）
  const mfaLogicRef = useRef<MfaLoginLogic | null>(null);
  const mfaSessionRef = useRef<{ remember: boolean; username: string }>({
    remember: false,
    username: '',
  });
  const [activation, setActivation] = useState<Partial<LoginResult> | null>(null);

  const loginCfg = config?.login;
  const registerCfg = config?.register;
  const security = config?.security;

  const showPassword = loginCfg?.password !== false;
  const showSms = !!loginCfg?.sms;
  const showMail = !!loginCfg?.mail;
  const showCaptcha = !!loginCfg?.captcha;
  const showSendCaptcha = !!loginCfg?.sendCode;
  const showRegister = !!registerCfg?.enabled;
  const oauthProviders = config?.oauth ?? [];
  const systemName = siteConfig?.name || getConfig().base.title;
  const logoSrc = siteConfig?.logo || '';

  // 密码规则（security.passwordStrength 驱动）
  const passwordRules = useMemo(() => {
    const password = form.getFieldValue('password') as string | undefined;
    if (!password) return [];
    return parsePasswordRules(security?.passwordStrength).map((r) => ({ ...r, satisfied: r.test(password) }));
  }, [form, security?.passwordStrength]);

  // 自动跳转：密码禁用且仅一个 OAuth 时
  useEffect(() => {
    if (!config) return;
    if (showPassword === false && oauthProviders.length === 1) {
      handleOAuth(oauthProviders[0].name);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config]);

  const buildOAuthUrl = (name: string, redirectUri: string) =>
    `/Sso/Login/${name}?source=front-end&redirect_uri=${encodeURIComponent(redirectUri)}`;

  const handleOAuth = (name: string) => {
    const redirectUri = `${window.location.origin}${redirect}`;
    window.location.href = buildOAuthUrl(name, redirectUri);
  };

  const afterLogin = () => {
    message.success(t('登录成功'));
    navigate(redirect, { replace: true });
  };

  /** 进入 MFA 二步验证面板（resolved 响应与 rejected ApiError 共用） */
  const enterMfa = (token: string) => {
    mfaLogicRef.current = new MfaLoginLogic(api, token, (partial) => {
      setMfaSubmitting((prev) => partial.verifying ?? prev);
    });
    setMfaCode('');
    setMfaToken(token);
    setMfaRequired(true);
    setMfaSubmitting(false);
    setActivation(null);
  };

  const resetMfa = () => {
    mfaLogicRef.current = null;
    setMfaToken('');
    setMfaRequired(false);
    setMfaCode('');
    setMfaSubmitting(false);
  };

  /** 切换短信/邮箱/密码登录方式：清空验证码、图形码与 MFA，并丢弃旧发码请求的回写 */
  const handleModeChange = (next: 'password' | 'sms' | 'mail') => {
    if (next === mode) return;
    sendSeqRef.current += 1;
    codeSendingRef.current = false;
    setCodeSending(false);
    setMode(next);
    form.setFieldsValue({ code: undefined, captchaCode: undefined });
    form.setFields([
      { name: 'code', errors: [] },
      { name: 'captchaCode', errors: [] },
    ]);
    resetMfa();
    if (captchaEnabled) void refresh();
  };

  /** 发送短信/邮箱登录验证码：校验账号与图形码，防重提交，并给出成功/失败反馈 */
  const handleSendLoginCode = async () => {
    if (mode === 'password' || codeSendingRef.current) return;
    let values: Record<string, unknown>;
    try {
      values = await form.validateFields(['username']);
    } catch {
      return;
    }
    const account = String(values.username ?? '').trim();
    if (!isValidLoginAccount(mode, account)) {
      form.setFields([
        { name: 'username', errors: [mode === 'sms' ? t('手机号格式不正确') : t('邮箱格式不正确')] },
      ]);
      return;
    }
    const needsGraphCaptcha = showCaptcha || showSendCaptcha;
    const captchaCode = String(form.getFieldValue('captchaCode') ?? '').trim();
    if (needsGraphCaptcha) {
      if (!captcha) {
        void refresh();
        message.warning('图形验证码已刷新，请重新输入');
        return;
      }
      if (!captchaCode) {
        const tip = t('请输入图形验证码');
        form.setFields([{ name: 'captchaCode', errors: [tip] }]);
        message.warning(tip);
        return;
      }
    }

    const seq = sendSeqRef.current + 1;
    sendSeqRef.current = seq;
    codeSendingRef.current = true;
    setCodeSending(true);
    const refreshCaptcha = () => {
      // 使用 setFields 同时写入空值与清除错误，保证受控输入立即回显为空
      form.setFields([{ name: 'captchaCode', value: '', errors: [] }]);
      if (captchaEnabled) void refresh();
    };
    try {
      const res = await api.user.sendCode({
        channel: mode === 'sms' ? 'Sms' : 'Mail',
        username: account,
        action: 'login',
        ...(needsGraphCaptcha ? { captchaId: captcha?.captchaId, captchaCode } : {}),
      });
      if (seq !== sendSeqRef.current) return;
      if (res && typeof res.code === 'number' && res.code !== 0) {
        message.error(res.message || t('发送失败'));
        refreshCaptcha();
        return;
      }
      message.success(t('验证码已发送'));
      refreshCaptcha();
    } catch (err) {
      if (seq !== sendSeqRef.current) return;
      message.error(resolveApiErrorMessage(err, t('发送失败')));
      refreshCaptcha();
    } finally {
      if (seq === sendSeqRef.current) {
        codeSendingRef.current = false;
        setCodeSending(false);
      }
    }
  };

  const handleLogin = async () => {
    let values: Record<string, unknown>;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    setSubmitting(true);
    let loginUserName = '';
    let loginRemember = false;
    try {
      const captchaId = showCaptcha ? captcha?.captchaId : undefined;
      const captchaCode = showCaptcha ? (values.captchaCode as string) : undefined;

      loginUserName = String(values.username ?? '').trim();
      loginRemember = tokenRefreshEnabled && !!values.remember;
      // 记住我偏好先落本机；成功后由 store 保存刷新令牌与会话资格
      setRememberLogin(loginRemember);
      const res =
        mode === 'password'
          ? await useAuthStore.getState().login(loginUserName, String(values.password ?? ''), captchaId, captchaCode, loginRemember)
          : await useAuthStore.getState().loginByCode(loginUserName, String(values.code ?? '').trim(), (mode === 'sms' ? 'mobile' : 'mail') as AuthCategory, captchaId, captchaCode);

      const data = res.data as LoginResult | undefined;

      // MFA 二步验证：data.mfaToken / code=449 / 旧 message 统一处理
      const pending = parseLoginMfa(res);
      if (pending.required) {
        mfaSessionRef.current = { remember: loginRemember, username: loginUserName };
        enterMfa(pending.token);
        return;
      }

      // 账号未激活（结构化字段，不依赖服务端消息文案，兼容多语言）
      if (data?.pendingActivation) {
        setActivation(data ?? { pendingActivation: true, channels: [], targets: [] });
        message.warning(t('账号尚未激活，请先激活'));
        return;
      }
      if (data?.accessToken) {
        // 登录已成功，后端会写租户 Cookie，之后以 Cookie 为准；清掉登录阶段的请求头，
        // 避免残留的 X-Tenant 在 Cookie 被清后变成事实上的租户选择
        clearTenantHeader();
        afterLogin();
      } else {
        message.error(res.message || t('登录失败，请检查用户名和密码'));
      }
    } catch (err) {
      // 共享 API 拦截器对非零业务码（含 449）抛 ApiError，MFA 挑战需从 response 信封中恢复
      const pending = parseLoginMfa(err);
      if (pending.required) {
        mfaSessionRef.current = { remember: loginRemember, username: loginUserName };
        enterMfa(pending.token);
        return;
      }
      if (captchaEnabled) void refresh();
      message.error(resolveApiErrorMessage(err, t('网络错误，请稍后重试')));
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaVerify = async () => {
    const logic = mfaLogicRef.current;
    const code = mfaCode.trim();
    if (!code) {
      message.warning(t('请输入验证码'));
      return;
    }
    if (!logic) return;
    setMfaSubmitting(true);
    try {
      const result = await logic.verify(code);
      if (result?.accessToken) {
        applyLoginSession(result, mfaSessionRef.current.remember, mfaSessionRef.current.username);
        clearTenantHeader();
        afterLogin();
      } else {
        message.error(logic.state.error || t('验证码错误'));
      }
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('验证码错误')));
    } finally {
      setMfaSubmitting(false);
    }
  };

  const handleResend = async (channel: string, account: string) => {
    try {
      const res = await api.user.sendActivateCode(channel === 'sms' ? 'Sms' : 'Mail', account);
      if (res && typeof res.code === 'number' && res.code !== 0) {
        message.error(res.message || t('发送失败'));
        return;
      }
      message.success(t('已发送至 {{target}}', { target: res.data?.target ?? account }));
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('发送失败')));
    }
  };

  if (loading) {
    return (
      <div className="cube-fullscreen-center">
        <Spin size="large" />
      </div>
    );
  }

  return (
    <AuthLayout
      title={t('登录')}
      description={t('登录后即可访问管理后台')}
      brandTitle={systemName}
      brandSubtitle={siteConfig?.loginTip || t('魔方快速开发平台')}
      logo={logoSrc ? <img src={logoSrc} alt={systemName} className="cube-auth-brand-logo" /> : undefined}
      background={siteConfig?.loginBackground}
      highlights={[
        { icon: <SafetyOutlined />, title: t('统一认证入口'), description: t('密码 / 短信 / 邮箱 / 第三方，安全策略内置') },
        { icon: <AppstoreOutlined />, title: t('权限菜单驱动'), description: t('登录后按角色自动生成管理导航') },
        { icon: <ThunderboltOutlined />, title: t('字段元数据驱动'), description: t('列表与表单由后端字段配置动态渲染') },
      ]}
      copyright={siteConfig?.copyright}
    >
      {configError && <Alert type="error" message={configError} />}

      {activation ? (
        <div className="cube-auth-status-list">
          <Alert
            type="warning"
            showIcon
            message={t('账号未激活')}
            description={t('请通过邮箱或手机验证激活账号后登录。')}
          />
          {(activation.targets ?? []).map((target, i) => {
            const rawChannel = (activation.channels ?? [])[i];
            const channel = rawChannel
              ? String(rawChannel).toLowerCase() === 'sms' ? 'sms' : 'mail'
              : /^1[3-9]\d{9}$/.test(String(target)) ? 'sms' : 'mail';
            return (
              <div key={i} className="cube-auth-status-item">
                <span>{target}</span>
                <Button size="small" onClick={() => void handleResend(channel, target)}>
                  {t('重新发送')}
                </Button>
              </div>
            );
          })}
          <Button block onClick={() => setActivation(null)}>
            {t('返回登录')}
          </Button>
        </div>
      ) : mfaRequired || mfaToken ? (
        <div style={{ display: 'grid', gap: 16 }}>
          <Alert type="info" showIcon message={t('双重验证')} description={t('请输入身份验证器应用中的 6 位动态验证码。')} />
          <Input
            size="large"
            placeholder={t('6 位动态验证码')}
            maxLength={6}
            value={mfaCode}
            onChange={(e) => setMfaCode(e.target.value)}
            onPressEnter={() => void handleMfaVerify()}
          />
          <Button type="primary" block size="large" loading={mfaSubmitting} onClick={() => void handleMfaVerify()}>
            {t('验证')}
          </Button>
          <Button type="link" block onClick={resetMfa}>
            {t('返回登录')}
          </Button>
        </div>
      ) : (
        <>
          {/* 多租户：登录前明确告知正在登录哪个租户，并可在登录页换租户 */}
          <LoginTenantTip
            config={config as (LoginTenantConfig & typeof config) | null}
            tenant={tenant}
            onSwitch={handleTenantSwitch}
          />
          <Tabs
          className="cube-auth-tabs"
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as 'login' | 'register')}
          centered
          items={[
            {
              key: 'login',
              label: t('登录'),
              children: (
                <Form
                  form={form}
                  layout="vertical"
                  requiredMark={false}
                  initialValues={{
                    username: params.get('username') ?? '',
                    remember: tokenRefreshEnabled && getRememberLogin(),
                  }}
                  onFinish={() => void handleLogin()}
                >
                  {/* 登录方式切换 */}
                  {(showSms || showMail) && (
                    <Segmented
                      className="cube-auth-segment"
                      value={mode}
                      onChange={(v) => handleModeChange(v as 'password' | 'sms' | 'mail')}
                      options={[
                        ...(showPassword ? [{ label: t('密码登录'), value: 'password' as const }] : []),
                        ...(showSms ? [{ label: t('短信登录'), value: 'sms' as const }] : []),
                        ...(showMail ? [{ label: t('邮箱登录'), value: 'mail' as const }] : []),
                      ]}
                    />
                  )}

                  <Form.Item
                    name="username"
                    label={mode === 'password' ? t('用户名') : mode === 'sms' ? t('手机号') : t('邮箱')}
                    rules={
                      mode === 'password'
                        ? [{ required: true, message: t('请输入') }]
                        : [
                            {
                              required: true,
                              message: mode === 'sms' ? t('请输入手机号') : t('请输入邮箱'),
                            },
                            {
                              validator: (_, value) => {
                                if (!value) return Promise.resolve();
                                return isValidLoginAccount(mode, String(value))
                                  ? Promise.resolve()
                                  : Promise.reject(
                                      new Error(mode === 'sms' ? t('手机号格式不正确') : t('邮箱格式不正确')),
                                    );
                              },
                            },
                          ]
                    }
                  >
                    <Input
                      size="large"
                      prefix={<UserOutlined />}
                      placeholder={mode === 'password' ? t('用户名 / 邮箱 / 手机号') : mode === 'sms' ? t('手机号') : t('邮箱')}
                      autoComplete="username"
                      onPressEnter={(e) => {
                        // 密码登录时用户名框 Enter 不提交（密码为空），焦点跳密码框；验证码登录允许原生提交
                        if (mode === 'password') {
                          e.preventDefault();
                          passwordRef.current?.focus();
                        }
                      }}
                    />
                  </Form.Item>

                  {mode === 'password' ? (
                    <Form.Item name="password" label={t('密码')} rules={[{ required: true, message: t('请输入密码') }]}>
                      <Input.Password
                        ref={passwordRef}
                        size="large"
                        prefix={<LockOutlined />}
                        placeholder={t('请输入密码')}
                        autoComplete="current-password"
                        onChange={() => form.validateFields(['password']).catch(() => {})}
                      />
                    </Form.Item>
                  ) : (
                    <Form.Item name="code" label={t('验证码')} rules={[{ required: true, message: t('请输入验证码') }]}>
                      <Space.Compact style={{ width: '100%' }}>
                        <Input
                          size="large"
                          placeholder={t('验证码')}
                          autoComplete="one-time-code"
                          maxLength={6}
                        />
                        <Button
                          size="large"
                          loading={codeSending}
                          disabled={codeSending}
                          onClick={() => void handleSendLoginCode()}
                        >
                          {codeSending ? '发送中…' : t('发送验证码')}
                        </Button>
                      </Space.Compact>
                    </Form.Item>
                  )}

                  {/* 密码强度提示 */}
                  {mode === 'password' && passwordRules.length > 0 && (
                    <div className="cube-auth-password-rules">
                      {passwordRules.map((r, i) => (
                        <div key={i} className={r.satisfied ? 'cube-auth-password-rule-ok' : ''}>
                          {r.satisfied ? '✓' : '○'} {r.label}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 图形验证码 */}
                  {captchaEnabled && (
                    <Form.Item
                      name="captchaCode"
                      label={t('图形验证码')}
                      rules={showCaptcha ? [{ required: true, message: t('请输入图形验证码') }] : []}
                    >
                      {/* Input 必须是 Form.Item 的直接子控件，清空/回写图形码才能受控生效 */}
                      <Input size="large" placeholder={t('图形验证码')} />
                    </Form.Item>
                  )}
                  {captchaEnabled && captcha?.image && (
                    <div style={{ marginTop: -12, marginBottom: 16 }}>
                      <img
                        src={`data:image/svg+xml;utf8,${encodeURIComponent(captcha.image)}`}
                        onClick={refresh}
                        className="cube-auth-captcha-image"
                        alt="captcha"
                        title={t('点击刷新')}
                      />
                    </div>
                  )}

                  {/* 保存密码（记住登录状态）：后端按 remember 把令牌有效期延长到 365 天，重开系统免登录 */}
                  {tokenRefreshEnabled && (
                    <Form.Item name="remember" valuePropName="checked" className="cube-auth-remember">
                      <Checkbox>{t('保存密码')}</Checkbox>
                    </Form.Item>
                  )}

                  <Button type="primary" block size="large" htmlType="submit" loading={submitting}>
                    {t('登录')}
                  </Button>

                  <div className="cube-auth-inline-actions">
                    {showRegister ? (
                      <Button type="link" size="small" onClick={() => setActiveTab('register')}>
                        {t('注册账号')}
                      </Button>
                    ) : (
                      <span />
                    )}
                    <Button type="link" size="small" onClick={() => navigate('/forgot-password')}>
                      {t('忘记密码')}
                    </Button>
                  </div>
                </Form>
              ),
            },
            ...(showRegister
              ? [
                  {
                    key: 'register',
                    label: t('注册'),
                    children: <RegisterPanel config={config!} onBack={() => setActiveTab('login')} />,
                  },
                ]
              : []),
          ]}
          />
        </>
      )}

      {/* OAuth / SSO 单点登录（A-06 / A-07）：已绑定直接登录，未绑定由后端引导注册 */}
      {!mfaRequired && !mfaToken && !activation && oauthProviders.length > 0 && (
        <div className="cube-auth-provider-section">
          <div className="cube-auth-provider-title">
            <span>{t('第三方登录')}</span>
          </div>
          <div className="cube-auth-provider-grid">
            {oauthProviders.map((p) => (
              <Button key={p.name} className="cube-auth-provider-button" onClick={() => handleOAuth(p.name)}>
                {p.logo ? <img src={p.logo} alt={p.name} /> : null}
                {p.nickName || p.name}
              </Button>
            ))}
          </div>
          <div className="cube-auth-provider-hint">{t('支持 OAuth2 / OIDC 单点登录')}</div>
        </div>
      )}
    </AuthLayout>
  );
}
