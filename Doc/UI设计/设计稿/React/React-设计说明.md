# React 皮肤设计说明

> 版本：v1.0 | 日期：2026-12-04 | 设计稿：[React-设计稿.html](React-设计稿.html)
>
> 基线依据：[魔方皮肤 HTML 设计稿基线](../../../../../NewLife.Cube/Doc/UI设计/设计稿/README.md)、[皮肤功能清单](../../../../../NewLife.Cube/Doc/UI设计/皮肤功能清单.md)、[皮肤设计规范](../../../../../NewLife.Cube/Doc/UI设计/皮肤设计规范.md)；本仓库现状：[功能清单](../../../功能清单.md)、[架构设计](../../../架构设计.md)。
>
> 本设计只产出规格，不改代码、不改依赖、不提交 git。落地时以 `web/src` 现有实现为基础逐项对齐。


> **版本更新（2026-12-04）**：仓库已升级 antd **6.7.2**、vite **8.4.1**、@vitejs/plugin-react **6.3.1**、vitest **5.1.2**、@playwright/test **1.65.2**；React 19.3.1、echarts 6.1.0、react-router-dom 7.18.7、TypeScript 6.0.3 保持最新。设计稿 CDN 已同步为 antd 6.7.2。pnpm build 与 539 个单测通过。

## 1. 概述与本皮肤定位

React 皮肤是魔方第三代 WebAPI 的单页应用皮肤：React 19 + Ant Design 6 + Vite 8 + react-router 7 + zustand + i18next + ECharts，业务能力主要来自 `@newlifex/cube 0.2.0`，皮肤负责壳层、页面布局、表格/表单组件与共享包未覆盖的 UI。

**当前完成度**：本仓库《功能清单》v2.4 记录 127/127 项完成（100%），单测 532、E2E 178（174 通过 / 4 跳过）、全站 37 个菜单页面冒烟通过。也就是说，设计稿不是“从零规划”，而是对现有界面的统一收敛，并优先补齐共享功能清单里仍缺的 SPA 能力。

**优先缺口（本稿按规格补齐，代码尚未实现）**：

| 缺口 | 编号 | 现状 | 本稿处理 |
|------|------|------|----------|
| 多标签右键刷新、关闭其他/全部 | B-05 | 只有标签栏与“关闭其他/全部”下拉；无右键菜单、无刷新当前 | 壳层屏画出右键菜单；标签会话恢复标注为设计目标 |
| 标签 `sessionStorage` 恢复 | B-05 | `stores/tabs.ts` 仅内存，刷新后丢失 | 壳层屏与说明均标注“目标规格”，未伪称已实现 |
| 列设置抽屉 | C-04 | 已实现 `ColumnSetting`，但形态是 Popover | 设计采用右侧抽屉；逻辑可复用，只替换容器 |
| 消息中心与通知偏好 | F-02 | 只有铃铛下拉（未读/已读/全部已读） | 通知屏补齐分类、筛选、批量、偏好 |
| SSE 实时通知 | F-03 | 未实现，铃铛懒加载 | 通知屏补 `/Notify/StreamTicket` + `/Notify/Stream` 规格 |
| 文件管理 | H-05 | 未实现；上游 `/Admin/File` 无 `/meta` | 系统管理屏补 `/api/Admin/File/*` 页面形态 |
| 独立角色权限页 | H-02 | 已实现，但入口是用户列表行操作里的 `PermissionDialog` | 系统管理屏给出整页形态；弹窗可作为行内快捷入口保留 |
| AI 诊断 | E-03 | 有 AI 助手与“系统诊断”快捷指令，无独立 `/api/Admin/Index/AiDiagnose` | 只画 AI 助手面板，不虚构诊断端点 |
| 多租户切换 | B-04 | `UserMenu` 已支持，E2E 因环境未开启而跳过 | 壳层屏画顶栏租户胶囊，并注明可由 UserMenu 承载 |

**设计取舍**：

1. 登录屏把登录卡与账号流程（MFA/找回/激活/注册）放在同一屏，避免拆成多屏后丢失评审上下文；落地仍是独立路由。
2. 列表主表控制在 13 列，另设 ItemType 全覆盖样张，既保证 1440 可读，也覆盖全部类型。
3. 通知与文件管理属于缺口，但按“设计先行”原则仍画完整规格，方便下一批开发直接实现。
4. 列设置画成抽屉而现状是 Popover，已在迁移风险中登记为改造项。
5. 移动端隐藏标签右键菜单、菜单搜索和展开的 AI 面板，只保留入口，避免遮挡内容（与现有响应式行为一致）。

