/**
 * 个人中心（/profile）
 *
 * 对齐 MVC 用户中心（/Admin/User/Info）：
 * - 用户卡：大头像 + 昵称 + 角色 + 在线状态
 * - 基础信息（可编辑）：头像上传 + 昵称/性别/生日/邮箱/手机，保存走 POST /Admin/User/Info
 * - 第三方授权：GET /Admin/User/Binds 展示绑定列表，/Sso/Bind|UnBind 绑定/解绑
 * - 账号操作：安全中心 / 退出登录
 */
import { useEffect, useState } from 'react';
import {
  App,
  Avatar,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  Select,
  Space,
  Tag,
  Upload,
} from 'antd';
import {
  DisconnectOutlined,
  CloudDownloadOutlined,
  LinkOutlined,
  LogoutOutlined,
  SafetyOutlined,
  UploadOutlined,
  UserOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { useNavigate } from 'react-router-dom';
import { api } from '@/api';
import { getCurrentLanguage, t } from '@/i18n';
import { useUserStore, logoutAndRedirect } from '@/stores/user';
import { useDashboard } from '@/hooks/useDashboard';
import { normalizeRoles, type BindsResult, type UserInfo } from '@newlifex/cube';
import PageHeader from '@/components/PageHeader';
import TenantSummary from './TenantSummary';
import { saveBlob } from '@/api/admin';
import { resolveApiErrorMessage } from '@/utils/apiError';

/** 性别枚举（对齐 XCode SexKinds：0 未知 / 1 男 / 2 女，标签按当前语言生成） */
const sexOptions = () => [
  { value: 0, label: t('未知') },
  { value: 1, label: t('男') },
  { value: 2, label: t('女') },
];

/** 第三方平台显示名兜底 */
function platformName(item: { name?: string; nickName?: string }): string {
  return item.nickName || item.name || t('第三方');
}

/** 官方个人数据导出地址（实体客户端自动补 /api 前缀，仅本人可下载） */
export const PERSONAL_DATA_EXPORT_URL = '/Admin/User/ExportData';
/** 个人数据下载文件名 */
export const PERSONAL_DATA_FILE_NAME = 'personal-data.json';

/**
 * 识别 200 响应中伪装成 JSON 文件的业务错误信封；官方导出文件是 JSON 个人数据，不含顶层 code 错误码。
 *
 * @param blob 后端返回的二进制 Blob
 * @returns 业务错误消息；正常文件或空文件返回空串
 */
async function readExportEnvelopeError(blob: Blob): Promise<string> {
  const type = typeof blob.type === 'string' ? blob.type.toLowerCase() : '';
  if (!type.includes('json')) return '';
  let body: unknown;
  try {
    body = JSON.parse(await blob.text());
  } catch {
    return '';
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return '';
  const record = body as Record<string, unknown>;
  const rawCode = record.code;
  const numericCode = typeof rawCode === 'number' ? rawCode : typeof rawCode === 'string' && rawCode.trim() ? Number(rawCode) : NaN;
  if (!Number.isNaN(numericCode) && numericCode !== 0 && numericCode !== 200) {
    return typeof record.message === 'string' && record.message ? record.message : '';
  }
  if (record.success === false) {
    return typeof record.message === 'string' && record.message ? record.message : '';
  }
  return '';
}

export default function ProfilePage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const userInfo = useUserStore((s) => s.userInfo);
  const { data: wb } = useDashboard();
  const [form] = Form.useForm();

  // 当前用户详细资料（GET /Admin/User/Info，含验证状态/生日）
  const [profile, setProfile] = useState<UserInfo | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // 第三方授权
  const [binds, setBinds] = useState<BindsResult | null>(null);
  const [unbinding, setUnbinding] = useState<string | null>(null);
  // 数据导出（K-04/P2）：官方个人数据文件下载中
  const [exporting, setExporting] = useState(false);

  // 用户卡数据：工作台接口优先，降级 userInfo / profile
  const user = wb?.user;
  const wbProfile = wb?.profile;
  const displayName = user?.displayName || userInfo?.displayName || userInfo?.name || t('用户');
  const userName = user?.name || userInfo?.name || '—';
  const roles = normalizeRoles(user?.roles).join(' / ') || userInfo?.roleName || t('用户');
  const online = wbProfile?.online;
  const avatar = profile?.avatar || userInfo?.avatar;

  // 加载资料 + 第三方绑定
  useEffect(() => {
    api.user
      .profile()
      .then((res) => {
        setProfile(res.data ?? null);
        // 后端未填生日时返回 0001-01-01（dayjs 会解析出 1901），按未填处理，保持占位提示
        const birthday = res.data?.birthday && !/^0001-01-01/.test(res.data.birthday) ? dayjs(res.data.birthday) : null;
        form.setFieldsValue({
          displayName: res.data?.displayName,
          sex: res.data?.sex,
          birthday,
          mail: res.data?.mail,
          mobile: res.data?.mobile,
        });
      })
      .catch(() => {});
    api.user
      .binds()
      .then((res) => setBinds(res.data ?? null))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** 保存基础信息：POST /Admin/User/Info */
  const handleSave = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      // 后端模型校验要求携带 名称(name)/更新者(updateUser) 字段，一并提交
      const userName = profile?.name || userInfo?.name || '';
      const data: Record<string, unknown> = {
        id: profile?.id ?? userInfo?.id,
        name: userName,
        displayName: values.displayName,
        updateUser: values.displayName || userName,
      };
      if (values.sex !== undefined) data.sex = values.sex;
      if (values.birthday) data.birthday = values.birthday.format('YYYY-MM-DDTHH:mm:ss');
      if (values.mail) data.mail = values.mail;
      if (values.mobile) data.mobile = values.mobile;
      if (avatar) data.avatar = avatar;

      await api.user.updateProfile(data);
      message.success(t('保存成功'));
      // 刷新本地用户信息（顶栏昵称/头像即时更新）
      void useUserStore.getState().fetchUserInfo();
      void api.user
        .profile()
        .then((res) => setProfile(res.data ?? null))
        .catch(() => {});
    } catch (err) {
      // 字段级/业务错误已由全局拦截提示，这里兜底
      message.error((err as Error)?.message || t('保存失败'));
    } finally {
      setSaving(false);
    }
  };

  /** 头像上传：POST /Admin/User/attachments → filePath 回填 avatar，随保存提交 */
  const handleAvatarUpload = async (file: File) => {
    setUploading(true);
    try {
      const res = await api.page.uploadFile('/Admin/User', file, { id: profile?.id ?? userInfo?.id });
      const filePath = (res.data as { filePath?: string } | undefined)?.filePath;
      if (filePath) {
        setProfile((p) => (p ? { ...p, avatar: filePath } : p));
        message.success(t('头像已上传，点击保存生效'));
      } else {
        message.error(t('上传失败：未返回文件路径'));
      }
    } catch (err) {
      message.error((err as Error)?.message || t('上传失败'));
    } finally {
      setUploading(false);
    }
    return false; // 阻止自动上传
  };

  /** 解绑第三方 */
  const handleUnbind = (item: { name?: string; nickName?: string }) => {
    const name = item.name || '';
    const label = platformName(item);
    modal.confirm({
      title: t('取消绑定'),
      content: t('确定取消绑定「{{label}}」吗？取消后需重新授权才能登录。', { label }),
      okText: t('取消绑定'),
      okButtonProps: { danger: true },
      cancelText: t('取消'),
      onOk: async () => {
        setUnbinding(name);
        try {
          await api.user.unbind(name);
          message.success(t('已取消绑定'));
          const res = await api.user.binds();
          setBinds(res.data ?? null);
        } catch (err) {
          message.error((err as Error)?.message || t('解绑失败'));
        } finally {
          setUnbinding(null);
        }
      },
    });
  };

  /** 绑定第三方：新窗口走 /Sso/Bind/{name} OAuth 授权流，返回后刷新列表 */
  const handleBind = (item: { name?: string; nickName?: string }) => {
    const name = item.name || '';
    // 服务端页面按 lang 参数/文化 Cookie 选择语言，显式携带当前语言避免回退到浏览器语言
    const lang = encodeURIComponent(getCurrentLanguage());
    window.open(`${window.location.origin}/Sso/Bind/${name}?lang=${lang}`, '_blank', 'noopener');
  };

  /**
   * 导出本人完整个人数据（K-04/P2）
   *
   * 调用官方 `/Admin/User/ExportData` 并请求 blob，使用与全局客户端相同的 Authorization 头，
   * 不把令牌写进 URL；后端返回的 JSON 文件直接原样保存，业务错误信封/空文件统一提示。
   */
  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const res = await api.client.get(PERSONAL_DATA_EXPORT_URL, { responseType: 'blob' });
      const blob = res?.data as Blob | undefined;
      if (!(blob instanceof Blob) || blob.size === 0) {
        throw new Error('导出文件为空');
      }
      const envelopeError = await readExportEnvelopeError(blob);
      if (envelopeError) throw new Error(envelopeError);
      saveBlob(blob, PERSONAL_DATA_FILE_NAME);
      message.success(t('导出成功'));
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('导出失败')));
    } finally {
      setExporting(false);
    }
  };

  const connects = binds?.connects ?? [];
  const platforms = binds?.oAuthItems ?? [];

  return (
    <div style={{ maxWidth: 880, margin: '0 auto' }}>
      <PageHeader title={t('个人中心')} />
      {/* 用户卡：大头像 + 昵称 + 角色 + 在线状态 + 登录统计 */}
      <Card style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
          <Avatar size={72} src={avatar} icon={<UserOutlined />} />
          <div style={{ minWidth: 0 }}>
            <Space size={8}>
              <span style={{ fontSize: 20, fontWeight: 600 }}>{displayName}</span>
              {online !== undefined && (
                <Tag color={online ? 'success' : 'default'}>{online ? t('在线') : t('离线')}</Tag>
              )}
            </Space>
            <div style={{ marginTop: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
              <Tag color="blue">{roles}</Tag>
              <span style={{ color: 'var(--cube-text-muted)' }}>{userName}</span>
            </div>
          </div>
        </div>
        {/* 登录统计（对齐 MVC 用户卡：登录次数/最近登录/登录IP/注册时间） */}
        <div
          style={{
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid var(--cube-border-soft)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
            gap: 12,
          }}
        >
          {[
            { label: t('登录次数'), value: profile?.logins ?? userInfo?.logins },
            { label: t('最近登录'), value: profile?.lastLogin ?? userInfo?.lastLogin },
            { label: t('登录 IP'), value: profile?.lastLoginIP ?? userInfo?.lastLoginIP },
            { label: t('注册时间'), value: profile?.registerTime },
          ].map((item) => (
            <div key={item.label}>
              <div style={{ color: 'var(--cube-text-muted)', fontSize: 12 }}>{item.label}</div>
              <div style={{ marginTop: 2, fontSize: 14, fontWeight: 600, color: 'var(--cube-text)' }}>
                {item.value ? String(item.value) : '—'}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* 我的租户摘要：展示当前租户与全部加入租户（含停用/不可切换项） */}
      <TenantSummary enabled={!!userInfo?.enableTenant} />

      {/* 基础信息：可编辑（对齐 MVC Info 编辑表单） */}
      <Card title={t('基础信息')} style={{ marginBottom: 16 }}>
        <Form form={form} layout="vertical" style={{ maxWidth: 520 }} onFinish={handleSave}>
          {/* 头像上传 */}
          <Form.Item label={t('头像')}>
            <Space size={16} align="center">
              <Avatar size={56} src={avatar} icon={<UserOutlined />} />
              <Upload
                accept="image/*"
                showUploadList={false}
                beforeUpload={(file) => {
                  void handleAvatarUpload(file as unknown as File);
                  return false;
                }}
              >
                <Button icon={<UploadOutlined />} loading={uploading}>
                  {t('上传头像')}
                </Button>
              </Upload>
            </Space>
          </Form.Item>

          <Form.Item label={t('昵称')} name="displayName" rules={[{ required: true, message: t('请输入昵称') }]}>
            <Input maxLength={20} placeholder={t('请输入昵称')} />
          </Form.Item>

          <Form.Item label={t('性别')} name="sex">
            <Select options={sexOptions()} placeholder={t('请选择性别')} />
          </Form.Item>

          <Form.Item label={t('生日')} name="birthday">
            <DatePicker style={{ width: '100%' }} placeholder={t('请选择生日')} />
          </Form.Item>

          <Form.Item
            label={t('邮箱')}
            name="mail"
            rules={[{ type: 'email', message: t('邮箱格式不正确') }]}
            extra={profile?.mailVerified ? <Tag color="success">{t('已验证')}</Tag> : <Tag color="warning">{t('未验证')}</Tag>}
          >
            <Input placeholder={t('请输入邮箱')} />
          </Form.Item>

          <Form.Item
            label={t('手机')}
            name="mobile"
            extra={profile?.mobileVerified ? <Tag color="success">{t('已验证')}</Tag> : <Tag color="warning">{t('未验证')}</Tag>}
          >
            <Input placeholder={t('请输入手机号')} />
          </Form.Item>

          <Button type="primary" htmlType="submit" loading={saving}>
            {t('保存')}
          </Button>
        </Form>
      </Card>

      {/* 第三方授权（对齐 MVC Binds 页） */}
      <Card title={t('第三方授权')} style={{ marginBottom: 16 }}>
        {platforms.length === 0 ? (
          <div style={{ color: 'var(--cube-text-muted)' }}>{t('未配置第三方登录平台')}</div>
        ) : (
          <div style={{ display: 'grid', gap: 12 }}>
            {platforms.map((item) => {
              const name = item.name || '';
              const uc = connects.find((c) => c.provider?.toLowerCase() === name.toLowerCase() && c.enable);
              const label = platformName(item);
              return (
                <div
                  key={name}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid var(--cube-border-soft)',
                    background: 'var(--cube-surface-muted)',
                  }}
                >
                  <Avatar size={32} src={item.logo} icon={<LinkOutlined />} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{label}</div>
                    {uc ? (
                      <div style={{ color: 'var(--cube-text-muted)', fontSize: 12 }}>
                        {uc.nickName || uc.provider}
                        {uc.createTime ? ' · ' + t('绑定于 {{date}}', { date: String(uc.createTime).slice(0, 10) }) : ''}
                      </div>
                    ) : (
                      <div style={{ color: 'var(--cube-text-muted)', fontSize: 12 }}>{t('未绑定')}</div>
                    )}
                  </div>
                  {uc ? (
                    <Button
                      size="small"
                      danger
                      icon={<DisconnectOutlined />}
                      loading={unbinding === name}
                      onClick={() => handleUnbind(item)}
                    >
                      {t('取消绑定')}
                    </Button>
                  ) : (
                    <Button size="small" type="primary" icon={<LinkOutlined />} onClick={() => handleBind(item)}>
                      {t('绑定')}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div style={{ marginTop: 12, color: 'var(--cube-text-muted)', fontSize: 12 }}>
          {t('绑定第三方平台后，可直接使用第三方账号一键登录；取消绑定后需重新授权。')}
        </div>
      </Card>

      {/* 账号操作：安全中心 / 退出登录 */}
      <Card title={t('账号操作')}>
        <Space wrap>
          <Button type="primary" icon={<SafetyOutlined />} onClick={() => navigate('/profile/security')}>
            {t('安全中心')}
          </Button>
          <Button danger icon={<LogoutOutlined />} onClick={() => void logoutAndRedirect()}>
            {t('退出登录')}
          </Button>
        </Space>
      </Card>

      {/* 数据导出（K-04/P2）：官方接口生成本人完整数据文件，不暴露其他用户数据 */}
      <Card title={t('数据导出')} style={{ marginTop: 16 }}>
        <div style={{ color: 'var(--cube-text-muted)', fontSize: 12, marginBottom: 12 }}>
          导出当前账号的完整个人数据（由服务端生成 JSON 文件，仅包含你自己的数据）。
        </div>
        <Space wrap>
          <Button
            icon={<CloudDownloadOutlined />}
            loading={exporting}
            disabled={exporting}
            onClick={() => void handleExport()}
          >
            {t('导出我的资料')}
          </Button>
        </Space>
      </Card>
    </div>
  );
}
