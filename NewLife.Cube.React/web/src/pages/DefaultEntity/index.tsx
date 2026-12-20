/**
 * 动态实体页（catch-all）
 *
 * 对齐 Vue 皮肤 DefaultEntity.vue：根据当前路径在菜单树中匹配，
 * 命中 → 渲染通用列表页；表单类 URL（含 ?id= 或 /Edit 等后缀）→ 渲染表单页；未命中 → 404。
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Card, Spin } from 'antd';
import { useMenuStore } from '@/stores/menu';
import DefaultListPage from '@/views/list';
import FormPage from '@/views/form/FormPage';
import ExplainPage from '@/views/common/ExplainPage';
import ConfigNav, { findConfigCenter } from '@/views/config/ConfigNav';
import { routeToApiPrefix } from '@/utils/url';
import { isEntityMeta } from '@/utils/pageMeta';
import { isSpecialApiPath, isTenantMemberPath } from '@/utils/specialPage';
import { isFormPath } from '@/utils/route';
import { api } from '@/api';
import TenantMemberPage from '@/views/tenant/TenantMemberPage';
import NotFoundPage from '@/pages/NotFound';

type ProbeStatus = 'idle' | 'ok' | 'explain' | 'not-found';

/** 已知无实体元数据的接口型控制器：保留降级说明页（如首页 /Admin/Index 仅提供监控/工作台数据接口） */
function isKnownExplainPath(path: string): boolean {
  return /^\/admin\/index\/?$/i.test(path);
}

/** 后端返回了真实的对象元数据（无 list，但有 setting/editForm 等字段），区别于空响应/错误信封 */
function hasObjectMeta(res: unknown): boolean {
  if (!res || typeof res !== 'object') return false;
  const data = (res as { data?: unknown }).data;
  return !!data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data as object).length > 0;
}

export default function DefaultEntityPage() {
  const location = useLocation();
  // 订阅 flatMenus 而非 findMenu：findMenu 引用稳定不会触发重渲染，
  // 若菜单异步加载晚于本组件首次渲染，需在菜单就绪后重新匹配（否则误判 404）
  const flatMenus = useMenuStore((s) => s.flatMenus);
  const findMenu = useMenuStore((s) => s.findMenu);

  // 表单类 URL（/Edit /Add /New /Detail 后缀）按去掉后缀的实体路径匹配菜单与探测，
  // 否则 menu.path（/Admin/User）无法命中带后缀的路径，会误判 404
  const basePath = useMemo(() => location.pathname.replace(/\/+(edit|add|new|detail)$/i, ''), [location.pathname]);
  // flatMenus 是必要的重算触发源：findMenu 本身引用稳定，菜单异步就绪后需重新匹配
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const matched = useMemo(() => findMenu(basePath), [findMenu, flatMenus, basePath]);
  // 配置中心路径：配置控制器在左侧菜单隐藏，菜单树中不存在，需按静态清单特判
  const config = useMemo(() => findConfigCenter(location.pathname), [location.pathname]);

  // 隐藏菜单实体页（如 /Admin/UserOnline、/Admin/UserStat，控制器 [Menu(0,false)] 不在菜单树）：
  // 菜单未命中时探测后端 meta，含列表字段即按实体页渲染，否则 404
  const [probe, setProbe] = useState<{ path: string; status: ProbeStatus }>({ path: '', status: 'idle' });
  const probeStatus: ProbeStatus = probe.path === basePath ? probe.status : 'idle';
  useEffect(() => {
    if (matched || config) return;
    // 租户成员管理（K-03）：菜单默认隐藏且 Searchable=false，只能从租户页进入，直接放行
    if (isTenantMemberPath(basePath)) {
      setProbe({ path: basePath, status: 'ok' });
      return;
    }
    // 已知特殊页（如服务器信息 /Admin/Index/Main）：不探测 meta，直接放行给 DefaultListPage 按路径分发
    if (isSpecialApiPath(location.pathname)) {
      setProbe({ path: basePath, status: 'ok' });
      return;
    }
    let cancelled = false;
    setProbe({ path: basePath, status: 'idle' });
    api.page
      .getPage(routeToApiPrefix(basePath))
      .then((res) => {
        if (cancelled) return;
        // 实体元数据（含列表字段）→ 正常列表/表单页；
        // 已知接口型控制器或后端确实返回了对象元数据 → 保留降级说明页；其余未知路径 → 404
        if (isEntityMeta(res)) setProbe({ path: basePath, status: 'ok' });
        else if (isKnownExplainPath(basePath) || hasObjectMeta(res)) {
          setProbe({ path: basePath, status: 'explain' });
        } else {
          setProbe({ path: basePath, status: 'not-found' });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProbe({ path: basePath, status: isKnownExplainPath(basePath) ? 'explain' : 'not-found' });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [matched, config, basePath, location.pathname]);

  // 租户成员管理页（K-03/SPA-63）：必须在 hook 之后无条件判定，不额外探测实体 meta
  if (isTenantMemberPath(basePath)) {
    return <TenantMemberPage key={location.search} />;
  }

  if (!matched && !config) {
    // 探测中：加载占位
    if (probeStatus === 'idle') {
      return (
        <Card size="small" styles={{ body: { display: 'flex', justifyContent: 'center', padding: 48 } }}>
          <div role="status" aria-live="polite" aria-busy="true">
            <Spin />
          </div>
        </Card>
      );
    }
    // 未知路径（菜单未命中、后端无该实体元数据）显示 404 状态页
    if (probeStatus === 'not-found') return <NotFoundPage />;
    // 已知接口型/无元数据控制器保留降级说明页（H-07/SPA-54）
    if (probeStatus === 'explain') return <ExplainPage />;
    // 隐藏菜单实体页命中（meta 返回 JSON）或特殊页放行 → 按列表页渲染（DefaultListPage 内部再探测分发）
  }

  const title = config?.label || matched?.title || matched?.name || '';

  // 表单类路径（编辑/新增/详情）→ 表单页；列表/配置页 → 通用列表页
  const content = isFormPath(location.pathname, location.search) ? (
    <FormPage key={location.pathname + location.search} title={title} />
  ) : (
    <DefaultListPage key={matched?.path || config?.path || location.pathname} />
  );

  // 配置中心页：顶部渲染切换器（基本设置/系统设置/星尘设置/数据中间件/魔方设置 + 更多配置）
  if (config) {
    return (
      <>
        <ConfigNav currentPath={location.pathname} />
        {content}
      </>
    );
  }

  return content;
}