## 2. 技术栈与版本

| 依赖 | 仓库现状 | 本稿采用 | 建议 |
|------|----------|----------|------|
| React / React DOM | `^19.3.1` | 19.3 | 保持 |
| Ant Design | `^6.7.1` | 6.7.1（CDN reset.css 同版本） | 升级到 **6.7.2** 补丁版；同步替换 CDN reset.css |
| @ant-design/icons | `^6.3.4` | FontAwesome 仅用于设计稿图标 | 落地继续用 antd 图标，不引入 FontAwesome |
| Vite | `^8.3.8` | — | 保持 |
| react-router-dom | `^7.18.6` | — | 保持 |
| zustand | `^5.1.0` | — | 保持 |
| i18next / react-i18next | `^27.2.4` / `^18.0.3` | — | 保持 |
| ECharts | `^6.1.0` | 6.1.0 | 保持 |
| @newlifex/cube | `0.2.0` | 0.2.0 | 保持锁定；升级需回归字段/列表/工作台契约 |
| TypeScript | `^6.0.3` | — | 暂不升级：`typescript-eslint@8.73` peer 上限 `<6.1.0` |
| Vitest / Playwright | `^5.1.1` / `^1.65.1` | Playwright 无头 Chromium 自检 | 保持 |

**版本相关说明**：

- antd 6 的组件样式是 CSS-in-JS，CDN 只能提供 `reset.css`；设计稿手写了与 antd 6 一致的视觉层，**落地不得复制这些 CSS**，应通过 `ConfigProvider` token 与组件 token 配置。
- 设计稿固定使用 `antd@6.7.1/dist/reset.css`、FontAwesome 6.7.2、ECharts 6.1.0；升级 antd 时同步更新 reset.css 版本。
- 本轮未修改 `package.json`、`pnpm-lock.yaml`、`ChangeLog.md` 或版本号。

## 3. 设计令牌

设计稿在 `:root` 定义，暗色由 `html[data-theme="dark"]` 覆盖。令牌与 `web/src/styles/global.css`、`web/src/themes/index.ts` 的既有变量一一对应；落地时保留 `--cube-*` 命名，不要并存两套色彩体系。

### 3.1 字体与字号

| 令牌 | 浅色/通用 | 用途 |
|------|-----------|------|
| `--font-sans` | `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif` | 全局正文 |
| `--font-mono` | `ui-monospace, SFMono-Regular, Consolas, ...` | 代码、IP、traceId、权限串 |
| `--fs-page-title` | 20px | 页面标题 |
| `--fs-card-title` | 16px | 卡片标题 |
| `--fs-body` | 14px | 正文与控件 |
| `--fs-caption` | 12px | 辅助说明、表头编号 |

### 3.2 间距、圆角、尺寸与阴影

| 令牌 | 取值 | 用途 |
|------|------|------|
| `--sp-1` ~ `--sp-6` | 4 / 8 / 12 / 16 / 24 / 32px | 间距阶梯 |
| `--radius-sm` | 4px | 标签、小按钮 |
| `--radius` | 6px | 输入框、按钮、菜单项（antd 6 控件圆角） |
| `--radius-lg` | 8px | 卡片、弹层、抽屉（antd 6 卡片圆角） |
| `--radius-xl` | 12px | AI 面板等大浮层 |
| `--radius-pill` | 999px | 规格编号、状态胶囊 |
| `--control-h` | 32px | 控件高度（antd middle） |
| `--header-h` | 56px | 顶栏 |
| `--sider-w` / `--sider-collapsed-w` | 240 / 64px | 侧栏展开/折叠 |
| `--content-max` | 1440px | 页面内容最大宽度 |
| `--shadow-card` | `0 1px 2px rgba(0,0,0,.03), 0 1px 6px rgba(0,0,0,.03)` | 卡片弱阴影 |
| `--shadow-pop` | `0 6px 16px rgba(0,0,0,.08), 0 9px 28px rgba(0,0,0,.05), 0 12px 48px rgba(0,0,0,.04)` | 下拉/弹窗/抽屉 |

### 3.3 颜色

