using System.ComponentModel;
using Microsoft.AspNetCore.Mvc;
using NewLife.Cube.ViewModels;
using NewLife.Web;
using XCode;
using XCode.Membership;

namespace NewLife.Cube.Areas.Admin.Controllers;

/// <summary>用户中心看板（React 皮肤）</summary>
/// <remarks>
/// 与 Vue 看板共用同一套可视化契约与**同一批取数接口**（Doc/Api/图表模块.md §4.3）：
/// 用户指标取 `Admin/User/stats/overview`，登录趋势取 `Admin/User/chart/logins`，
/// 角色分布取 `Admin/User/chart/roles`，统计取 `Admin/UserStat/chart/logins`，
/// 日志指标与图表取 `Admin/Log/...`。
///
/// 差异只在**渲染器**：本皮肤把日志分类占比交给 Chart.js（热力/环形等轻量图），
/// 其余用默认 ECharts，与 Vue 侧在同一接口上换渲染器，验证契约与渲染器解耦。
/// </remarks>
[AdminArea]
[Description("用户中心看板（React 皮肤）")]
[Menu(99, false, Icon = "Dashboard", Mode = MenuModes.Admin | MenuModes.Tenant, LastUpdate = "20261212")]
public class ReactDashboardController : ControllerBaseX
{
    /// <summary>页面可视化声明</summary>
    /// <returns>charts 与 cards 两个键</returns>
    [DisplayName("Visual {type}")]
    [EntityAuthorize]
    [HttpGet("/api/[area]/[controller]/meta")]
    public ApiResponse<Object> Meta() => new()
    {
        Data = new Dictionary<String, Object>
        {
            ["cards"] = new List<CardItem>
            {
                // 复用 Admin/User/stats/overview；Key 与接口返回的键一致（total/news/online/actives）
                new() { Key = "total", Title = L.T("Total users"), Icon = "user", Color = "#409EFF", Url = "/api/Admin/User/stats/overview", Link = "/Admin/User", Layout = new() { Span = 4 }, Refresh = 120 },
                new() { Key = "news", Title = L.T("New users today"), Icon = "plus", Color = "#67C23A", Url = "/api/Admin/User/stats/overview", Link = "/Admin/User", Layout = new() { Span = 4 }, Refresh = 300 },
                new() { Key = "online", Title = L.T("Online users"), Icon = "connection", Color = "#E6A23C", Url = "/api/Admin/User/stats/overview", Link = "/Admin/UserOnline", Layout = new() { Span = 4 }, Refresh = 60 },
                new() { Key = "actives", Title = L.T("Active users today"), Icon = "data-line", Color = "#F56C6C", Url = "/api/Admin/User/stats/overview", Link = "/Admin/User", Layout = new() { Span = 4 }, Refresh = 120 },
                // 复用 Admin/Log/stats/overview；Key 与接口返回一致（total/rate/logs…）
                new() { Key = "logs", Title = L.T("Log count"), Icon = "document", Color = "#909399", Url = "/api/Admin/Log/stats/summary", Link = "/Admin/Log", Layout = new() { Span = 4 }, Refresh = 120 },
                new() { Key = "rate", Title = L.T("Success ratio"), Icon = "histogram", Color = "#409EFF", Url = "/api/Admin/Log/stats/summary", Link = "/Admin/Log", Layout = new() { Span = 4 }, Refresh = 120 },
            },
            ["charts"] = new List<ChartItem>
            {
                // 复用 Admin/User/chart/logins：30 天登录趋势（ECharts）
                new() { Key = "login", Title = L.T("Login trend (30 days)"), Url = "/api/Admin/User/chart/logins", Mode = ChartModes.Card, Layout = new() { Span = 12, Height = 320 }, Refresh = 300 },
                // 复用 Admin/UserStat/chart/logins：key 与其 GetChartItems 声明的 logins 一致，改名会返回 Chart [key] not found
                new() { Key = "stat", Title = L.T("User statistics"), Url = "/api/Admin/UserStat/chart/logins", Mode = ChartModes.Card, Layout = new() { Span = 12, Height = 320 }, Refresh = 300 },
                // 复用 Admin/User/chart/roles：角色分布（ECharts 环形）
                new() { Key = "roles", Title = L.T("Users by role"), Url = "/api/Admin/User/chart/roles", Mode = ChartModes.Card, Layout = new() { Span = 8, Height = 300 }, Refresh = 300 },
                // 复用 Admin/Log/chart/actions：操作 TOP10（AntV 柱，请求带 renderer=antv）
                new() { Key = "actions", Title = L.T("Top actions"), Url = "/api/Admin/Log/chart/actions", Mode = ChartModes.Card, Renderer = "antv", Layout = new() { Span = 8, Height = 300 }, Refresh = 120 },
                // 复用 Admin/Log/chart/category：日志分类占比（Chart.js 环形，验证轻量渲染器）
                new() { Key = "category", Title = L.T("Category ratio"), Url = "/api/Admin/Log/chart/category", Mode = ChartModes.Card, Renderer = "chartjs", Layout = new() { Span = 8, Height = 300 }, Refresh = 120 },
                // 复用 Admin/User/chart/growth：月度新增（AntV 柱）
                new() { Key = "growth", Title = L.T("User growth by month"), Url = "/api/Admin/User/chart/growth", Mode = ChartModes.Card, Renderer = "antv", Layout = new() { Span = 12, Height = 300 }, Refresh = 300 },
                // 复用 Admin/Log/chart/trend：日志按天趋势（Chart.js 折线）
                new() { Key = "logTrend", Title = L.T("Log trend"), Url = "/api/Admin/Log/chart/trend", Mode = ChartModes.Card, Renderer = "chartjs", Layout = new() { Span = 12, Height = 300 }, Refresh = 120 },
            },
        },
    };
}
