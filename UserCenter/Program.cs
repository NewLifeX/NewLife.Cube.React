using NewLife.Cube;
using NewLife.Cube.React;
using NewLife.Cube.Services;
using NewLife.Log;

XTrace.UseConsole();

var builder = WebApplication.CreateBuilder(args);
var services = builder.Services;

// 引入星尘，设置监控中间件
var star = services.AddStardust();
//TracerMiddleware.Tracer = star?.Tracer;

//services.AddHttpContextAccessor();

services.AddCubeFileStorage("Cube");

services.AddControllers();

services.AddCube();

// 演示宿主：CI/本地可用环境变量临时开启多租户（只在本次进程生效，不写数据库；生产仍由设置中心控制）
if (Environment.GetEnvironmentVariable("CUBE_ENABLE_TENANT") == "1") CubeSetting.Current.EnableTenant = true;


////注册短信服务（默认使用Cube的阿里云）
//services.AddSmsVerifyCode();

var app = builder.Build();

app.UseCube(builder.Environment);

app.UseAuthorization();

app.MapControllerRoute(name: "default", pattern: "{controller=Index}/{action=Index}/{id?}");
app.MapControllers();

// UseVue 必须在 MapControllers 之后，确保 API endpoint 优先匹配，SPA 回退兜底
app.UseReact(builder.Environment);

app.RegisterService("UserCenter", null, builder.Environment.EnvironmentName, "/cube/info");

app.Run();