| 令牌 | 浅色 | 暗色 | 用途 |
|------|------|------|------|
| `--primary` | `#1677ff` | `#1668dc` | 主色（antd colorPrimary） |
| `--primary-hover` | `#4096ff` | `#3c89e8` | 悬停 |
| `--primary-active` | `#0958d9` | `#1554ad` | 按下/深色文字 |
| `--primary-soft` | `rgba(22,119,255,.08)` | `rgba(22,104,220,.18)` | 选中底、提示底 |
| `--primary-border` | `#91caff` | `#15325b` | 选中边框 |
| `--success` | `#52c41a` | `#49aa19` | 成功/启用 |
| `--warning` | `#faad14` | `#d89614` | 警告/待办 |
| `--danger` | `#ff4d4f` | `#dc4446` | 错误/删除 |
| `--info` | `#1677ff` | `#1668dc` | 信息 |
| `--purple` / `--cyan` | `#722ed1` / `#13c2c2` | `#854eca` / `#13a8a8` | 图表与标签辅助色 |
| `--bg-page` | `#f5f5f5` | `#000000` | 页面底色（Layout bodyBg） |
| `--bg-card` | `#ffffff` | `#141414` | 卡片/侧栏/顶栏 |
| `--bg-elevated` | `#ffffff` | `#1f1f1f` | 下拉/弹窗 |
| `--bg-muted` | `#fafafa` | `#1d1d1d` | 次级填充、禁用底 |
| `--border` | `#f0f0f0` | `#303030` | 卡片与表格分隔线 |
| `--border-strong` | `#d9d9d9` | `#424242` | 控件边框 |
| `--text-1` | `rgba(0,0,0,.88)` | `rgba(255,255,255,.85)` | 主文 |
| `--text-2` | `rgba(0,0,0,.65)` | `rgba(255,255,255,.65)` | 次文 |
| `--text-3` | `rgba(0,0,0,.45)` | `rgba(255,255,255,.45)` | 弱文/占位 |
| `--text-4` | `rgba(0,0,0,.25)` | `rgba(255,255,255,.25)` | 禁用/水印 |
| `--table-header` | `#fafafa` | `#1d2530` | 表头（antd 6 中性表头；仓库现为 `#f5f8fc`，落地时二选一并统一） |
| `--table-hover` | `#f7fafd` | `#1f2a38` | 行悬停 |
| `--table-striped` | `#fbfcfd` | `#17191d` | 斑马纹 |

> 语义色只表达对应语义，不拿主色冒充成功/警告；暗色不做简单反色，按 antd darkAlgorithm 的层级调整。
>
> `:root` 中还有几项辅助令牌：`--row-h`（44px 表格行高）、`--bg-layout`（= `--bg-page`）、`--border-split`（`rgba(5,5,5,.06)` / 暗色 `rgba(253,253,253,.08)`）、`--mask`、`--scrollbar-thumb/track`。`--demo-*` 与 `--stage-w` 只服务设计稿工具条/宽度示意，不迁移到产品。

## 4. 九屏说明

所有屏共用：`.spec-bar`（功能编号 + 标题 + 用途）、真实中文数据、明暗两套、1440/2560/390 三档宽度示意。屏内注释格式 `[编号] 说明`。

| 屏 | 锚点 | 覆盖功能 | 布局与交互要点 |
|----|------|----------|----------------|
| 登录与账号 | `#screen-login` | A-01 ~ A-08、J-01、J-03 | 居中 420px 登录卡（AuthLayout）+ 右侧账号流程板；密码/短信/邮箱、图形验证码、OAuth/SSO、错误限流、MFA、找回两步、激活、注册 |
| 壳层与导航 | `#screen-shell` | B-01 ~ B-09、J-02 | 240px 白色侧栏 + 56px 顶栏 + 38px 多标签 + 内容区；菜单搜索、租户胶囊、用户区、标签右键菜单、折叠态、手机抽屉、交互约定 |
| 列表页 | `#screen-list` | C-01 ~ C-12、J-02、J-04 | 查询区（10 个条件）、工具栏、批量条、13 列表格 + 统计行 + 分页；ItemType 样张、图表视图、列设置抽屉、删除确认、三态 |
| 表单与详情 | `#screen-form` | D-01 ~ D-06、J-02、J-04 | 3 列分组表单（基本信息/联系与地区/业务与高级控件）、必填与 fieldErrors、只读详情、未保存离开确认、底部固定操作区 |
| 工作台 | `#screen-workbench` | E-01、E-02、I-01、J-02 | 问候横幅、6 张 KPI、性能监控（5s）、快捷入口、最近登录、个人信息、系统信息；布局编辑栏与 AI 助手“系统诊断” |
| 通知 | `#screen-notify` | F-01 ~ F-03、J-02、J-04 | 分类 + 铃铛下拉 + 消息列表 + 批量已读/删除；通知偏好、SSE 通道与降级说明 |
| 个人中心与安全 | `#screen-account` | G-01 ~ G-03、AUTH-5、AUTH-8 | 资料头卡 + 登录统计、基本资料、第三方绑定、登录设备；安全中心、MFA 二维码、关闭账号二次确认 |
| 系统管理 | `#screen-admin` | H-01 ~ H-05、H-07、J-02 | 角色权限树（6 权限位）、用户角色分配、设置中心、文件管理、无 `/meta` 降级说明 |
| 状态页 | `#screen-status` | B-08、J-02、J-03 | 403 / 404 / 500 / 加载 / 空数据；401、429、5xx 的统一处理约定 |

