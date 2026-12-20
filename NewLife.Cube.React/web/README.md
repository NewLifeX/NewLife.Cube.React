# NewLife.Cube.React

魔方（NewLife.Cube）第三代 WebAPI 前端的 **React 皮肤**。基于 **React 19 + Ant Design 6 + Zustand + Vite**，由后端字段元数据（`meta`）驱动，动态渲染通用列表页 / 表单页，符合魔方皮肤设计规范。

> 本项目为**全新重构**（原 UMI Max 版本已废弃），依赖公共前端库 npm 单包 `@newlifex/cube`（API 调用层 / 页面逻辑 / 字段映射 / 认证，见[架构设计](../../Doc/架构设计.md) §3）。

---

## 技术栈

| 层 | 选型 |
|----|------|
| 构建 | Vite 8（产物输出 `../wwwroot`，由 .NET 项目嵌入程序集） |
| 语言 | TypeScript 6（typescript-eslint 8.73 尚不支持 TS 7，待其支持后再升级） |
| UI | Ant Design 6 + @ant-design/icons（单一主题 × 明暗） |
| 状态 | Zustand 5（登录态 / 菜单 / 多标签 / 主题） |
| 路由 | react-router v7（静态路由 + catch-all `*` → 动态实体页） |
| 数据 | axios（`@newlifex/cube` createCubeApi / createPageStore） |
| 图表 | ECharts 6（懒加载） |
| AI | `marked` + `dompurify` + mermaid（CDN 懒加载） |
| 测试 | Vitest 5 + RTL（单测）；Playwright 1.66（E2E） |
| 质量 | ESLint 10 扁平配置（TypeScript + 经典 React Hooks 规则） |

---

## 目录结构

```
web/
├─ src/
│  ├─ configure/        # 配置系统（默认配置 + window._CUBE_CONFIG_ 运行时覆盖）
│  ├─ api/              # 全局 CubeApi 客户端（token 事件 / 统一错误提示）
│  ├─ stores/           # user / menu / tabs / theme 各 Zustand store
│  ├─ router/           # 静态路由表 + RouteMeta
│  ├─ layouts/          # RootLayout / MainLayout（Sider 菜单、Header、多标签、Footer）
│  ├─ pages/            # Login / Register / Activate / ForgotPassword / ProfileSecurity / Home / DefaultEntity / NotFound
│  ├─ views/            # list（通用列表页）+ form（表单弹窗 / 表单页）
│  ├─ components/       # field 控件族、ai 助手、公共组件
│  ├─ hooks/            # usePageStore / useLoginConfig / useSiteConfig / useLookup / useLovOptions
│  ├─ utils/            # fieldControl / url / passwordRules / icon / menuItems
│  └─ types/            # FieldMeta / ControlType 等共享类型
├─ e2e/                 # Playwright E2E（auth.setup 会话复用 + login/list 场景）
├─ tests/               # Vitest 环境与全局 mock
└─ package.json
```

> 文档（需求/功能清单/架构设计）位于仓库根 `Doc/`：[需求文档](../../Doc/需求文档.md) / [功能清单](../../Doc/功能清单.md) / [架构设计](../../Doc/架构设计.md)

---

## 本地开发

前置：
1. Node.js 24 + pnpm 9；共享前端逻辑来自 npm 包 `@newlifex/cube`，**无需**本地检出 `../NewLife.Cube` monorepo（详见[架构设计](../../Doc/架构设计.md) §3）
2. 启动后端 API（如 `UserCenter`，默认 `http://localhost:5050`），`/api` 与 `/Ai` 由 Vite 代理转发（剥掉 `/api` 前缀）

```bash
# 安装依赖（web/ 目录执行一次即可）
pnpm install

# 启动开发服务器（端口 5188）
pnpm dev
```

## 构建

```bash
pnpm build
```

构建产物输出到 `../wwwroot/`，由 .NET 项目 `NewLife.Cube.React.csproj` 嵌入程序集，通过 `app.UseReact(env)` 以 SPA 回退方式提供。

## 测试

```bash
# 类型检查 + Lint
pnpm type-check
pnpm lint

# 单元测试（Vitest）
pnpm test:unit

# E2E 测试（Playwright；默认 5050，可用 $env:E2E_BASE_URL 覆盖指向其它站点）
pnpm exec playwright install chromium   # 首次运行需下载浏览器
pnpm test:e2e
```

