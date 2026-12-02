/**
 * React 皮肤设置 Store 单元测试
 *
 * 契约：配置接口返回的键名大小写可能变化（formStyle/FormStyle 等），
 * 读取时精确匹配优先、大小写不敏感兜底；接口失败回退默认值。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { get } = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('@/api', () => ({ api: { client: { get } } }));

import { DEFAULT_REACT_SETTING, useReactSettingStore } from '../reactSetting';

describe('useReactSettingStore 读取配置', () => {
  beforeEach(() => {
    get.mockReset();
    useReactSettingStore.setState({ setting: DEFAULT_REACT_SETTING, loaded: false });
  });

  it('标准 camelCase 配置直接生效', async () => {
    get.mockResolvedValue({
      data: { code: 0, data: { formStyle: 'vertical', descMode: 2, inputClear: true, areaPickerStyle: 'tabs' } },
    });

    const setting = await useReactSettingStore.getState().load();
    expect(setting).toEqual({
      formStyle: 'vertical',
      descMode: 2,
      inputClear: true,
      areaPickerStyle: 'tabs',
    });
  });

  it('PascalCase 同义键（含外层 Data）按大小写不敏感读取', async () => {
    get.mockResolvedValue({
      data: { Code: 0, Data: { FormStyle: 'vertical', DescMode: 2, InputClear: true, AreaPickerStyle: 'tabs' } },
    });

    const setting = await useReactSettingStore.getState().load();
    expect(setting).toEqual({
      formStyle: 'vertical',
      descMode: 2,
      inputClear: true,
      areaPickerStyle: 'tabs',
    });
  });

  it('接口失败时回退默认值且不阻塞', async () => {
    get.mockRejectedValue(new Error('network'));

    const setting = await useReactSettingStore.getState().load();
    expect(setting).toEqual(DEFAULT_REACT_SETTING);
    expect(useReactSettingStore.getState().loaded).toBe(true);
  });
});