### 4.1 登录与账号

- 主卡按 `GET /Auth/LoginConfig` 的 `login.password/mobile/mail/captcha` 渲染，未启用不出现空 Tab。
- 密码登录展示 Challenge-Response 后的失败/限流提示（code=-3）；账号未激活时给“发送激活码”。
- OAuth 入口按 `oauth[]` 渲染；企业 SSO 为独立按钮；`?tenant=` 透传给 LoginConfig。
- 右侧账号流程板覆盖 MFA（6 位 TOTP）、找回密码（验证账号 → 重置）、激活（验证码/链接/重发）、注册（OAuth 预填）。
- 文案走 `@newlifex/cube/i18n`；登录前允许切换语言，切换后同步 `<html lang/dir>` 与 `Accept-Language`。

### 4.2 壳层与导航

- 侧栏菜单来自 `GET /Cube/MenuTree`，后端已按角色/`visible` 过滤；支持多级、当前高亮、徽标、图标。
- 顶栏：折叠按钮、面包屑、菜单搜索、通知铃铛、语言、明暗、用户区。菜单搜索支持显示名/拼音全拼/首字母/父级路径，隐藏菜单也可搜到。
- 多标签：首页固定不可关；右键提供刷新当前、关闭、关闭其他、关闭全部。**会话恢复（sessionStorage）为设计目标，当前代码未持久化**。
- 用户菜单承载个人中心、安全中心、退出；`enableTenant` 时下拉顶部显示当前租户、可切换租户与系统管理后台，切换后整页刷新。
- 变体：64px 折叠侧栏（悬浮菜单名）、≤992px 抽屉导航；移动端隐藏顶栏搜索与租户胶囊。

### 4.3 列表页

- 标题区显示页面名称和记录数，不展示权限位；可执行的操作由按钮显隐体现。
- 查询区覆盖：关键字、枚举单选、布尔单选、数据源下拉、日期区间、数值区间、地区级联、LOV、多选、在线状态；条件多时折叠，保留“展开/重置/搜索”。
- 工具栏按权限显隐：新增、导入、导出（Excel/Csv/Json/Xml/Zip）、刷新、表格/图表切换、列设置、高级（删除全部/备份/备份导出/还原/清空表，开发模式+系统管理员）。
- 批量条展示已选数量与姓名，支持批量启用/停用/删除/取消；删除走 `DELETE /Admin/User?ids=1,2,3`，≤100 自动分片。
- 表格覆盖布尔、枚举、Map、LOV、数值、金额、百分比、时长、日期、IP、多选、操作；数字右对齐；统计行与列格式一致；分页含每页大小与跳页。
- ItemType 样张覆盖 28 类（含图片/文件/HTML/Markdown/Json/颜色/图标/地区/超链接/虚拟列/主键）。
- 图表视图使用 ECharts，切回表格时 dispose；列设置抽屉保存 `localStorage['cube-columns:{type}']`，固定操作列；删除确认必须二次确认。
- 加载/空/错误三态同屏给出；错误保留 traceId 和筛选条件。

### 4.4 表单与详情

- 三列栅格（`form.columns`），分组按 `Category`；分类过多时自动切 Tabs（设计稿展示 sections 形态）。
- 控件覆盖：文本、密码、大文本、数字、百分比、金额、开关、单选、多选、日期、地区级联、树选择、LOV/LOV 表格、时长、颜色、图标、Json、Markdown、HTML 富文本、图片、附件、URL、邮箱、手机号。
- 必填带星号；昵称与手机号给出字段级错误，错误文案与 `fieldErrors` 同名定位；字段说明常驻在控件下方。
- 底部固定操作区：“取消 / 保存并继续 / 保存”；保存成功刷新列表与详情，改密会吊销其它会话。
- 只读详情用 Descriptions：空值显示 —，附件可下载，Markdown/HTML 只读渲染，Json 折叠。
- 未保存离开：路由守卫 + `beforeunload`，弹窗三动作（继续编辑/放弃修改/保存并离开）；`Esc` 等同继续编辑。
- 单对象配置页复用同一 Form（设置中心），保存走项目请求层 `PUT apiPrefix`。

