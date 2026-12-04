/**
 * AI 助手（右下角对话面板，对齐 Vue 皮肤 components/ai/AiAssistant.vue + MVC ai-assistant.js）
 *
 * 协议：POST /Ai/AiChat（body 携带 area/controller 目标页面 + sessionId 会话号）→ SSE
 *   {type: content_delta|tool_call_start|tool_call_done|tool_call_error|run_js|error}
 * 能力：
 * - AISwitch 开关门控：GetAiConfig 读取，关闭时不渲染（对齐 Vue v-if="enabled"）
 * - 会话管理：sessionStorage 按页面隔离，SPA 路由切换自动切换，多轮共享历史
 * - 快捷指令：按页面类型一键任务（分析当前数据 / 帮我填表 / 系统诊断）
 * - run_js 浏览器操作：执行后端下发脚本，POST /Ai/OperationResult 回传（AI-10）
 * - fill_form 表单填充：派发 cube:ai-fill-form 事件，表单页监听 setFieldsValue
 * - think 深度推理开关 + 最大化/清空会话
 * - 流式渲染 Markdown；结束后渲染 Mermaid 图表（CDN 懒加载）
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Button, Checkbox, Input, Space, Tooltip } from 'antd';
import {
  CloseOutlined,
  DeleteOutlined,
  FullscreenExitOutlined,
  FullscreenOutlined,
  RobotOutlined,
  SendOutlined,
} from '@ant-design/icons';
import { useLocation } from 'react-router-dom';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { api } from '@/api';
import { getConfig } from '@/configure';
import { getCurrentLanguage, t } from '@/i18n';
import { useSiteStore } from '@/stores/site';
import { caseInsensitive } from '@/utils/caseInsensitive';
import { encodeAiQuery, getAiListQuery, resolveAiTarget, resolvePageKind, resolveRecordId, type AiPageKind } from './aiContext';
import { renderMermaidBlocks } from './mermaidRenderer';

interface ChatMsg {
  id: number;
  type: 'user' | 'assistant';
  html: string;
}

interface ToolCard {
  id: string;
  name: string;
  status: 'start' | 'done' | 'error';
}

/** AI 助手配置（/Cube/GetAiConfig 返回，FastJson camelCase） */
interface AiConfigPayload {
  /** AI 总开关（后端返回 aiSwitch；兼容历史大小写键） */
  aiSwitch?: boolean;
  aISwitch?: boolean;
  AISwitch?: boolean;
  /** 主色 */
  aiPrimaryColor?: string;
  aIPrimaryColor?: string;
  /** 辅色 */
  aiSecondaryColor?: string;
  aISecondaryColor?: string;
  /** Mermaid 图表库 CDN 地址 */
  mermaidUrl?: string;
}

let seq = 0;

/** HTML 转义，防止用户输入被当作标记注入（用户消息回显时使用） */
function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

