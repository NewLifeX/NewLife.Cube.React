/**
 * 通知数据源（F-01 未读闭环 / F-02 消息中心）
 *
 * 皮肤只依赖一组最小契约；业务可通过 `registerNoticeProvider` 替换数据源（如接入自有消息中心）。
 * 默认实现走魔方内置 `/Notify/*` 服务端点：
 * - `GET  /Notify/Count`   → 未读数
 * - `GET  /Notify/Recent`  → 最近未读
 * - `POST /Notify/Read`    → 单条已读
 * - `POST /Notify/ReadAll` → 全部已读
 *
 * 端点缺失（旧版后端）时静默降级为「暂无通知」，不影响页面其它功能。
 */
import { notifyApi } from '@/api/notify';

/** 通知条目 */
export interface NoticeItem {
  /** 唯一标识 */
  id: number;
  /** 标题 */
  title: string;
  /** 内容摘要 */
  content?: string;
  /** 时间（后端原样字符串） */
  time?: string;
  /** 点击跳转地址 */
  url?: string;
  /** 是否已读 */
  read?: boolean;
}

/** 未读汇总 */
export interface NoticeSummary {
  /** 未读条数（0 时角标不显示） */
  count: number;
  /** 最近未读条目（建议不超过 10 条） */
  items: NoticeItem[];
}

/** 通知数据源 */
export interface NoticeProvider {
  /** 拉取未读汇总 */
  unread(): Promise<NoticeSummary>;
  /** 标记单条已读 */
  read(id: number): Promise<void>;
  /** 全部标记已读 */
  readAll(): Promise<void>;
}

/** 默认数据源：走 `/Notify/*` 端点 */
export const defaultNoticeProvider: NoticeProvider = {
  async unread() {
    const [countRes, recentRes] = await Promise.all([notifyApi.count(), notifyApi.recent(10)]);
    const count = Number(countRes?.data?.count ?? 0);
    const items = (recentRes?.data ?? []).map((e) => ({
      id: e.id,
      title: e.title || '',
      content: e.content,
      time: e.createTime,
      url: e.link,
      read: e.read,
    }));
    return { count, items };
  },
  async read(id: number) {
    await notifyApi.read({ id, channel: 'InApp' });
  },
  async readAll() {
    await notifyApi.readAll();
  },
};

let _provider: NoticeProvider | null = null;

/**
 * 注册自定义通知数据源（业务侧接入自有消息中心），传 null 恢复默认
 *
 * @param provider 数据源实现
 */
export function registerNoticeProvider(provider: NoticeProvider | null) {
  _provider = provider;
}

/** 取当前通知数据源（未注册时返回默认实现） */
export function getNoticeProvider(): NoticeProvider {
  return _provider ?? defaultNoticeProvider;
}

/** 清空自定义数据源（测试用） */
export function clearNoticeProvider() {
  _provider = null;
}