### 4.5 工作台

- 问候横幅显示用户、日期、运行时长、上次登录；待办/消息角标可跳转。
- KPI 卡（用户总数、今日登录、在线、24h 日志、待办、异常）直排；右上角有拖动手柄与隐藏菜单。
- 性能监控每 5 秒轮询 `GET /Admin/Index/MonitorData`，展示 CPU/内存曲线；切屏或隐藏卡片时停止轮询。
- 快捷入口最近访问优先；最近登录 + 在线用户、个人信息、系统信息来自 Dashboard 聚合数据，缺失时隐藏。
- 布局编辑栏支持拖动排序、隐藏/恢复、保存/重置；由 `createWidgetLayoutLoader` 持久化到后端 Parameter。
- 右下角 AI 助手：`Site.features.ai.enabled` 控制入口；面板展示“系统诊断”快捷指令、SSE 流式回复、页面上下文；不新增独立诊断端点。

### 4.6 通知

- 铃铛（已实现）：未读角标、最近未读、点击已读并跳转、全部已读；默认懒加载，端点缺失静默降级。
- 消息中心（缺口）：分类（全部/系统/业务/安全/审批）、状态/时间/关键字筛选、批量已读与删除、分页。
- 通知偏好（缺口）：站内/邮件/短信/移动推送、免打扰时段；按用户保存。
- SSE（缺口）：先用 `/Notify/StreamTicket` 取一次性 ticket，再连 `/Notify/Stream`；断线指数退避，SSE 不可用或 401 时切 60 秒轮询 `/Notify/Count`。
- 通知正文如含 HTML 必须经 DOMPurify；点击跳转只接受站内相对地址。

### 4.7 个人中心与安全

- 头卡：头像、显示名、角色、部门、在线、邮箱验证、MFA 状态；统计登录次数、上次登录、上次 IP、注册时间。
- 基本资料：显示名、性别、生日、邮箱、手机、简介；只读角色；头像上传后随保存提交。
- 第三方绑定：GitHub/Microsoft/企业微信，绑定/解绑；只剩一种登录方式时后端拒绝解绑。
- 登录设备：当前会话与最近记录（设备、时间、IP/归属地）。
- 安全中心：改密、MFA 管理、邮箱/手机验证与换绑；MFA 展示二维码、密钥、6 位验证码与“备用码仅显示一次”。
- 关闭账号：危险区说明 30 天不可恢复；输入“注销”后在 Modal 中二次确认，成功后清理登录态回登录页。

### 4.8 系统管理

- 角色权限树：`GET /Admin/Role/PermissionTree` 加载菜单树；每个叶子行 6 个权限位（查看 0x01/新增 0x02/修改 0x04/删除 0x08/审批 0x10/导出 0x20）；父级提供只读/全部/无权限级联快捷；保存为 `id#flag,id#flag` 调 `POST /Admin/Role/SavePermission`。
- 用户角色分配：主角色单选 + 附加角色多选（roleIds），保存后下次请求生效。
- 设置中心：ConfigNav 切换 6 个核心配置 + 更多配置；表单复用 ConfigPage，保存走 PUT apiPrefix；Logo、语言、分页、主题、注册、菜单搜索、水印、页脚。
- 文件管理（缺口）：路径面包屑、上传/新建、文件夹/文件表格、下载/复制/移动/删除/解压；普通管理员 403，按 `EnableFileManager` 显示菜单。
- 无 `/meta` 降级：接口型/动作型控制器显示说明页，保留面包屑、返回与设置中心入口，不白屏、不 404。

### 4.9 状态页

- 403：说明缺少的权限位与角色，提供“查看我的权限/返回工作台”。
- 404：显示未匹配地址，提供工作台与常用菜单入口。
- 500：保留 traceId、可复制、可重试；不显示堆栈或内部路径。
- 加载：骨架/进度条；超过 10 秒给重试。
- 空：表格空态 + 新增/导入入口。
- 统一约定：401 清令牌跳登录、403 本页提示、429 按 Retry-After 倒计时、5xx 保留条件重试；令牌只走 Authorization 头，SSE 用一次性 ticket。

## 5. 落地映射（web/src 真实文件）

