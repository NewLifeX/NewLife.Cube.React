/**
 * 登录页多租户配置
 *
 * 后端 `/Auth/LoginConfig` 早已返回这几个字段（LoginConfigModel），
 * 但共享包 `@newlifex/cube` 的 LoginConfig 类型尚未纳入。
 * 为避免为三个字段升级整包依赖，这里按后端契约本地声明，
 * 与 Vue / MVC 三皮肤保持同一套判定语义。
 */

/** 可切换租户选项。后端只透出编号/编码/名称，不含成员与权限信息 */
export interface LoginTenantOption {
  /** 租户编号 */
  id: number;
  /** 租户编码 */
  code?: string;
  /** 租户名称 */
  name?: string;
}

/** 登录页租户相关字段（叠加在共享包的 LoginConfig 之上） */
export interface LoginTenantConfig {
  /**
   * 是否在登录页显示「正在登录：{租户}」
   *
   * 注意后端已经用 `EnableTenant && LoginShowTenant` 合成该值，
   * 前端不必再叠加 enableTenant 判断。
   */
  loginShowTenant?: boolean;
  /** 是否在登录页提供租户下拉。后端同样已与开关合成 */
  loginTenantSwitch?: boolean;
  /** 当前解析到的租户名。仅 loginShowTenant 为真时有值 */
  tenantName?: string;
  /** 可切换租户列表；只在 loginTenantSwitch 为真时非空 */
  tenants?: LoginTenantOption[];
}

/**
 * 用户信息里的租户扩展字段
 *
 * 共享包 `UserInfo` 尚未纳入 `tenantDeniedTip`（后端 /Auth/Info 已下发）。
 * 页面按该开关决定「403 时是否提示当前租户」。
 */
export interface UserTenantExt {
  /** 租户内无权限时是否提示当前租户名；false 时不给提示（仍保留切换入口） */
  tenantDeniedTip?: boolean;
}

