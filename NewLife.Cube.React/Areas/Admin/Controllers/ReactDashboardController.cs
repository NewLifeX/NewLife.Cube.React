using System.ComponentModel;
using Microsoft.AspNetCore.Mvc;
using NewLife.Cube.ViewModels;
using NewLife.Web;
using XCode;
using XCode.Membership;
using XLog = XCode.Membership.Log;
using static XCode.Membership.Log;
using NewLife.Cube.Entity;

namespace NewLife.Cube.Areas.Admin.Controllers;

/// <summary>用户中心看板（React 皮肤专用端点）</summary>
/// <remarks>
/// 路由挂在 `dashboard` 下，与主库的 `[controller]` 路径不冲突。
/// 本页把热力矩阵交给 Chart.js（`renderer: "chartjs"`），趋势仍用默认 ECharts，
/// 用于验证「同一份契约被不同渲染器绘制」。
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
                new() { Key = "rtotal", Title = L.T("Total users"), Icon = "user", Color = "#409EFF", Url = "stats/users", Layout = new() { Span = 6 } },
                new() { Key = "rnews", Title = L.T("New users today"), Icon = "plus", Color = "#67C23A", Url = "stats/users", Layout = new() { Span = 6 } },
                new() { Key = "ronline", Title = L.T("Online users"), Icon = "connection", Color = "#E6A23C", Url = "stats/users", Layout = new() { Span = 6 } },
                new() { Key = "ractives", Title = L.T("Active users today"), Icon = "data-line", Color = "#F56C6C", Url = "stats/users", Layout = new() { Span = 6 } },
            },
            ["charts"] = new List<ChartItem>
            {
                // Chart.js：活跃度热力矩阵
                new() { Key = "heat", Title = L.T("Activity heatmap"), Mode = ChartModes.Card, Renderer = "chartjs", Layout = new() { Span = 24, Height = 300 }, Refresh = 300 },
                // ECharts：双轴折线
                new() { Key = "login", Title = L.T("Login trend (30 days)"), Mode = ChartModes.Card, Layout = new() { Span = 12, Height = 320 }, Refresh = 120 },
                // Chart.js：环形
                new() { Key = "source", Title = L.T("Access source"), Mode = ChartModes.Card, Renderer = "chartjs", Layout = new() { Span = 12, Height = 320 }, Refresh = 300 },
                // ECharts：柱状
                new() { Key = "jobs", Title = L.T("Job executions"), Mode = ChartModes.Card, Layout = new() { Span = 12, Height = 300 }, Refresh = 120 },
                // Chart.js：多轴折线
                new() { Key = "growth", Title = L.T("User growth"), Mode = ChartModes.Card, Renderer = "chartjs", Layout = new() { Span = 12, Height = 300 }, Refresh = 300 },
            },
        },
    };

    /// <summary>指标卡取数</summary>
    /// <param name="key">指标组标识</param>
    /// <returns>指标字典</returns>
    [DisplayName("Stats {type}")]
    [EntityAuthorize]
    [HttpGet("/api/[area]/[controller]/stats/{key}")]
    public Object Stats(String key) => key?.ToLowerInvariant() switch
    {
        "users" => BuildUserStats(),
        var _ => throw new XException("Stats [{0}] not found.", key),
    };

    /// <summary>单张图表取数</summary>
    /// <param name="key">图表标识</param>
    /// <returns>对应渲染器的配置</returns>
    [DisplayName("Chart {type}")]
    [EntityAuthorize]
    [HttpGet("/api/[area]/[controller]/chart/{key}")]
    public Object Chart(String key) => key?.ToLowerInvariant() switch
    {
        "heat" => BuildHeatmapChartJs(),
        "login" => BuildLoginTrend(),
        "source" => BuildSourceChartJs(),
        "jobs" => BuildJobBars(),
        "growth" => BuildGrowthChartJs(),
        var _ => throw new XException("Chart [{0}] not found.", key),
    };

    #region 取数实现
    private Object BuildUserStats()
    {
        var today = DateTime.Today;
        return new Dictionary<String, Object>
        {
            ["rtotal"] = new { value = XCode.Membership.User.Meta.Count.ToString("n0") },
            ["rnews"] = new { value = CountUsers(today, today.AddDays(1)).ToString("n0") },
            ["ronline"] = new { value = CountOnlineUsers().ToString("n0") },
            ["ractives"] = new { value = CountActiveUsers(today).ToString("n0") },
        };
    }

    private static Int32 CountUsers(DateTime start, DateTime end)
    {
        try { return (Int32)XCode.Membership.User.FindCount(XCode.Membership.User._.RegisterTime.Between(start, end), null, null, 0, 0); }
        catch { return 0; }
    }

    private static Int32 CountOnlineUsers()
    {
        try { return UserOnline.Meta.Count; } catch { return 0; }
    }

    private static Int32 CountActiveUsers(DateTime day)
    {
        try { return (Int32)XLog.FindCount(XLog._.CreateTime.Between(day, day.AddDays(1)) & XLog._.Action == LogActions.Login, null, null, 0, 0); }
        catch { return 0; }
    }

    private static List<XLog> LoadRecentLogs()
    {
        try { return XLog.FindAll(XLog._.CreateTime.Between(DateTime.Today.AddDays(-7), DateTime.Today.AddDays(1)), null, null, 0, 0).ToList(); }
        catch { return []; }
    }

    /// <summary>热力配色：0 为浅灰，越高越接近主色</summary>
    private static String HeatColor(Double ratio)
    {
        if (ratio < 0) ratio = 0;
        if (ratio > 1) ratio = 1;
        var r = (Int32)(235 - 171 * ratio);
        var g = (Int32)(237 - 100 * ratio);
        var b = (Int32)(245 - 4 * ratio);
        return $"rgba({r}, {g}, {b}, {(0.25 + 0.75 * ratio).ToString("0.##")})";
    }

    /// <summary>活跃度热力：7 天 × 24 小时</summary>
    private Object BuildHeatmapChartJs()
    {
        var logs = LoadRecentLogs();
        var buckets = new Dictionary<(String Day, Int32 Hour), Int32>();
        foreach (var log in logs)
        {
            var k = (log.CreateTime.ToString("MM-dd"), log.CreateTime.Hour);
            buckets[k] = buckets.TryGetValue(k, out var v) ? v + 1 : 1;
        }

        var days = Enumerable.Range(0, 7).Select(i => DateTime.Today.AddDays(-6 + i).ToString("MM-dd")).ToArray();
        var max = buckets.Count > 0 ? buckets.Values.Max() : 1;
        if (max <= 0) max = 1;

        var data = new List<Object>();
        foreach (var day in days)
        {
            for (var hour = 0; hour < 24; hour++)
            {
                buckets.TryGetValue((day, hour), out var count);
                data.Add(new { x = hour.ToString("00"), y = day, v = count, color = HeatColor(count * 1.0 / max) });
            }
        }

        // Chart.js matrix：每个点自带背景色（服务端算好，Chart.js 不接受函数）
        var colors = data.Select(e => e.GetType().GetProperty("color")!.GetValue(e)).ToArray();
        var datasets = new List<Object>
        {
            new
            {
                label = L.T("Log count"),
                data,
                backgroundColor = colors,
                borderColor = colors,
                borderWidth = 1,
                width = 16,
                height = 16,
            },
        };

        return new
        {
            type = "matrix",
            data = new { datasets },
            options = new
            {
                plugins = new { legend = new { display = false } },
                scales = new
                {
                    x = new { type = "category", labels = Enumerable.Range(0, 24).Select(h => h.ToString("00")).ToArray() },
                    y = new { type = "category", labels = days },
                },
            },
        };
    }

    /// <summary>登录趋势：近 30 天，ECharts 双轴折线</summary>
    private Object BuildLoginTrend()
    {
        var (start, end) = (DateTime.Today.AddDays(-30), DateTime.Today.AddDays(1));
        var days = new List<DateTime>();
        for (var d = start; d < end; d = d.AddDays(1)) days.Add(d);

        var logins = new Dictionary<DateTime, Int32>();
        var actives = new Dictionary<DateTime, Int32>();
        try
        {
            foreach (var g in XLog.FindAll(XLog._.CreateTime.Between(start, end), null, null, 0, 0).GroupBy(e => e.CreateTime.Date))
            {
                logins[g.Key] = g.Count();
                actives[g.Key] = g.Select(e => e.UserName).Where(e => !e.IsNullOrEmpty()).Distinct().Count();
            }
        }
        catch { /* 日志表不可用：空曲线 */ }

        return new
        {
            tooltip = new { trigger = "axis" },
            legend = new { top = 0, data = new[] { L.T("Sign-ins"), L.T("Active") } },
            grid = new { left = "3%", right = "4%", top = 40, bottom = "3%", containLabel = true },
            xAxis = new { type = "category", data = days.Select(e => e.ToString("MM-dd")).ToArray() },
            yAxis = new Object[]
            {
                new { type = "value", name = L.T("Sign-ins") },
                new { type = "value", name = L.T("Users"), position = "right" },
            },
            series = new Object[]
            {
                new { name = L.T("Sign-ins"), type = "line", smooth = true, symbolSize = 4, areaStyle = new { opacity = 0.18 }, data = days.Select(e => logins.TryGetValue(e, out var v) ? v : 0).ToArray() },
                new { name = L.T("Active"), type = "line", smooth = true, symbolSize = 4, yAxisIndex = 1, data = days.Select(e => actives.TryGetValue(e, out var v) ? v : 0).ToArray() },
            },
        };
    }

    /// <summary>访问来源：按 IP 聚合，Chart.js 环形</summary>
    private Object BuildSourceChartJs()
    {
        var groups = LoadRecentLogs()
            .Where(e => !e.CreateIP.IsNullOrEmpty())
            .GroupBy(e => e.CreateIP.StartsWith("::1") || e.CreateIP.StartsWith("127.") ? L.T("Local") : e.CreateIP)
            .Select(g => new { name = g.Key, value = g.Count() })
            .OrderByDescending(e => e.value).Take(6).ToList();

        return new
        {
            type = "doughnut",
            data = new
            {
                labels = groups.Select(e => e.name).ToArray(),
                datasets = new Object[] { new { data = groups.Select(e => e.value).ToArray() } },
            },
            options = new { plugins = new { legend = new { position = "bottom" } } },
        };
    }

    /// <summary>作业启用分布：ECharts 柱状</summary>
    private Object BuildJobBars()
    {
        var names = new List<String>();
        var values = new List<Int32>();
        try
        {
            foreach (var g in CronJob.FindAll(null, null, null, 0, 0).GroupBy(e => e.Enable ? L.T("Enabled") : L.T("Disabled")))
            {
                names.Add(g.Key);
                values.Add(g.Count());
            }
        }
        catch { /* 作业表不可用 */ }

        return new
        {
            tooltip = new { trigger = "axis" },
            grid = new { left = "3%", right = "4%", top = 20, bottom = "3%", containLabel = true },
            xAxis = new { type = "category", data = names.ToArray() },
            yAxis = new { type = "value", minInterval = 1 },
            series = new Object[] { new { type = "bar", barMaxWidth = 40, data = values.ToArray(), label = new { show = true, position = "top" } } },
        };
    }

    /// <summary>用户增长：Chart.js 多轴折线</summary>
    private Object BuildGrowthChartJs()
    {
        var days = Enumerable.Range(0, 30).Select(i => DateTime.Today.AddDays(-29 + i)).ToArray();
        var news = days.Select(d => CountUsers(d, d.AddDays(1))).ToArray();

        return new
        {
            type = "line",
            data = new
            {
                labels = days.Select(d => d.ToString("MM-dd")).ToArray(),
                datasets = new Object[]
                {
                    new { label = L.T("New users"), data = news, borderWidth = 2, tension = 0.35, fill = true, yAxisID = "y" },
                    new { label = L.T("Cumulative"), data = news.Select((v, i) => news.Take(i + 1).Sum()).ToArray(), borderWidth = 2, borderDash = new[] { 6, 4 }, tension = 0.35, yAxisID = "y1" },
                },
            },
            options = new
            {
                interaction = new { mode = "index", intersect = false },
                plugins = new { legend = new { position = "top" } },
                scales = new
                {
                    y = new { position = "left", beginAtZero = true },
                    y1 = new { position = "right", beginAtZero = true, grid = new { drawOnChartArea = false } },
                },
            },
        };
    }
    #endregion
}
