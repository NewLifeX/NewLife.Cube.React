# 魔方 React 皮肤 NewLife.Cube.React

![GitHub top language](https://img.shields.io/github/languages/top/NewLifeX/NewLife.Cube.React?logo=github)
![GitHub License](https://img.shields.io/github/license/NewLifeX/NewLife.Cube.React?logo=github)
![Nuget](https://img.shields.io/nuget/v/newlife.cube.react?logo=nuget)
![Nuget (with prereleases)](https://img.shields.io/nuget/vpre/newlife.cube.react?label=dev%20nuget&logo=nuget)
![Nuget Downloads](https://img.shields.io/nuget/dt/newlife.cube.react?logo=nuget)
[![test](https://github.com/NewLifeX/NewLife.Cube.React/actions/workflows/test.yml/badge.svg?branch=master)](https://github.com/NewLifeX/NewLife.Cube.React/actions/workflows/test.yml)

<!-- lang:start -->
🌐 [English](README.md) | [繁體中文](README.zh-TW.md) | [Español](README.es.md) | [Deutsch](README.de.md) | [日本語](README.ja.md) | [Français](README.fr.md) | [Português](README.pt.md) | [Русский](README.ru.md) | [한국어](README.ko.md) | [العربية](README.ar.md)
<!-- lang:end -->

魔方（NewLife.Cube）第三代 WebAPI 前端的 **React 皮肤**，独立 NuGet 包 + 独立仓库管理。基于 **React 19 + Ant Design 6 + Zustand + Vite**，由后端字段元数据（`meta`）驱动，动态渲染通用列表页 / 表单页，符合[魔方皮肤设计规范](https://github.com/NewLifeX/NewLife.Cube/blob/master/Doc/UI设计/皮肤设计规范.md)。

引用 `NewLife.Cube` + `NewLife.Cube.React` 两个包，`dotnet run` 后浏览器打开即有完整管理后台——登录、动态菜单、字段元数据驱动的列表/表单、CRUD、导入导出、AI 助手等，**零前端开发**。

> 演示/教程：魔方教程 <https://newlifex.com/cube> | 演示站点 <https://cube.newlifex.com>

> ℹ️ 本中文版与 [English README](README.md) 同批维护；若两者内容不一致，以英文版为对外口径。

---

## 亮点

- **开箱即用**：`app.UseReact(env)` 一行接入，构建产物嵌入 DLL 随 NuGet 分发，无物理文件依赖
- **字段元数据驱动**：列表/表单/搜索/详情全部由后端 `meta` 元数据动态渲染，新增实体零前端开发
- **符合魔方皮肤设计规范**：认证登录全流程、通用列表、通用表单、LOV/上传/富文本/AI 助手等公共组件
- **消费共享公共包**：基于 npm 包 `@newlifex/cube`（API 调用层、页面逻辑、字段映射、认证），框架无关核心多皮肤共享
- **单一主题 × 明暗**：antd token 驱动的原生观感，明暗切换一键完成
- **AI 智能助手**：SSE 流式对话 + 快捷指令 + 智能填表 + 系统诊断，内置 mermaid 渲染
- **多语言本地化**：11 种全量翻译界面语言（后端清单 ∩ 前端全量语言；后端语言清单 32 种，其余 21 种统一回退英文；与 NewLife.Core/Cube 同链路，需 NewLife.Cube ≥ 6.15.2026.1022），支持跟随系统与强制语言，服务端菜单、字段元数据与运行时消息随语言切换重新拉取
- **用户详情与值集管理**：用户列表可进入详情页，第三方授权/令牌/在线会话/日志等维度直接嵌入原列表并支持深链；值集管理页维护枚举名值对与外部列表数据源，供表单 LOV 直接消费
- **统一用户导航**：本人资料、账号安全与我的租户共用一条导航；系统管理员查看用户时显示用户摘要与资料详情、关联账号、令牌、OAuth 日志、操作日志、通知记录，切换与刷新都保持目标编号，支持键盘/ARIA 与移动端横向滚动
- **测试完备**：单测 852 个全部通过 + Playwright E2E 覆盖登录、列表、表单、账户导航与用户上下文流程

## 界面预览

<p align="center">
  <a href="Doc/screenshots/zh-CN/workbench.png"><img src="Doc/screenshots/zh-CN/workbench.png" width="900" alt="Workbench"></a>
</p>

<table>
  <tr>
    <td align="center"><a href="Doc/screenshots/zh-CN/login.png"><img src="Doc/screenshots/zh-CN/login.png" width="420" alt="登录"></a><br><sub>登录 · 验证码 / OAuth / 多租户</sub></td>
    <td align="center"><a href="Doc/screenshots/zh-CN/list.png"><img src="Doc/screenshots/zh-CN/list.png" width="480" alt="列表页"></a><br><sub>列表页 · 搜索 / 列设置 / 图表切换</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="Doc/screenshots/zh-CN/form.png"><img src="Doc/screenshots/zh-CN/form.png" width="480" alt="表单页"></a><br><sub>表单页 · 元数据驱动控件</sub></td>
    <td align="center"><a href="Doc/screenshots/zh-CN/user-center.png"><img src="Doc/screenshots/zh-CN/user-center.png" width="480" alt="用户中心"></a><br><sub>用户中心 · 资料、安全与账户导航</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><a href="Doc/screenshots/zh-CN/user-nav.png"><img src="Doc/screenshots/zh-CN/user-nav.png" width="900" alt="用户导航"></a><br><sub>用户导航 · 管理员查看用户与保留的页内关联 Tabs</sub></td>
  </tr>
  <tr>
    <td align="center"><a href="Doc/screenshots/zh-CN/ai-assistant.png"><img src="Doc/screenshots/zh-CN/ai-assistant.png" width="480" alt="AI 助手"></a><br><sub>AI 助手 · 流式对话与表单填充</sub></td>
    <td align="center"><a href="Doc/screenshots/zh-CN/dark.png"><img src="Doc/screenshots/zh-CN/dark.png" width="480" alt="暗色主题"></a><br><sub>暗色主题</sub></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><a href="Doc/screenshots/zh-CN/mobile.png"><img src="Doc/screenshots/zh-CN/mobile.png" width="220" alt="移动端"></a><br><sub>移动端适配</sub></td>
  </tr>
</table>

## 文档索引

- 📋 [需求文档](Doc/需求文档.md) — 愿景、核心目标、功能需求、不做什么
- ✅ [功能清单](Doc/功能清单.md) — 实现/测试/注释三维状态追踪
- 🏗️ [架构设计](Doc/架构设计.md) — .NET 皮肤集成、公共包策略、前端架构
- 🖥️ [前端工程说明](NewLife.Cube.React/web/README.md) — web 目录开发/构建/测试指南

## 快速开始

前置：Node.js 24 + pnpm 9（共享前端逻辑来自 npm 包 `@newlifex/cube`，无需本地检出 monorepo）。

```bash
# 1. 启动后端 API（UserCenter，默认 http://localhost:5050，SQLite 免外部依赖）
dotnet run --project UserCenter/UserCenter.csproj

# 2. 启动前端 dev（端口 5188）
cd NewLife.Cube.React/web
pnpm install
pnpm dev
```

浏览器打开 <http://localhost:5188> 即可看到登录页，登录后进入完整管理后台。

## 本地开发

```bash
# 前端构建/检查/单测（web/ 目录）
cd NewLife.Cube.React/web
pnpm build        # 输出 ../wwwroot（供 .NET 嵌入）
pnpm type-check   # tsc 类型检查
pnpm test:unit    # Vitest 单测（532 个）
pnpm test:e2e     # Playwright E2E（178 个；默认 5050，可 $env:E2E_BASE_URL 覆盖）

# .NET 构建（嵌入 wwwroot → DLL）
dotnet build 魔方React.slnx -c Release
```

**修改公共包**：公共逻辑发布为 npm 包 `@newlifex/cube`。需要本地联调时，先在 `../NewLife.Cube` 构建（`pnpm --filter @newlifex/cube build`），再在 `web` 执行 `pnpm link ../NewLife.Cube/packages/cube`；联调结束移除链接即回到发布的正式版。

## 测试

- **单元测试**：Vitest + React Testing Library + jsdom，532 个用例全过
- **E2E 测试**：Playwright 178 个用例（登录/注册/激活/忘记密码/安全中心/列表增删改/导入导出/布局/上传/AI），登录会话复用
- **.NET 集成**：UserCenter + `UseReact` 全流程端到端（登录→菜单→CRUD→导出→刷新不 404）

## 发布

- **NuGet 包**：`NewLife.Cube.React`（版本 `1.0.{yyyy.MMdd}`，含 snupkg 符号包）
- **CI 自动化**：⏸ 规划中——待公共包 npm 发布就绪后改造 `.github/workflows/`（web 前置构建 → `dotnet pack` → 发布 nuget.org + GitHub Packages），见[功能清单](Doc/功能清单.md) §4

## 新生命用户中心

`UserCenter/` 是基于三代魔方的可部署用户中心，专注身份与平台能力：用户、角色、菜单、权限、OAuth/SSO、多租户、安全审计。它刻意做成薄宿主：不新增实体、表、演示控制器或测试模型，启动后只有内置的“系统管理”和“魔方管理”两套菜单。

每个三代皮肤仓库都带一份同样的 `UserCenter` 项目，只把皮肤换成自己。想换用户中心的外观，就发布对应仓库的 `UserCenter`；数据库、权限和数据都不变。这样一套用户中心可以按月轮换 10 套皮肤，不需要数据迁移。

```bash
dotnet run --project UserCenter/UserCenter.csproj
```

默认账号 `admin/admin`；首个用户成为管理员。

## 皮肤矩阵

### 二代（MVC）：常用 ACE 和 Layui

| 皮肤 | 技术栈 | 位置 | 状态 |
| --- | --- | --- | --- |
| **ACE**（默认） | Razor + Bootstrap | `NewLife.CubeNC/Views/ACE` | 维护中 |
| **Layui** | Razor + Layui | `NewLife.CubeNC/Views/layui` | 维护中 |
| AdminLTE、ElementUI、LayuiAdmin、Metronic、Metronic8、Tabler、Blazor | Razor | NewLife.Cube 仓库，独立 NuGet 包 | 冻结：只保证编译，不再加功能 |

### 三代（API）：官方 Vue + 10 套独立皮肤

| 皮肤 | 技术栈 | 仓库 |
| --- | --- | --- |
| **Vue**（官方） | Vue 3 + Element Plus | NewLife.Cube 仓库 `NewLife.Cube.Vue` |
| React | React 19 + Ant Design 6 | [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) |
| ArcoVue | Vue 3 + Arco Design Vue | [NewLife.Cube.ArcoVue](https://github.com/NewLifeX/NewLife.Cube.ArcoVue) |
| Soybean | Vue 3 + Soybean Admin + Element Plus | [NewLife.Cube.Soybean](https://github.com/NewLifeX/NewLife.Cube.Soybean) |
| NaiveUI | Vue 3 + Naive UI | [NewLife.Cube.NaiveUI](https://github.com/NewLifeX/NewLife.Cube.NaiveUI) |
| Vuetify | Vue 3 + Vuetify 3 | [NewLife.Cube.Vuetify](https://github.com/NewLifeX/NewLife.Cube.Vuetify) |
| TDesign | Vue 3 + TDesign | [NewLife.Cube.TDesign](https://github.com/NewLifeX/NewLife.Cube.TDesign) |
| MUI | React 19 + MUI 6 | [NewLife.Cube.MUI](https://github.com/NewLifeX/NewLife.Cube.MUI) |
| Shadcn | React 19 + Radix UI + Tailwind CSS 4 | [NewLife.Cube.Shadcn](https://github.com/NewLifeX/NewLife.Cube.Shadcn) |
| Angular | Angular 19 + NG-ZORRO | [NewLife.Cube.Angular](https://github.com/NewLifeX/NewLife.Cube.Angular) |
| Svelte | SvelteKit 2 + Svelte 5 + Tailwind CSS 4 | [NewLife.Cube.Svelte](https://github.com/NewLifeX/NewLife.Cube.Svelte) |

> 三代皮肤都消费同一份后端元数据和共享 npm 包 `@newlifex/cube`。引用皮肤包（或项目）后魔方自动发现，用 `SpaSkin` 配置切换当前皮肤。`NewLife.Cube.Vue`、`NewLife.Cube.React`、`NewLife.Cube.ArcoVue`、`NewLife.Cube.Soybean` 已发布 NuGet，其余皮肤在各自仓库构建。

## 生态版图

NewLife 生态按依赖分层，各项目独立版本、独立发版。下面的版图在所有 NewLife 仓库中逐字一致；每个项目链接到代码仓库与主 NuGet 包。

| 项目 | 一句话定位 | 下载量 |
| --- | --- | --- |
| **基础底座** | | |
| [NewLife.Core](https://github.com/NewLifeX/X) | 日志、配置、缓存、网络、序列化、定时调度与 APM 追踪。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Core?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Core) |
| [NewLife.XCode](https://github.com/NewLifeX/NewLife.XCode) | 数据中间件：单表百亿级、自动分表、读写分离，支持 10 多种数据库。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.XCode?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.XCode) |
| [NewLife.Net](https://github.com/NewLifeX/NewLife.Net) | 高性能网络库：单机 177 万 pps、14.5 Gbps（TCP 1KB，2026-10 实测），400 万 Tcp 长连接。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Net?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Net) |
| [NewLife.Remoting](https://github.com/NewLifeX/NewLife.Remoting) | 协议通信与 RPC 框架，面向 CS 应用与物联网设备。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Remoting?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Remoting) |
| [NewLife.Agent](https://github.com/NewLifeX/NewLife.Agent) | 把 .NET 应用安装为操作系统守护进程：Windows 服务与 Linux systemd。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Agent?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Agent) |
| [NewLife.Templates](https://github.com/NewLifeX/NewLife.Zero) | `dotnet new` 项目模板：控制台、Web、WebApi、服务、数据与物联网。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Templates?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Templates) |
| **数据存储与消息** | | |
| [NewLife.Redis](https://github.com/NewLifeX/NewLife.Redis) | Redis 客户端：微秒级延迟、百万级吞吐，内置消息队列。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Redis?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Redis) |
| [NewLife.RocketMQ](https://github.com/NewLifeX/NewLife.RocketMQ) | 纯托管 RocketMQ 客户端，支持 Apache RocketMQ 与阿里云消息队列。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.RocketMQ?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.RocketMQ) |
| [NewLife.MQTT](https://github.com/NewLifeX/NewLife.MQTT) | MQTT 客户端与服务端，客户端支持阿里云物联网。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.MQTT?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.MQTT) |
| [NewLife.NovaDb](https://github.com/NewLifeX/NewLife.NovaDb) | C# 混合数据库：嵌入/网络双模，关系型、时序、消息队列与 KV 于一体。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.NovaDb?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.NovaDb) |
| [NewLife.MySql](https://github.com/NewLifeX/NewLife.MySql) | MySql 驱动与数据访问辅助层，基于 NewLife 数据栈实现。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.MySql?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.MySql) |
| [NewLife.TDengine](https://github.com/NewLifeX/NewLife.TDengine) | 纯托管 TDengine ADO.NET 驱动：REST、WebSocket 与原生 RPC 三种连接方式，零本机依赖。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.TDengine?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.TDengine) |
| [NewLife.Presto](https://github.com/NewLifeX/NewLife.Presto) | 纯 C# Presto/Trino ADO.NET 驱动，零第三方依赖，支持 XCode ORM 集成。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Presto?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Presto) |
| **Web 与分布式** | | |
| [NewLife.Cube](https://github.com/NewLifeX/NewLife.Cube) | 魔方快速开发平台：用户权限、SSO、OAuth 服务端与 CRUD 脚手架。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Cube?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Cube) |
| [NewLife.Cube.React](https://github.com/NewLifeX/NewLife.Cube.React) | 魔方前后端分离示例：WebAPI 后端 + Swagger + React/Vue/Blazor 前端。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Cube.React?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Cube.React) |
| [Stardust](https://github.com/NewLifeX/Stardust) | 星尘分布式服务平台：节点管理、APM、配置中心、注册中心与发布中心。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Stardust?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Stardust) |
| [AntJob](https://github.com/NewLifeX/AntJob) | 蚂蚁调度：分布式任务与实时数据平台，支持分片、重试与回溯补算。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.AntJob?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.AntJob) |
| **AI 与视觉** | | |
| [NewLife.AI](https://github.com/NewLifeX/NewLife.AI) | 统一接入 46 家大模型服务商，附带开箱即用的 ChatAI Web 对话应用。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.AI?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.AI) |
| [NewLife.Imaging](https://github.com/NewLifeX/NewLife.Imaging) | 纯托管图像基础库：像素模型、编解码契约、绘制与元数据，零原生依赖。 | — |
| [NewLife.Vision](https://github.com/NewLifeX/NewLife.Vision) | 视觉算法库：OCR、条码、目标检测与人脸识别，构建在 NewLife.Imaging 之上。 | — |
| [NewLife.ML](https://github.com/NewLifeX/NewLife.ML) | 面向 .NET 的表格机器学习：把数据库表与 Excel 变成可部署的预测与分类模型。 | — |
| **工业与物联网** | | |
| [NewLife.IoT](https://github.com/NewLifeX/NewLife.IoT) | IoT 标准库，定义物联网通信协议契约与设备抽象。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.IoT?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.IoT) |
| [NewLife.Modbus](https://github.com/NewLifeX/NewLife.Modbus) | Modbus TCP/RTU/ASCII，基于 NewLife.IoT 实现。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Modbus?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Modbus) |
| [NewLife.Siemens](https://github.com/NewLifeX/NewLife.Siemens) | 西门子 PLC 协议，基于 NewLife.IoT 实现。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Siemens?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Siemens) |
| [NewLife.Omron](https://github.com/NewLifeX/NewLife.Omron) | 欧姆龙 PLC 协议，基于 NewLife.IoT 实现。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Omron?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Omron) |
| [NewLife.Melsec](https://github.com/NewLifeX/NewLife.Melsec) | 三菱 Melsec PLC 协议，基于 NewLife.IoT 实现。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Melsec?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Melsec) |
| [NewLife.Schneider](https://github.com/NewLifeX/NewLife.Schneider) | 施耐德 PLC 通信驱动，基于 Modbus TCP。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Schneider?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Schneider) |
| [NewLife.OPC](https://github.com/NewLifeX/NewLife.OPC) | OPC 客户端，用于工业数据采集。 | — |
| [NewLife.BACnet](https://github.com/NewLifeX/NewLife.BACnet) | BACnet 楼宇自控协议栈。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.BACnet?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.BACnet) |
| [NewLife.LoRa](https://github.com/NewLifeX/NewLife.LoRa) | 超低功耗物联网远程通信协议 LoRaWAN。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.LoRa?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.LoRa) |
| [ZeroIoT](https://github.com/NewLifeX/ZeroIoT) | 开源轻量级 IoT 平台，含网关与设备管理。 | — |
| **车联网** | | |
| [NewLife.JT808](https://github.com/NewLifeX/NewLife.JT808) | JT/T 808 车辆定位协议：70+ 消息体，覆盖 2011/2013/2019 三个版本。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.JT808?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.JT808) |
| [NewLife.JT809](https://github.com/NewLifeX/NewLife.JT809) | JT/T 809 部标平台互联协议，面向运输管理部门。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.JT809?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.JT809) |
| [NewLife.JT1078](https://github.com/NewLifeX/NewLife.JT1078) | JT/T 1078 车载视频：RTP 解析、FLV/fMP4 转封装与直播推送。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.JT1078?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.JT1078) |
| **领域组件** | | |
| [NewLife.Office](https://github.com/NewLifeX/NewLife.Office) | 一个包覆盖 Excel、Word、PPT、PDF 等 15+ 文档格式。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Office?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Office) |
| [NewLife.Audio](https://github.com/NewLifeX/NewLife.Audio) | 跨平台音频：编解码、设备 IO、DSP、容器与流式处理。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Audio?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Audio) |
| [NewLife.Video](https://github.com/NewLifeX/NewLife.Video) | 视频编解码、封装格式、帧处理与流媒体。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Video?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Video) |
| [NewLife.Map](https://github.com/NewLifeX/NewLife.Map) | 百度/高德/腾讯/天地图统一接口，支持地理编码与坐标转换。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Map?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Map) |
| [NewLife.IP](https://github.com/NewLifeX/NewLife.IP) | IPv4 归属地：离线内存映射库 + 在线 API 双源。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.IP?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.IP) |
| [NewLife.Holiday](https://github.com/NewLifeX/NewLife.Holiday) | 中国假期识别库：内置每年假期与调休数据，支持农历节日，完全离线。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.Holiday?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.Holiday) |
| **工具与产品** | | |
| [CrazyCoder](https://github.com/NewLifeX/XCoder) | 码神工具：网络、串口、加解密、正则、Modbus 与 MQTT。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.XCoder?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.XCoder) |
| [NewLife.UnitTest](https://github.com/NewLifeX/NewLife.UnitTest) | 单元测试扩展库：测试基类、数据驱动与依赖注入辅助。 | [![NuGet](https://img.shields.io/nuget/dt/NewLife.UnitTest?style=flat-square&logo=nuget&label=downloads)](https://www.nuget.org/packages/NewLife.UnitTest) |
| [GitCandy](https://github.com/NewLifeX/GitCandy) | 自托管 Git 源代码管理系统。 | — |
| [LuckyClover](https://github.com/NewLifeX/LuckyClover) | 从低版本宿主启动时，自动安装匹配的 .NET 运行时。 | — |

> 徽章取各项目主包；主题包、扩展包与卫星包见对应 NuGet 页面。未在表中列出的 30 多个包（FTP、Office 扩展、各类协议驱动等）见 [NewLifeX 组织](https://github.com/NewLifeX) 与 [newlifex.com](https://newlifex.com)。

## 新生命开发团队

<img src="https://newlifex.com/logo.png" width="48" align="right" alt="NewLife" />

新生命团队成立于 2002 年，二十余年专注 .NET 与物联网技术生态，主导开源项目近百个（生态版图收录 44 个主干项目），为电力、物流、医疗、工控、互联网等行业提供软硬件一体化解决方案；以“学无先后达者为师”为信条。

开源组件在 NuGet 累计下载 <!--nuget-total:start-->6.48M<!--nuget-total:end--> 次（全生态口径，截至 2026-10）。

网站：https://newlifex.com · 开源组织：https://github.com/NewLifeX

<details>
<summary>微信公众号：智能大石头（扫码关注）</summary>

![智能大石头](https://newlifex.com/stone.jpg)

</details>

## 许可证

[MIT](LICENSE) © 2002-2026 新生命开发团队
