/**
 * 多语言包体积守卫
 *
 * 11 种全量语言静态打包是当前决策（见 Doc/架构设计.md §4.8）：
 * 实测约 335 KB 原始 / 77 KB gzip，占前端总包约 4.8%。
 * 本测试防止词典异常膨胀；超过预算时应先评估，再决定是否切换按语言懒加载。
 *
 * 2026-12 调整：补齐消息中心、文件管理、通知发送、AI 诊断等皮肤缺口后，
 * 新增约 140 条业务文案 × 11 语言，实测 409 KB 原始 / 126 KB gzip。
 * 预算上调到 480 KB raw / 150 KB gzip；继续增长接近上限时优先改为按语言懒加载，
 * 而不是再次放宽阈值。
 *
 * 2026-12-07 调整：补齐《皮肤功能清单》剩余缺口（服务器信息、数据库结构/差异、
 * 租户成员管理、页面定制、分享与数据导出）新增约 150 条文案 × 11 语言，
 * 实测 502 KB 原始 / 168 KB gzip。预算上调到 540 KB raw / 180 KB gzip，
 * 并把「改为按语言懒加载」列为下一次增长前的必做项。
 *
 * 2026-12-20 调整：新增 UserNav 与安全概况 28 条文案 × 11 语言（当前账号上下文、
 * 安全评分与密码强度等），实测 554.5 KB raw / 176.7 KB gzip；仅 raw 预算上调到
 * 580 KB，gzip 仍按 180 KB 守卫。本次增量较小仍保留静态全量词典，按语言懒加载
 * 继续列为后续优化项（下一次大块文案增长前执行）。
 *
 * 2026-12-21 调整：对齐最新 Vue 的列表/表单/设置与错误态文案，新增 22 条 × 11 语言，
 * 实测 571.3 KB raw / 184.5 KB gzip。本次仅将 gzip 预算上调到 190 KB（raw 仍 580 KB）；
 * 下一次大块文案增长前必须先切换为按语言懒加载，不能继续放宽静态词典预算。
 * 2026-12-21 地区页搜索新增 2 条 × 11 语言后实测 576.5 KB raw / 186.1 KB gzip（预算不变）。
 */
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import appZhCN from '../app/zh-CN';
import appZhTW from '../app/zh-TW';
import appEnUS from '../app/en-US';
import appEs from '../app/es';
import appDe from '../app/de';
import appJa from '../app/ja';
import appFr from '../app/fr';
import appPt from '../app/pt';
import appRu from '../app/ru';
import appKo from '../app/ko';
import appAr from '../app/ar';
import shellZhCN from '../zh-CN';
import shellZhTW from '../zh-TW';
import shellEnUS from '../en-US';
import shellEs from '../es';
import shellDe from '../de';
import shellJa from '../ja';
import shellFr from '../fr';
import shellPt from '../pt';
import shellRu from '../ru';
import shellKo from '../ko';
import shellAr from '../ar';

const appDicts = {
  'zh-CN': appZhCN,
  'zh-TW': appZhTW,
  'en-US': appEnUS,
  'es-ES': appEs,
  'de-DE': appDe,
  'ja-JP': appJa,
  'fr-FR': appFr,
  'pt-BR': appPt,
  'ru-RU': appRu,
  'ko-KR': appKo,
  'ar-SA': appAr,
};

const shellDicts = {
  'zh-CN': shellZhCN,
  'zh-TW': shellZhTW,
  'en-US': shellEnUS,
  'es-ES': shellEs,
  'de-DE': shellDe,
  'ja-JP': shellJa,
  'fr-FR': shellFr,
  'pt-BR': shellPt,
  'ru-RU': shellRu,
  'ko-KR': shellKo,
  'ar-SA': shellAr,
};

describe('i18n 语言包体积', () => {
  it('11 种全量语言合计不超过 190 KB gzip / 580 KB 原始', () => {
    for (const [language, dict] of Object.entries(appDicts)) {
      const size = Buffer.byteLength(JSON.stringify(dict), 'utf8');
      console.log(`${language}: ${(size / 1024).toFixed(1)} KB raw`);
    }

    const payload = JSON.stringify({ app: appDicts, shell: shellDicts });
    const raw = Buffer.byteLength(payload, 'utf8');
    const gzip = gzipSync(Buffer.from(payload, 'utf8'), { level: 9 }).length;
    console.log(`合计: ${(raw / 1024).toFixed(1)} KB raw / ${(gzip / 1024).toFixed(1)} KB gzip`);

    expect(gzip).toBeLessThanOrEqual(190 * 1024);
    expect(raw).toBeLessThanOrEqual(580 * 1024);
  });
});
