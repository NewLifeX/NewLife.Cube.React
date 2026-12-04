/**
 * 忘记密码页（对齐 Vue 皮肤忘记密码流程，A-03）
 *
 * 流程：输入邮箱/手机号 → 按账号格式自动选择短信或邮件渠道发送验证码 →
 * 输入验证码 + 新密码 → 重置 → 跳登录（两步重置）。
 * 使用 @newlifex/cube/zustand 的 ForgotPassword store。
 */
import { useEffect, useMemo, useState } from 'react';
import { Alert, App, Button, Form, Input, Tag } from 'antd';
import { LockOutlined, MailOutlined, MobileOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import AuthLayout from '@/components/auth/AuthLayout';
import { createZustandForgotPasswordStore } from '@newlifex/cube/zustand';
import { api } from '@/api';
import { t } from '@/i18n';
import { detectAccountChannel } from '@/utils/accountChannel';

const useForgotStore = createZustandForgotPasswordStore(api);

export default function ForgotPasswordPage() {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  const navigate = useNavigate();
  const [step, setStep] = useState<'input' | 'reset'>('input');
  const [account, setAccount] = useState('');
  // 渠道由账号格式自动判定（A-03）；用户仍可手动切换以应对非标准账号
  const [override, setOverride] = useState<'mail' | 'sms' | null>(null);
  const accountValue = Form.useWatch('account', form) as string | undefined;
  const detected = useMemo(() => detectAccountChannel(accountValue ?? ''), [accountValue]);
  const channel: 'mail' | 'sms' = override ?? detected ?? 'mail';

  const sending = useForgotStore((s) => s.sending);
  const submitting = useForgotStore((s) => s.submitting);
  const countdown = useForgotStore((s) => s.countdown);
  const error = useForgotStore((s) => s.error);

  useEffect(() => {
    if (error) message.error(error);
  }, [error, message]);

  const handleSendCode = async () => {
    const values = await form.validateFields(['account']);
    const mode = override ?? detectAccountChannel(values.account);
    if (!mode) {
      message.error(t('请输入正确的邮箱或手机号'));
      return;
    }
    setAccount(values.account);
    const ok = await useForgotStore.getState().sendCode(values.account, mode);
    if (ok) {
      setStep('reset');
      message.success(t('验证码已发送'));
    }
  };

  const handleReset = async () => {
    const values = await form.validateFields();
    const ok = await useForgotStore
      .getState()
      .confirmReset({
        username: account,
        code: values.code,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
    if (ok) {
      message.success(t('密码重置成功，请重新登录'));
      navigate('/login');
    }
  };

  return (
    <AuthLayout
      brandTitle={t('魔方系统')}
      brandSubtitle={t('通过邮箱或手机验证码重置密码')}
      title={t('找回密码')}
      description={t('验证身份后设置新密码')}
      highlights={[
        { icon: <MailOutlined />, title: t('邮箱找回'), description: t('发送邮件验证码验证身份') },
        { icon: <MobileOutlined />, title: t('手机找回'), description: t('发送短信验证码验证身份') },
        { icon: <LockOutlined />, title: t('安全重置'), description: t('重置后使用新密码重新登录') },
      ]}
      footer="©2002-2026 NewLife"
    >
      <Form form={form} layout="vertical" requiredMark={false} onFinish={() => void (step === 'input' ? handleSendCode() : handleReset())}>
        {step === 'input' && (
          <>
            <Form.Item
              name="account"
              label={t('账号')}
              extra={
                detected ? (
                  <span className="cube-auth-channel-hint">
                    {t('已识别为{{channel}}', { channel: detected === 'mail' ? t('邮箱') : t('手机号') })}
                    <Tag color="blue" style={{ marginLeft: 6 }}>
                      {detected === 'mail' ? t('邮件找回') : t('短信找回')}
                    </Tag>
                  </span>
                ) : (
                  <span className="cube-auth-channel-hint">{t('支持邮箱或手机号，系统自动识别发送渠道')}</span>
                )
              }
              rules={[{ required: true, message: t('请输入') }]}
            >
              <Input size="large" placeholder={t('请输入邮箱或手机号')} autoComplete="username" />
            </Form.Item>
            <div className="cube-auth-channel-switch">
              <span>{t('发送渠道')}</span>
              <Button
                size="small"
                type={channel === 'mail' ? 'primary' : 'default'}
                onClick={() => setOverride('mail')}
                icon={<MailOutlined />}
              >
                {t('邮件')}
              </Button>
              <Button
                size="small"
                type={channel === 'sms' ? 'primary' : 'default'}
                onClick={() => setOverride('sms')}
                icon={<MobileOutlined />}
              >
                {t('短信')}
              </Button>
            </div>
            <Button type="primary" block size="large" htmlType="submit" loading={sending}>
              {countdown > 0 ? t('{{count}}s 后重发', { count: countdown }) : t('发送验证码')}
            </Button>
          </>
        )}

        {step === 'reset' && (
          <>
            <Alert type="info" showIcon message={t('验证码已发送至 {{account}}', { account })} style={{ marginBottom: 16 }} />
            <Form.Item name="code" label={t('验证码')} rules={[{ required: true, message: t('请输入验证码') }]}>
              <div className="cube-auth-captcha">
                <Input size="large" placeholder={t('验证码')} maxLength={6} />
                <Button
                  size="large"
                  disabled={countdown > 0 || sending}
                  onClick={() => void useForgotStore.getState().resendCode(account, channel)}
                >
                  {countdown > 0 ? `${countdown}s` : t('重发')}
                </Button>
              </div>
            </Form.Item>
            <Form.Item name="newPassword" label={t('新密码')} rules={[{ required: true, message: t('请输入新密码') }, { min: 6, message: t('密码至少 6 位') }]}>
              <Input.Password size="large" placeholder={t('请输入新密码')} autoComplete="new-password" />
            </Form.Item>
            <Form.Item
              name="confirmPassword"
              label={t('确认密码')}
              dependencies={['newPassword']}
              rules={[
                { required: true, message: t('请确认密码') },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                    return Promise.reject(new Error(t('两次输入的密码不一致')));
                  },
                }),
              ]}
            >
              <Input.Password size="large" placeholder={t('请再次输入新密码')} autoComplete="new-password" />
            </Form.Item>
            <Button type="primary" block size="large" htmlType="submit" loading={submitting}>
              {t('重置密码')}
            </Button>
          </>
        )}

        <div className="cube-auth-form-footer-link">
          <Button type="link" onClick={() => navigate('/login')}>
            {t('返回登录')}
          </Button>
        </div>
      </Form>
    </AuthLayout>
  );
}