| 设计模块 | 现有文件 | 需要的 antd 组件 | 落地说明 |
|----------|----------|------------------|----------|
| 主题与令牌 | `web/src/App.tsx`、`themes/index.ts`、`styles/global.css` | ConfigProvider、theme | 单一主题 × 明暗；`buildThemeConfig` 注入 colorPrimary/Layout token；表格固定列背景由 `applyTableCellCssVars` 注入 |
| 壳层 | `layouts/RootLayout.tsx`、`layouts/MainLayout/index.tsx`、`HeaderBar.tsx`、`SiderMenu.tsx`、`components/TabsView.tsx`、`NavbarSearch.tsx`、`UserMenu.tsx`、`LanguageSwitch.tsx`、`ModeSwitcher.tsx`、`stores/tabs.ts`、`stores/menu.ts` | Layout、Menu、Breadcrumb、Tabs、Dropdown、Drawer、AutoComplete、Badge、Avatar | 240/64 侧栏、56 顶栏、移动 Drawer；搜索在顶栏；租户在 UserMenu；标签右键与持久化为待补 |
| 登录与账号 | `pages/Login/index.tsx`、`Login/RegisterPanel.tsx`、`pages/Register/index.tsx`、`Activate/index.tsx`、`ForgotPassword/index.tsx`、`components/auth/AuthLayout.tsx`、`hooks/useLoginConfig.ts`、`styles/auth.css` | Card、Form、Tabs、Segmented、Input、Checkbox、Alert、Button | 单列卡片；能力开关驱动；MFA 分支；OAuth/SSO 跳转；`useLoginConfig` 缓存 |
| 列表 | `views/list/index.tsx`、`EntityListPage.tsx`、`components/SearchBar.tsx`、`Toolbar.tsx`、`TableContent.tsx`、`ListPagination.tsx`、`ColumnSetting.tsx`、`ChartView.tsx`、`PermissionDialog.tsx`、`utils/columnPrefs.ts`、`utils/permission.ts`、`utils/treeData.ts`、`styles/entity.css` | Card、Form、Select、DatePicker、InputNumber、Cascader、Table、Segmented、Popover/Drawer、Modal、message | 查询/工具栏/表格/统计/分页已实现；列设置由 Popover 改 Drawer；右键行操作/权限弹窗复用 PermissionDialog |
| 表单与详情 | `views/form/FormPage.tsx`、`FormDialog.tsx`、`FormFieldItem.tsx`、`DetailDialog.tsx`、`detailValue.tsx`、`components/field/FieldControl.tsx`、`LovSelect.tsx`、`LovSelectTable.tsx`、`AreaCascader.tsx`、`TimeSpanInput.tsx`、`Uploader.tsx`、`RichEditor.tsx`、`WangEditor.tsx`、`JsonEditor.tsx`、`IconSelector.tsx`、`utils/fieldControl.ts`、`utils/numberFormat.ts` | Form、Input、InputNumber、Switch、DatePicker、Select、TreeSelect、Cascader、Radio、Checkbox、Upload、Descriptions、Modal | `resolveControl` 唯一分派；三列栅格；fieldErrors/requiredWhen；未保存确认待加守卫 |
| 工作台 | `pages/Home/index.tsx`、`hooks/useDashboard.ts`、`styles/home.css`、`components/ai/AiAssistant.tsx`、`aiContext.ts`、`styles/ai.css` | Card、Dropdown、Popover、Empty、Badge；ECharts | 已实现拖动/隐藏/保存、5s 监控、AI SSE 与快捷指令；设计只补视觉与移动端收敛 |
| 通知 | `components/NotificationBell.tsx`、`rendering/noticeProvider.ts`；建议新增 `views/notify/NotifyCenterPage.tsx`、`views/notify/NotifyPreference.tsx` | Dropdown、Badge、List、Tabs、Switch、Pagination、Empty、Spin | 现有仅铃铛；消息中心/偏好/SSE 按本稿新建；保留 `/Cube/Notice/*` 兼容 |
| 个人中心与安全 | `pages/Profile/index.tsx`、`pages/ProfileSecurity/index.tsx`、`views/user/UserDetailPage.tsx`、`views/user/userCardMeta.ts`、`stores/user.ts` | Card、Descriptions、Form、Upload、Tag、Modal、Avatar | 资料/绑定/改密/MFA/关闭账号已实现；设计整理为头卡 + 双列 |
| 系统管理 | `views/list/components/PermissionDialog.tsx`、`utils/permission.ts`、`views/config/ConfigNav.tsx`、`ConfigPage.tsx`、`views/db/DbPage.tsx`、`views/lov/LovPage.tsx`、`views/widget/WidgetPage.tsx`、`views/viewtrace/ViewTracePage.tsx`、`views/serverinfo/ServerInfoPage.tsx`、`utils/specialPage.ts`；建议新增 `views/role/PermissionPage.tsx`、`views/file/FilePage.tsx` | Table、Checkbox、Select、Tabs、TreeSelect、Upload、Result、Modal | 权限树/用户分配/配置页已存在；文件管理为缺口；无 meta 走 `ConfigPage` 降级 |
| 状态页 | `pages/Unauthorized/index.tsx`、`pages/NotFound/index.tsx`、`pages/Loading/index.tsx`、`pages/DefaultEntity/index.tsx` | Result、Spin、Empty、Button | 现有 403/404/加载页；补 500 与空态统一组件 |