> **国内网络安装浏览器**：`playwright install` 会 307 跳转到 `storage.googleapis.com`，该域名不可达时会一直无输出。可从 npmmirror 下载对应版本（`package.json` 中 `@playwright/test` 版本对应的 Chrome for Testing，例如 1.65.1 → `159.0.8154.6`）：
> `https://cdn.npmmirror.com/binaries/chrome-for-testing/<版本>/win64/chrome-headless-shell-win64.zip` 与 `chrome-win64.zip`，分别解压到 `%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-1255\chrome-headless-shell-win64\` 和 `%LOCALAPPDATA%\ms-playwright\chromium-1255\chrome-win64\`，并在两个版本目录下各建一个空文件 `INSTALLATION_COMPLETE`。

**按需升级公共包**：`package.json` 使用已发布的 `@newlifex/cube` 固定版本，不依赖同级 monorepo。仅在本机联调源码时再按下方说明临时 link；共享包缺少前端所需类型声明时，在调用侧用本地的窄类型补充，不要恢复为永久本地依赖。`typescript` 保持 6.0.3（`typescript-eslint@8.76` 的 peer 要求 `<6.1`）。`FormPage` 支持保存/恢复本机草稿，只提交实际改动和当前可见的可编辑字段。`FormDialog` 的自定义页脚使用 `renderFooter` 提供的 `submitForm`，提交仍由同一个 `Form` 执行。**E2E 运行前提**：`playwright.config.ts` 会自动拉起 `Bin/UserCenter/UserCenter.exe`（5050），**先执行 `pnpm build` + `dotnet build UserCenter`** 生成产物即可；端口已有实例时直接复用。管理员账号通过 `$env:ADMIN_USER` / `$env:ADMIN_PASS` 传入，缺省为 `admin/admin`。演示库若是他人环境，请勿沿用内置账号，另建专用账号；账号名不要以 `e2e-` 开头（`list.spec` 的批量删除用例会按该前缀搜索并清理数据）。

**副账号（强烈建议）**：魔方是单会话策略——同一账号再次登录会吊销旧令牌。凡会**重新登录**的用例（保存密码、SSO 回调、退出登录、权限 API 集成）使用副账号，避免共享登录态失效；配置 `$env:E2E_ALT_USER` / `$env:E2E_ALT_PASS`（缺省回退主账号）。

**多租户用例（独立宿主）**：租户切换用例需要 `EnableTenant=true`，而开启后匿名注册必须携带租户信息，会影响普通注册流程，因此由 `e2e/tenant-host.ps1` 复制一份**可丢弃**的宿主与数据库副本（`Bin/Tenant/`）在 5051 启动，只跑 `tenant.spec.ts`。主宿主保持多租户关闭，其余 spec 不受影响。

**隔离 mock 用例**：`profile-tenants.mock.spec.ts`、`special-pages.mock.spec.ts`、`tenant-members.mock.spec.ts` 使用各自硬编码的 Vite 预览地址（4173/5183）与 `page.route` 全量 mock，不在默认 `playwright.config.ts` 的 chromium project 中运行。需要时按脚本头注释分别执行 `pnpm exec playwright test --config playwright.tenants.config.ts` 或 `playwright.tenant-members.config.ts`（先构建到对应 `../../.tmp/...-web-dist`）。默认 `pnpm test:e2e` 跑真实宿主 + 多租户宿主（`tenant.spec.ts`、`user-nav-tenant.spec.ts`）以及 session/login/journey 用例。5183 被其它预览占用时，可设 `$env:E2E_MOCK_PORT=5184` 为 `playwright.tenant-members.config.ts` 及两条 mock spec 统一换端口。

**不再有环境跳过**：AI 助手按 `Site.features.ai.enabled`（演示库 `AISwitch=true`）确定性执行；原 ViewTrace 用例已删除——API 版没有 `ViewTraceController`，《皮肤功能清单》§5.5 明确视图解析诊断属 Razor 专属、SPA 不实现。

**并发说明（已自动串行）**：`config` / `react-setting` / `user-area`（账号级 `ReactSetting`）与 `home` / `widget`（账号级工作台布局 `Parameter`）这五条 spec 会读写同一份账号状态，并行 worker 会互相覆盖。它们已从 `e2e/utils/accountLock.ts` 导入 `test`，**用例级跨 worker 文件锁自动串行**，无需再手动 `--workers=1`；其余 spec 仍按 `workers: 4` 并行。

**重登用例隔离**：`login.spec.ts` 在 `session` 套件之后的独立 `login` project 用空 `storageState` 运行；`logout` / `close-account` / `role-permission-api` 同属 `session` 项目并从 `utils/accountLock` 取锁串行，`close-account` 用例自行登录，不再依赖共享 admin 令牌。`journey` 依赖 `login` 最后执行。

**多套 E2E 并行**：同一账号不能并发登录（单会话策略会互相吊销令牌）。并行跑多套链路时，用 `$env:E2E_AUTH_FILE` 指定各自的会话缓存文件（如 `.auth/mine.json`），并给每套配置独立管理员账号，避免共享 `.auth/admin.json` 与令牌互踢。

**副账号必配**：未设置 `$env:E2E_ALT_USER` / `$env:E2E_ALT_PASS` 时副账号回退主账号，重新登录/登出用例会吊销共享令牌，全量并行随机 401（`e2e/utils/env.ts` 会打印告警）。

**数据隔离提醒（实测）**：「导入 CSV 新增用户并落库」走实体合并导入（Merge）。CSV **不带主键列**时可能命中并改写已有行（实测把环境管理员账号改写成了 `e2e-import-*`），因此该用例已在 CSV 首列显式给定不冲突的高位主键（`Id`），只新增不改写。自己手动验证导入时请同样带 `Id` 列；另外仍建议跑全量前备份 `Bin/Data/Membership.db`（`list.spec` 会创建/删除测试用户）。

浏览器语言固定为 `zh-CN`（`playwright.config.ts` 的 `use.locale`），因为断言文案为中文，而测试上下文默认 `en-US`。

---

## 文档

- 📋 [需求文档](../../Doc/需求文档.md) — 愿景、核心目标、功能需求
- ✅ [功能清单](../../Doc/功能清单.md) — 三维状态追踪（含 SKIN/PKG/CI 模块）
- 🏗️ [架构设计](../../Doc/架构设计.md) — .NET 皮肤集成、公共包策略、前端架构
- 📖 [仓库 README](../../README.md) — 项目门面、快速开始
