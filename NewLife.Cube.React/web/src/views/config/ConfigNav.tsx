/**
 * 配置中心导航（仿 MVC 版 _Object_Nav.cshtml）
 *
 * 魔方后台的配置控制器（基本设置/系统设置/星尘设置/数据中间件/魔方设置 + 更多配置：
 * 短信/邮件/OAuth/访问规则）在左侧菜单中全部隐藏，避免左侧菜单过多。
 * 进入任一配置页后，通过本组件在页面顶部一字排开切换各配置页。
 *
 * - 隐藏配置页在菜单树中标记 Visible=false，侧栏不渲染但参与菜单搜索；
 *   ConfigNav 仍由 findConfigCenter 按静态清单匹配，供路由/标题/面包屑复用。
 */
import { useMemo } from 'react';
import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import { t } from '@/i18n';

/** 配置页路径 → 显示名 */
export interface ConfigNavItem {
  /** 路由路径，如 /Admin/Core */
  path: string;
  /** 显示名，如 基本设置 */
  label: string;
}

/** 核心配置（对齐 MVC _Object_Nav.cshtml 主导航 + React 皮肤设置） */
export const CONFIG_NAV: ConfigNavItem[] = [
  { path: '/Admin/Core', label: t('基本设置') },
  { path: '/Admin/Sys', label: t('系统设置') },
  { path: '/Admin/Star', label: t('星尘设置') },
  { path: '/Admin/XCode', label: t('数据中间件') },
  { path: '/Admin/Cube', label: t('魔方设置') },
  { path: '/Admin/React', label: t('React设置') },
];

/** 更多配置（对齐 MVC _Object_Nav.cshtml 更多设置下拉） */
export const MORE_NAV: ConfigNavItem[] = [
  { path: '/Admin/SmsConfig', label: t('短信设置') },
  { path: '/Admin/MailConfig', label: t('邮件设置') },
  { path: '/Admin/OAuthConfig', label: t('OAuth设置') },
  { path: '/Admin/AccessRule', label: t('访问规则') },
];

/** 全部配置项 */
export const ALL_CONFIG_NAV: ConfigNavItem[] = [...CONFIG_NAV, ...MORE_NAV];

/**
 * 按路径查找配置项（精确或前缀匹配）
 *
 * 规则：`pathname === item.path` 或 `pathname.startsWith(item.path + '/')`，
 * 避免 /Admin/Cube 误匹配 /Admin/CubeXxx 之类的路径。
 *
 * @param path 路由路径（pathname，不含 query）
 * @returns 命中的配置项，未命中返回 undefined
 */
export function findConfigCenter(path: string): ConfigNavItem | undefined {
  const lower = path.toLowerCase();
  return ALL_CONFIG_NAV.find((item) => {
    const p = item.path.toLowerCase();
    return lower === p || lower.startsWith(p + '/');
  });
}

/** 判断是否为配置中心路径 */
export function isConfigCenterPath(path: string): boolean {
  return !!findConfigCenter(path);
}

/** 解析配置页标题（未命中返回 fallback） */
export function resolveConfigTitle(path: string, fallback = ''): string {
  return findConfigCenter(path)?.label || fallback;
}

export interface ConfigNavProps {
  /** 当前路由路径（pathname） */
  currentPath?: string;
}

/** 配置中心切换器：所有配置页一字排开（对齐 MVC _Object_Nav.cshtml 主导航） */
export default function ConfigNav({ currentPath }: ConfigNavProps) {
  const navigate = useNavigate();
  // 当前配置项：精确或前缀匹配
  const current = useMemo(() => findConfigCenter(currentPath || ''), [currentPath]);

  return (
    <div className="cube-config-nav">
      {ALL_CONFIG_NAV.map((item) => {
        const active = current?.path === item.path;
        return (
          <Button
            key={item.path}
            type={active ? 'primary' : 'text'}
            size="small"
            className="cube-config-nav-item"
            aria-current={active ? 'page' : undefined}
            data-config-path={item.path}
            onClick={() => navigate(item.path)}
          >
            {item.label}
          </Button>
        );
      })}
    </div>
  );
}
