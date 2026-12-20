/**
 * 顶栏语言切换器：allowSwitch=false、locked=true 或服务端强制语言时隐藏整个入口。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import LanguageSwitch from '../LanguageSwitch';

const h = vi.hoisted(() => ({
  siteConfig: null as null | Record<string, unknown>,
  serverInfo: null as null | { forced?: string | null },
  load: vi.fn(),
}));

vi.mock('@/stores/site', () => ({
  useSiteStore: (selector: (state: { config: unknown }) => unknown) =>
    selector({ config: h.siteConfig }),
}));
vi.mock('@/stores/serverLanguage', () => ({
  useServerLanguageStore: Object.assign(
    (selector: (state: { info: unknown }) => unknown) => selector({ info: h.serverInfo }),
    { getState: () => ({ load: h.load }) },
  ),
}));

describe('LanguageSwitch 显隐策略', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.siteConfig = null;
    h.serverInfo = null;
  });

  it('站点未配置或允许切换时显示入口', () => {
    const first = render(<LanguageSwitch />);
    expect(first.container.querySelector('button')).not.toBeNull();
    first.unmount();

    h.siteConfig = { language: { allowSwitch: true } };
    const second = render(<LanguageSwitch />);
    expect(second.container.querySelector('button')).not.toBeNull();
  });

  it('allowSwitch=false 时隐藏入口', () => {
    h.siteConfig = { language: { allowSwitch: false } };
    const { container } = render(<LanguageSwitch />);
    expect(container).toBeEmptyDOMElement();
  });

  it('站点锁定或服务端强制语言时隐藏入口', () => {
    h.siteConfig = { language: { locked: true } };
    const locked = render(<LanguageSwitch />);
    expect(locked.container).toBeEmptyDOMElement();
    locked.unmount();

    h.siteConfig = null;
    h.serverInfo = { forced: 'en-US' };
    const forced = render(<LanguageSwitch />);
    expect(forced.container).toBeEmptyDOMElement();
  });
});
