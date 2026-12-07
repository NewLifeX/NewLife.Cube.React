/**
 * 页面开发与定制单元测试（K-07/SPA-67）
 *
 * 覆盖：骨架代码命名与内容、按已注册扩展点回显、开发模式门禁（canDevelop）。
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  canCustomizePage,
  extensionFileName,
  generateExtensionSkeleton,
  registeredKinds,
} from '@/rendering/customize';
import { clearPageExtensions, registerPageExtension } from '@/rendering/pageExtensions';

describe('页面定制（SPA-67）', () => {
  afterEach(() => clearPageExtensions());

  it('扩展文件名按实体路径转 PascalCase', () => {
    expect(extensionFileName('Admin/User')).toBe('AdminUser.extension.tsx');
    expect(extensionFileName('/cube/widget')).toBe('CubeWidget.extension.tsx');
  });

  it('生成的骨架包含注册函数、路径与所选扩展点', () => {
    const code = generateExtensionSkeleton('Admin/User', ['extraColumns', 'rowLink']);

    expect(code).toContain("registerPageExtension('Admin/User'");
    expect(code).toContain('extraColumns');
    expect(code).toContain('rowLink');
    expect(code).not.toContain('renderForm');
    expect(code).toContain('src/rendering/builtin.ts');
  });

  it('未选择扩展点时生成立即生效的空扩展骨架', () => {
    const code = generateExtensionSkeleton('Admin/Log', []);
    expect(code).toContain("registerPageExtension('Admin/Log'");
    expect(code).toContain('});');
  });

  it('按注册表回显已注册的扩展点', () => {
    registerPageExtension('Admin/User', { toolbarExtra: () => null, rowClassName: () => '' });

    expect(registeredKinds('Admin/User')).toEqual(['toolbarExtra', 'rowClassName']);
    expect(registeredKinds('Admin/Log')).toEqual([]);
  });

  it('仅 canDevelop 为 true 时允许定制', () => {
    expect(canCustomizePage({ canDevelop: true } as never)).toBe(true);
    expect(canCustomizePage({ canDevelop: false } as never)).toBe(false);
    expect(canCustomizePage(null)).toBe(false);
  });
});