/** 页面会话键：/Admin/User → 'Admin/User' */
function pageKeyOf(pathname: string): string {
  return pathname.replace(/^\//, '') || '/';
}

/** 读取或创建当前页面的会话号（sessionStorage 按标签页×页面隔离，多轮对话共享历史） */
function loadSessionId(key: string): string {
  let sid = sessionStorage.getItem('cube-ai-session:' + key);
  if (!sid) {
    sid = 's' + Date.now() + Math.random().toString(16).substring(2, 8);
    sessionStorage.setItem('cube-ai-session:' + key, sid);
  }
  return sid;
}

/** 序列化 run_js 脚本执行结果，处理循环引用/函数等无法 JSON 化的值 */
function serializeResult(v: unknown): string {
  if (v === undefined) return 'undefined';
  if (v === null) return 'null';
  if (typeof v === 'function') return '[Function]';
  if (typeof v === 'symbol' || typeof v === 'bigint') return String(v);
  if (typeof v === 'object') {
    try {
      const s = JSON.stringify(v);
      return s === undefined ? String(v) : s;
    } catch {
      return String(v);
    }
  }
  return JSON.stringify(v);
}

/** 是否表单类路径由 utils/route 的 isFormPath 统一判定，避免 `?userId=` 被误判为表单页 */

/** 页面是否含表单（antd Form 渲染 <form class="ant-form">，字段控件无 name 属性，按容器判定）。
 * 列表页本身没有 Form（搜索栏不是 Form），但弹窗表单打开时会存在；
 * 因此列表页检测到表格时不再按 DOM 表单判定，避免误把列表页当表单页。 */
function hasFormControls(): boolean {
  return !!document.querySelector('form.ant-form, .ant-form');
}

/** 列表页是否已渲染表格 */
function hasTable(): boolean {
  return !!document.querySelector('.ant-table');
}

/** 服务端点地址：跨域部署（baseUrl 为完整地址）时拼接 origin，剥离末尾 /api 前缀；同源部署保持根路径 */
function serviceUrl(path: string): string {
  const base = (getConfig().request.baseUrl ?? '').replace(/\/+$/, '');
  if (/^https?:\/\//i.test(base)) return `${base.replace(/\/api$/i, '')}${path}`;
  return path;
}

/** AI 端点请求头：令牌 + 当前语言 + 站点附加头（多租户 X-Tenant 等），与统一请求库同口径 */
function buildAiHeaders(json = false): Record<string, string> {
  const extra = getConfig().request.additionalRequestHeaders;
  const headers: Record<string, string> = {
    'Accept-Language': getCurrentLanguage(),
    ...(!extra ? {} : typeof extra === 'function' ? extra() : extra),
  };
  const token = api.tokenManager.getToken();
  if (token) headers.Authorization = `${getConfig().request.tokenHeaderPrefix ?? 'Bearer '}${token}`;
  if (json) headers['Content-Type'] = 'application/json';
  return headers;
}

/** 从 /Cube/GetAiConfig 加载 AI 配置：开关门控 + 配色 + Mermaid CDN 地址 */
async function loadAiConfig(): Promise<AiConfigPayload> {
  try {
    const res = await api.client.get('/Cube/GetAiConfig');
    return ((res.data as { data?: AiConfigPayload })?.data ?? {}) as AiConfigPayload;
  } catch {
    return {};
  }
}

export default function AiAssistant() {
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [tools, setTools] = useState<ToolCard[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [think, setThink] = useState(false);
  /** AI 总开关：AISwitch 关闭时不渲染悬浮球（对齐 Vue） */
  const [enabled, setEnabled] = useState(false);
  /** 站点级 AI 能力（/Cube/Site features.ai.enabled）：明确关闭时同样隐藏入口 */
  const siteAiEnabled = useSiteStore((s) => s.config?.features?.ai?.enabled);
  /** AI 配色（/Cube/GetAiConfig，空值回退皮肤设计令牌） */
  const [aiPrimary, setAiPrimary] = useState('');
  const [aiSecondary, setAiSecondary] = useState('');
  /** 最大化状态，localStorage 持久化，重开面板自动恢复 */
  const [maximized, setMaximized] = useState(() => localStorage.getItem('cube-ai-maximized') === '1');
  const bodyRef = useRef<HTMLDivElement>(null);
  const mermaidUrlRef = useRef('');
  const sessionIdRef = useRef('');

  /** 页面会话键（路由切换时更新，驱动会话切换） */
  const [pageKey, setPageKey] = useState(() => pageKeyOf(location.pathname));

  // 页面类型上下文：list / form / detail，及编辑态与记录编号
  const [pageKind, setPageKind] = useState<AiPageKind>(() => resolvePageKind(location.pathname, location.search));
  const [recordId, setRecordId] = useState(() => resolveRecordId(location.pathname, location.search));
  const isEdit = recordId > 0 || pageKind === 'detail';

  // 目标页面标识：剔除 Edit/Add/New/Detail 动作段，kebab 路由也归一化为控制器名
  const target = useMemo(() => resolveAiTarget(location.pathname), [location.pathname]);

  /** 根元素 CSS 变量：后端配置的 AI 主/辅色驱动悬浮球、面板头与用户气泡 */
  const aiStyle = useMemo(
    () =>
      ({
        '--ai-primary': aiPrimary || undefined,
        '--ai-secondary': aiSecondary || undefined,
      }) as CSSProperties,
    [aiPrimary, aiSecondary],
  );

  // 路由切换 → 切换会话键（组件常驻不重挂载）
  useEffect(() => {
    setPageKey(pageKeyOf(location.pathname));
  }, [location.pathname]);

  // 会话号随页面键切换
  useEffect(() => {
    sessionIdRef.current = loadSessionId(pageKey);
  }, [pageKey]);

  // 加载 AI 配置（开关门控 + 配色 + Mermaid CDN）
  useEffect(() => {
    let cancelled = false;
    void loadAiConfig().then((raw) => {
      if (cancelled) return;
      // 服务端字段大小写可能变化（aiSwitch/AISwitch），统一按大小写不敏感读取
      const cfg = caseInsensitive(raw);
      setEnabled(!!cfg.aiSwitch);
      setAiPrimary(String(cfg.aiPrimaryColor ?? ''));
      setAiSecondary(String(cfg.aiSecondaryColor ?? ''));
      mermaidUrlRef.current = String(cfg.mermaidUrl ?? '');
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // 页面上下文：URL 判定为主，配置页等无实体表单页用 DOM 探测兜底
  useEffect(() => {
    const routeKind = resolvePageKind(location.pathname, location.search);
    // 列表页带表格时不按 DOM 表单判定，避免打开新增/编辑弹窗后误判为表单页
    const kind = routeKind === 'list' && !hasTable() && hasFormControls() ? 'form' : routeKind;
    setPageKind(kind);
    setRecordId(resolveRecordId(location.pathname, location.search));
  }, [location.pathname, location.search, open]);

  const scrollBottom = () => {
    requestAnimationFrame(() => {
      if (bodyRef.current) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    });
  };

  const renderMarkdown = (text: string): string => {
    if (!text) return '';
    try {
      const html = marked.parse(text, { breaks: true, gfm: true }) as string;
      return DOMPurify.sanitize(html);
    } catch {
      // 渲染异常降级纯文本，不能把 Markdown 错误显示成 AI 调用失败
      return escapeHtml(text).replace(/\r?\n/g, '<br/>');
    }
  };

  /** 切换最大化，状态持久化，重开面板自动恢复 */
  const toggleMaximize = () => {
    setMaximized((m) => {
      const next = !m;
      localStorage.setItem('cube-ai-maximized', next ? '1' : '0');
      return next;
    });
    scrollBottom();
  };

  /** 清空当前页面会话（不影响其他页面） */
  const handleClear = () => {
    setMessages([]);
    setTools([]);
    const key = pageKeyOf(location.pathname);
    sessionStorage.removeItem('cube-ai-session:' + key);
    sessionIdRef.current = loadSessionId(key);
  };

  /** 回传浏览器操作结果到全局 AI 控制器，完成等待中的工具调用 */
  const postOperationResult = async (checkpointId: string, result: string) => {
    try {
      await fetch(serviceUrl('/Ai/OperationResult'), {
        method: 'POST',
        headers: buildAiHeaders(true),
        body: JSON.stringify({ checkpointId, result }),
      });
    } catch {
      // 回传失败忽略，后端会超时自动失败
    }
  };

  /** 处理后端下发的 run_js 事件：执行脚本并回传结果 */
  const handleRunJs = (json: Record<string, unknown>) => {
    const checkpointId = String(json.checkpointId ?? '');
    const script = String(json.script ?? '');
    let result: string;
    try {
      // 模型可能下发表达式（document.title）或多语句/显式 return 脚本：
      // 先按表达式求值，语法不合法再按语句块执行；仅语法错误时回退，避免副作用脚本被执行两次
      let v: unknown;
      try {
        const fn = new Function(`return (${script})`);
        v = fn();
      } catch (e) {
        if (!(e instanceof SyntaxError)) throw e;
        const fn = new Function(script);
        v = fn();
      }
      result = JSON.stringify({ ok: true, value: serializeResult(v) });
    } catch (e) {
      result = JSON.stringify({ ok: false, error: (e as Error)?.message || String(e) });
    }
    // 结果过大时截断，避免请求体膨胀
    if (result.length > 8192) result = result.substring(0, 8192);
    void postOperationResult(checkpointId, result);
  };

  /** 处理工具事件（规范协议：tool_call_start / tool_call_done / tool_call_error） */
  const handleToolEvent = (status: 'start' | 'done' | 'error', json: Record<string, unknown>) => {
    const toolId = String(json.toolCallId ?? json.id ?? '');
    const name = String(json.name ?? json.tool ?? t('工具'));
    // 后端对同一工具调用会发两次 tool_call_start（一次无参数、一次带参数），按 toolId 去重避免重复卡片
    setTools((prev) => {
      const exist = prev.find((t) => t.id === toolId);
      if (status === 'start') {
        if (exist) return prev.map((t) => (t.id === toolId ? { ...t, name: name || t.name, status: 'start' } : t));
        return [...prev, { id: toolId, name, status }];
      }
      return prev.map((t) => (t.id === toolId ? { ...t, status } : t));
    });
    // fill_form 完成 → 派发事件，宿主表单页监听后填充
    if (status === 'done' && name === 'fill_form' && json.result) {
      try {
        const data = caseInsensitive(
          JSON.parse(String(json.result)) as {
            kind?: string;
            values?: Record<string, unknown>;
            skipped?: string[];
          },
        );
        if (data?.kind === 'fill_form' && data.values) {
          window.dispatchEvent(
            new CustomEvent('cube:ai-fill-form', { detail: { values: data.values, skipped: data.skipped ?? [] } }),
          );
        }
      } catch {
        // 解析失败忽略
      }
    }
  };

  const handleSend = async (prefill?: string) => {
    const text = (prefill ?? input).trim();
    if (!text || streaming) return;
    setInput('');
    setStreaming(true);

    // 用户消息需回显文本（转义后渲染），否则气泡为空、发送无反馈
    const userMsg: ChatMsg = { id: ++seq, type: 'user', html: escapeHtml(text) };
    const assistMsg: ChatMsg = { id: ++seq, type: 'assistant', html: '' };
    setMessages((prev) => [...prev, userMsg, assistMsg]);
    let full = '';

    const updateAssist = (html: string) => {
      setMessages((prev) => prev.map((m) => (m.id === assistMsg.id ? { ...m, html } : m)));
    };

    try {
      const resp = await fetch(serviceUrl('/Ai/AiChat'), {
        method: 'POST',
        headers: buildAiHeaders(true),
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          message: text,
          page: pageKind,
          mode: isEdit ? 'edit' : 'add',
          id: recordId,
          // 列表页当前筛选条件（Base64），AI 数据工具据此分析筛选后的数据
          query: encodeAiQuery(getAiListQuery(location.pathname)),
          area: target.area,
          controller: target.controller,
          url: location.pathname,
          think,
        }),
      });
      if (!resp.ok) {
        // 非 2xx：读 JSON 或纯文本错误
        const body = await resp.text();
        let msg = `HTTP ${resp.status}`;
        if (body) {
          try {
            const data = caseInsensitive(JSON.parse(body) as { message?: string; data?: unknown });
            if (data?.message) msg = data.message;
          } catch {
            // 非 JSON 响应体，保留 HTTP 状态码
          }
        }
        throw new Error(msg);
      }

      // 区分 SSE 与 JSON 错误：后端失败时返回 application/json（如 AISwitch 关闭），SSE 为 text/event-stream。
      // 若 HTTP 200 但非 SSE，整读 JSON 解析错误消息，避免"发消息无响应"静默吞错
      const ct = resp.headers.get('content-type') || '';
      if (!ct.includes('text/event-stream')) {
        const body = await resp.text();
        let msg = t('AI 请求失败');
        if (body) {
          try {
            const data = caseInsensitive(JSON.parse(body) as { message?: string; data?: unknown });
            if (data?.message) msg = data.message;
            else if (typeof data?.data === 'string' && data.data) msg = data.data;
          } catch {
            // 非 JSON 响应体，保留通用错误
          }
        }
        throw new Error(msg);
      }
      if (!resp.body) throw new Error(t('AI 请求失败'));

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          const lineText = line.trim();
          if (!lineText.startsWith('data:')) continue;
          let json: Record<string, unknown>;
          try {
            json = caseInsensitive(JSON.parse(lineText.substring(5).trim()) as Record<string, unknown>);
          } catch {
            continue;
          }
          if (!json) continue;
          if (json.type === 'content_delta') {
            full += String(json.content ?? '');
            updateAssist(renderMarkdown(full));
            scrollBottom();
          } else if (json.type === 'tool_call_start') {
            handleToolEvent('start', json);
          } else if (json.type === 'tool_call_done') {
            handleToolEvent('done', json);
          } else if (json.type === 'tool_call_error') {
            handleToolEvent('error', json);
          } else if (json.type === 'run_js') {
            handleRunJs(json);
          } else if (json.type === 'error') {
            updateAssist(`<span style="color:var(--cube-danger)">⚠️ ${String(json.message ?? t('AI 调用失败'))}</span>`);
            scrollBottom();
          }
          // message_start / message_done / thinking_delta / heartbeat 规范事件无需处理，忽略
        }
      }
    } catch (err) {
      updateAssist(
        `<span style="color:var(--cube-danger)">⚠️ ${(err as Error)?.message || t('请求失败')}</span><br/><small>${t('请确认 AI 服务已启用（系统设置中开启 AISwitch）')}</small>`,
      );
    } finally {
      setTools((prev) => prev.map((tool) => (tool.status === 'start' ? { ...tool, status: 'error', name: tool.name + t('（中断）') } : tool)));
      setStreaming(false);
      // 渲染 Mermaid 图表
      requestAnimationFrame(() => {
        if (bodyRef.current) renderMermaidBlocks(bodyRef.current, mermaidUrlRef.current);
      });
    }
  };

  /** 快捷指令：按页面类型一键任务 */
  const quickActions = useCallback((): { label: string; prompt: string }[] => {
    const diagnose = { label: t('🩺 系统诊断'), prompt: t('检查系统运行状态') };
    if (pageKind === 'detail') {
      return [{ label: t('🔍 分析当前记录'), prompt: t('分析当前记录') }, diagnose];
    }
    if (pageKind === 'form') {
      return [
        { label: t('📝 帮我填表'), prompt: t('帮我填写当前表单') },
        ...(isEdit ? [{ label: t('🔍 分析当前记录'), prompt: t('分析当前记录') }] : []),
        diagnose,
      ];
    }
    return [{ label: t('📊 分析当前数据'), prompt: t('分析当前列表数据') }, diagnose];
  }, [pageKind, isEdit]);

  // AISwitch 关闭或站点 AI 能力明确关闭时不渲染（I-01：Site.features.ai.enabled 优先门控）；hook 已全部在顶部，早退安全
  if (!enabled || siteAiEnabled === false) return null;

  return (
    <>
      {/* 悬浮按钮 */}
      {!open && (
        <Tooltip title={t('AI 助手')}>
          <Button
            type="primary"
            className="cube-ai-fab"
            shape="circle"
            icon={<RobotOutlined />}
            style={aiStyle}
            onClick={() => setOpen(true)}
          />
        </Tooltip>
      )}

      {/* 对话面板 */}
      {open && (
        <div className={`cube-ai-panel${maximized ? ' maximized' : ''}`} style={aiStyle}>
          {/* 头部 */}
          <div className="cube-ai-header">
            <span className="cube-ai-header-title">
              <RobotOutlined /> {t('AI 助手')}
              <span className="cube-ai-header-path">{location.pathname}</span>
            </span>
            <Space size={2}>
              <Button
                type="text"
                size="small"
                className="cube-ai-header-btn"
                title={maximized ? t('还原') : t('最大化')}
                icon={maximized ? <FullscreenExitOutlined /> : <FullscreenOutlined />}
                onClick={toggleMaximize}
              />
              <Button
                type="text"
                size="small"
                className="cube-ai-header-btn"
                title={t('清空会话')}
                icon={<DeleteOutlined />}
                onClick={handleClear}
              />
              <Button type="text" size="small" className="cube-ai-header-close" icon={<CloseOutlined />} onClick={() => setOpen(false)} />
            </Space>
          </div>

          {/* 消息区 */}
          <div ref={bodyRef} className="cube-ai-body">
            {messages.length === 0 && (
              <div className="cube-ai-empty">
                <div className="cube-ai-empty-icon">
                  <RobotOutlined />
                </div>
                <p>{t('我是 AI 助手，可以分析数据、填写表单、检查系统状态')}</p>
                <div className="cube-ai-quick">
                  {quickActions().map((q) => (
                    <Button key={q.prompt} size="small" onClick={() => void handleSend(q.prompt)}>
                      {q.label}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`cube-ai-row ${m.type === 'user' ? 'user' : ''}`}>
                <div
                  className={`cube-ai-bubble ${m.type === 'user' ? 'user' : 'assistant'}`}
                  dangerouslySetInnerHTML={{ __html: m.html || (m.type === 'assistant' && streaming ? '...' : '') }}
                />
              </div>
            ))}
            {/* 工具卡片 */}
            {tools.map((tool) => (
              <div key={tool.id} className="cube-ai-tool">
                {tool.status === 'start' ? '⏳' : tool.status === 'done' ? '✅' : '❌'} <b>{tool.name}</b>{' '}
                {tool.status === 'start' ? t('调用中...') : tool.status === 'done' ? t('完成') : t('失败')}
              </div>
            ))}
          </div>

          {/* 输入区 */}
          <div className="cube-ai-input">
            <div className="cube-ai-input-row">
              <Checkbox
                className="cube-ai-think"
                checked={think}
                onChange={(e) => setThink(e.target.checked)}
                title={t('深度推理更准确，但耗时更长')}
              >
                {t('深度')}
              </Checkbox>
              <Space.Compact style={{ flex: 1 }}>
                <Input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onPressEnter={() => void handleSend()}
                  placeholder={t('输入问题，Enter 发送')}
                  disabled={streaming}
                />
                <Button type="primary" icon={<SendOutlined />} loading={streaming} onClick={() => void handleSend()} />
              </Space.Compact>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