### 5.1 路由与状态映射

| 路由 | 页面 | 设计屏 |
|------|------|--------|
| `/` | `pages/Home` 工作台 | 工作台 |
| `/login`、`/register`、`/activate`、`/forgot-password` | 认证页 | 登录与账号 |
| `/profile`、`/profile/security` | 个人中心/安全中心 | 个人中心与安全 |
| `/Admin/User/Detail/:id` | 用户详情（M3 静态路由） | 表单与详情（只读态） |
| `*` | `pages/DefaultEntity` 按菜单匹配实体/配置/特殊页 | 列表、表单、系统管理 |
| 待新增 | 通知中心、文件管理、角色权限整页 | 通知、系统管理 |

- 状态：`stores/user`（登录态/租户）、`stores/menu`（菜单树/激活）、`stores/tabs`（标签）、`stores/theme`（明暗）、`stores/site`（品牌/语言）、`stores/reactSetting`（皮肤设置）。
- 权限：`utils/permission` 解析权限串，`hasPermissionAction` 控制按钮；菜单不可见项仍参与搜索，直接访问由后端 403 + 本稿状态页兜底。
- 共享包：`PageLogic` 负责列表取数/CRUD/导入导出，`useDashboard` 复用工作台 loader，`createWidgetLayoutLoader` 负责布局；皮肤不重写。

### 5.2 建议落地顺序

1. **P0 视觉对齐**：令牌/壳层/列表/表单先按设计稿收敛，补标签右键、刷新、会话恢复。
2. **列设置抽屉**：复用 `ColumnSetting` 逻辑，将 Popover 容器替换为 Drawer（宽 320，移动端 88%）。
3. **通知中心**：先做消息中心只读 + 已读/删除，再接 SSE；端点缺失时保留铃铛懒加载。
4. **角色权限整页 + 文件管理**：权限树复用 `PermissionDialog` 组件内容；文件管理按 `FileController` REST 单独实现，菜单受 `EnableFileManager` 控制。
5. **AI 诊断**：沿用 `/Ai/AiChat` 的系统诊断快捷指令，不新增 `/AiDiagnose`；需要专门诊断卡时先补后端契约。

## 6. 迁移与风险

| 风险 | 说明 | 处置 |
|------|------|------|
| antd 6 CSS-in-JS | 设计稿 `.btn/.control/.table` 是手写等价样式，不能直接搬进仓库 | 只用 token/组件 props 实现；需要微调时用 `components.*` token 或 `styles`，不建平行组件库 |
| antd 版本与 reset.css | 仓库 `^6.7.1`，设计稿 CDN 6.7.1；建议升 6.7.2 | 升级时同步 reset.css、回归 Table/Form/Modal 间距与暗色边界 |
| 两套明暗机制 | 应用用 ConfigProvider algorithm + `body[data-cube-mode]`，设计稿用 `html[data-theme]` | 落地以应用机制为准；设计稿的 CSS 变量只作取值参考，避免三套变量并存 |
| 路由与权限 | `*` catch-all 承载所有动态实体页；通知/文件/权限整页若不先注册静态路由，会被当成实体页探测并落到降级页；按钮隐藏不等于鉴权 | 新页面注册比 catch-all 更具体的静态路由；后端仍按 `EntityAuthorize/FileManagerAuthorize` 鉴权；无 `/meta` 走 `specialPage` 分支 |
| 内容宽度 | 应用内容容器 `min(1440px,100%)`；2560 留白是预期 | 保持 1440 上限；工作台/列表不拉伸到 2560，防止表格过宽 |
| 标签行为 | 现状只有“更多”下拉；无右键刷新/关闭；无 sessionStorage | 增加 contextMenu（刷新/关闭/关闭其他/关闭全部）、右键首页不显示关闭；持久化时过滤动态路由并保留 fixed |
| 列设置形态 | 现状 Popover，设计是 Drawer | 若改 Drawer，保留 `columnPrefs` 存储结构与“浏览器偏好覆盖 visible=false”规则 |
| 租户入口 | 现状在 UserMenu，设计顶栏胶囊是增强 | 若后端未开 `enableTenant` 必须隐藏；切换后清缓存并 reload，避免旧菜单残留 |
| 通知端点缺失 | 现有 `/Cube/Notice/*` 只是最小契约，消息中心 `/Notify/*` 未建 | 铃铛保持懒加载；新页面先 feature-detect，404 显示空态，不每页轮询 |
| 文件管理权限 | 上游 `FileManagerAuthorize` 对普通管理员 403 | 菜单只在 `EnableFileManager` 且授权时显示；页面 403 用状态页样式，不白屏 |
| 权限树数据 | 父级级联与后端 `LoadPermission` 的 `id#flag` 格式强耦合 | 复用 `utils/permission` 的序列化/级联逻辑；保存后刷新当前角色 |
| AI 无诊断端点 | 仓库只有 `/Ai/AiChat` 与“系统诊断”快捷指令 | 设计不画独立诊断接口；需要专用卡片时先补后端 API |
| XSS | 通知/HTML/Markdown/SSE 内容可能含脚本 | 统一 DOMPurify；链接只允许站内相对路径；mermaid 走安全渲染 |
| 移动端 | 表格、权限树宽度大 | 统一 `.table-wrap` 内部横滚；≤992 侧栏抽屉、表单单列；≤640 隐藏右键菜单和 AI 展开面板 |
| 无障碍 | 设计稿自定义 checkbox/switch 是静态展示 | 落地必须用 antd 受控组件；图标按钮保留 aria-label，focus-visible 可见 |

