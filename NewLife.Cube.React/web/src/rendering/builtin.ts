/**
 * 内置页面扩展注册（启动时执行一次）
 *
 * 注册表是模块级 Map，必须在应用渲染前完成副作用导入。
 */
import '@/views/user/register';
// 地区页搜索与树形呈现（/Cube/Area）
import '@/views/area/register';
// 租户列表行「成员」入口（SPA-63r）
import '@/views/tenant/register';

export {};
