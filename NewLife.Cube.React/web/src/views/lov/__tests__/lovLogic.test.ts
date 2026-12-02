/**
 * 值集管理纯逻辑单元测试
 *
 * 覆盖：编码前缀归一、定义/枚举/列表配置请求体、配置响应归一、空行默认值。
 */
import { describe, expect, it } from 'vitest';
import {
  buildDefPayload,
  buildEnumSavePayload,
  buildListSavePayload,
  newEnumItem,
  newSearchField,
  newTableColumn,
  normalizeConfig,
  normalizeLovCode,
  stripLovPrefix,
} from '../lovLogic';

describe('值集编码前缀', () => {
  it('去掉任意大小写的 Enum./List. 前缀', () => {
    expect(stripLovPrefix('Enum.OrderStatus')).toBe('OrderStatus');
    expect(stripLovPrefix('list.Dept')).toBe('Dept');
    expect(stripLovPrefix('OrderStatus')).toBe('OrderStatus');
  });

  it('按类型补齐前缀', () => {
    expect(normalizeLovCode('ENUM', 'OrderStatus')).toBe('Enum.OrderStatus');
    expect(normalizeLovCode('ENUM', 'list.OrderStatus')).toBe('Enum.OrderStatus');
    expect(normalizeLovCode('LIST', 'Dept')).toBe('List.Dept');
  });

  it('空编码返回空串（由表单必填拦截）', () => {
    expect(normalizeLovCode('ENUM', '   ')).toBe('');
  });
});

describe('buildDefPayload 定义请求体', () => {
  it('枚举型补齐前缀且不携带列表专用字段', () => {
    const payload = buildDefPayload({
      type: 'ENUM',
      lovCode: 'list.Status',
      name: '状态',
      enabled: true,
    });
    expect(payload.lovCode).toBe('Enum.Status');
    expect(payload.type).toBe('ENUM');
    expect(payload.source).toBe('MANUAL');
    expect(payload.valueField).toBeUndefined();
    expect(payload.labelField).toBeUndefined();
  });

  it('列表型补齐前缀并给出值/显示字段默认值', () => {
    const payload = buildDefPayload({
      type: 'LIST',
      lovCode: 'Dept',
      name: '部门',
    });
    expect(payload.lovCode).toBe('List.Dept');
    expect(payload.valueField).toBe('id');
    expect(payload.labelField).toBe('name');
    expect(payload.enabled).toBe(true);
  });
});

describe('buildEnumSavePayload 枚举保存', () => {
  it('过滤空值并补齐显示文本与排序', () => {
    const payload = buildEnumSavePayload('Enum.Status', [
      { value: '1', label: '启用', sort: 1, enabled: true },
      { value: '  ', label: '空行', sort: 2, enabled: true },
      { value: '0', label: '', sort: 3, enabled: false },
    ]);
    expect(payload).toEqual({
      id: 'Enum.Status',
      enumItems: [
        { value: '1', label: '启用', sort: 1, enabled: true },
        { value: '0', label: '0', sort: 3, enabled: false },
      ],
    });
  });
});

describe('buildListSavePayload 列表配置保存', () => {
  it('归一列表配置、过滤空字段并补齐标题', () => {
    const payload = buildListSavePayload(
      'List.Dept',
      {
        requestUrl: 'https://x/api',
        method: 'POST',
        pageable: true,
        dataPath: 'data',
      },
      [
        {
          field: ' name ',
          title: '',
          componentType: 'input',
          paramType: 'BODY',
          required: false,
          sort: 1,
        },
        {
          field: '  ',
          title: 'x',
          componentType: 'input',
          paramType: 'BODY',
          required: false,
          sort: 2,
        },
      ],
      [{ field: 'id', title: '', sortable: true, sort: 1 }],
    );
    const listConfig = payload.listConfig as Record<string, unknown>;
    expect(listConfig.requestUrl).toBe('https://x/api');
    expect(listConfig.method).toBe('POST');
    expect(listConfig.pageable).toBe(true);
    expect(listConfig.totalPath).toBeNull();
    expect(payload.searchFields).toEqual([expect.objectContaining({ field: 'name', title: 'name' })]);
    expect(payload.tableColumns).toEqual([expect.objectContaining({ field: 'id', title: 'id' })]);
  });

  it('缺省方法回退 GET，非布尔分页视为 false', () => {
    const payload = buildListSavePayload('List.X', {});
    const listConfig = payload.listConfig as Record<string, unknown>;
    expect(listConfig.method).toBe('GET');
    expect(listConfig.pageable).toBe(false);
    expect(listConfig.proxyRequest).toBe(false);
  });
});

describe('normalizeConfig 配置响应归一', () => {
  it('枚举型补齐明细默认值', () => {
    const config = normalizeConfig({
      id: 'Enum.Status',
      type: 'ENUM',
      enumItems: [{ value: '1', label: '启用', sort: 1, enabled: true }],
    });
    expect(config.lovCode).toBe('Enum.Status');
    expect(config.enabled).toBe(true);
    expect(config.enumItems).toHaveLength(1);
    expect(config.listConfig).toEqual({ method: 'GET' });
  });

  it('空响应回退为带默认方法的空配置', () => {
    const config = normalizeConfig(null);
    expect(config.type).toBe('ENUM');
    expect(config.enumItems).toEqual([]);
    expect(config.searchFields).toEqual([]);
    expect(config.tableColumns).toEqual([]);
    expect(config.listConfig).toEqual({ method: 'GET' });
  });
});

describe('新增行默认值', () => {
  it('枚举/搜索字段/表格列默认值', () => {
    expect(newEnumItem(3)).toEqual({
      value: '',
      label: '',
      sort: 3,
      enabled: true,
    });
    expect(newSearchField(2)).toMatchObject({
      field: '',
      componentType: 'input',
      paramType: 'BODY',
      sort: 2,
    });
    expect(newTableColumn(1)).toMatchObject({
      field: '',
      sortable: false,
      sort: 1,
    });
  });
});