## 7. 验收清单

### 7.1 设计稿结构

- [x] 单文件、UTF-8 无 BOM、`lang="zh-CN"`、meta description、标题“React 皮肤设计稿 - 魔方”。
- [x] 顶部固定工具条：9 屏按钮、明暗、1440/2560/390 宽度示意；切屏同步 `location.hash`，刷新按 hash / localStorage 恢复。
- [x] 9 个 `section.screen`，锚点 `screen-login|shell|list|form|workbench|notify|account|admin|status`，无重复 id。
- [x] 9 个 `.spec-bar`，均含功能编号、标题、用途；HTML 注释 87 处标注编号与现有端点。
- [x] `:root` 令牌逐项注释，`html[data-theme="dark"]` 覆盖完整。
- [x] 真实中文数据；无拉丁占位文、无待办标记、无模板占位符；头像全部内联 SVG 首字母圆。
- [x] 相对链接有效（屏幕内仅 `#screen-*`，全部锚点存在）。
- [x] 危险操作二次确认：批量删除、删除全部、清空表、关闭账号。
- [x] 响应式：≤992 侧栏抽屉/表单单列/工具栏收敛；≤640 单列；表格统一内部横滚。
- [x] 无障碍：图标按钮 aria-label、表单 label/for、focus-visible 轮廓、状态文字不只用颜色。

### 7.2 自动抽检（无头 Chromium）

使用仓库内 Playwright 1.65.1（`web/node_modules/@playwright/test`）以 `file://` 打开设计稿，结果：

| 检查 | 1440 | 390 |
|------|------|-----|
| 文档滚动宽度 / 视口宽度 | 1440 / 1440 | 390 / 390 |
| 控制台错误 | 0 | 0 |
| 页面异常 | 0 | 0 |
| 屏切换后回到页首（规格条不被工具条遮挡） | 通过 | 通过 |
| 9 屏逐一切换 | 通过 | 通过 |
| 表单列数 | 3 列 | 1 列 |
| 内部表格横向滚动 | 是 | 是（不产生文档横滚） |

补充：在 1440 视口选择 2560 时舞台宽 2560，由 `.stage-outer` 横向滚动承载，文档本身无横滚；在 2560 视口内容仍限宽 1440 居中。暗色切换与刷新恢复通过；`#screen-admin` 刷新后仍为当前屏；`localStorage` 记录屏幕/主题/宽度。

### 7.3 文件指标

| 文件 | 行数 | 大小 |
|------|------|------|
| `React-设计稿.html` | 3,951 行 | 约 342 KB |
| `React-设计说明.md` | 318 行 | 约 29 KB |

### 7.4 未执行项与边界

- 未运行 `pnpm build`、未改 `package.json`、未升级依赖、未提交 git；本轮只交付两份设计文档。
- 设计稿不替代实现：文件管理、消息中心、SSE、独立权限页、标签持久化等仍是代码缺口，需按第 5 节顺序落地。
- 视觉中的 antd 组件是手写等价样式；真实实现以 antd 6 组件与 token 为准，不复制设计稿 CSS。
