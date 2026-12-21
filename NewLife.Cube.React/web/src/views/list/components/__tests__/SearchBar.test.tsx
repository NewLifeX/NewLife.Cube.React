/**
 * SearchBar 搜索栏单元测试
 *
 * 覆盖：按字段渲染搜索控件、输入后搜索触发 onSearch 且携带清理后参数、
 * 重置触发 onReset 并清空输入。
 */
import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import SearchBar, { splitSearchFields } from '../SearchBar';
import { clearFieldRenderers, registerFieldRenderer } from '@/rendering/fieldRenderers';
import type { FieldMapping } from '@newlifex/cube';

/** 构造搜索字段 */
function textField(name: string, displayName: string): FieldMapping {
  return { widget: 'text', field: { name, typeName: 'String', displayName } };
}

function switchField(name: string, displayName: string): FieldMapping {
  return { widget: 'switch', field: { name, typeName: 'Boolean', displayName } };
}

describe('SearchBar 搜索栏', () => {
  it('按字段渲染搜索控件与标签', () => {
    render(<SearchBar fields={[textField('Name', '名称'), switchField('Enable', '启用')]} onSearch={() => {}} onReset={() => {}} />);
    expect(screen.getByText('名称')).toBeInTheDocument();
    expect(screen.getByText('启用')).toBeInTheDocument();
    // antd Button 中文自动插空格（"搜 索"），用空白正则匹配
    expect(screen.getByRole('button', { name: /搜\s*索/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /重\s*置/ })).toBeInTheDocument();
  });

  it('空字段列表时不渲染', () => {
    const { container } = render(<SearchBar fields={[]} onSearch={() => {}} onReset={() => {}} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('输入关键词后点搜索，onSearch 收到清理后的参数', () => {
    const onSearch = vi.fn();
    render(<SearchBar fields={[textField('Name', '名称')]} onSearch={onSearch} onReset={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText(/请输入名称/), { target: { value: 'admin' } });
    fireEvent.click(screen.getByRole('button', { name: /搜\s*索/ }));
    expect(onSearch).toHaveBeenCalledWith({ Name: 'admin' });
  });

  it('空输入点搜索不提交空值参数', () => {
    const onSearch = vi.fn();
    render(<SearchBar fields={[textField('Name', '名称')]} onSearch={onSearch} onReset={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /搜\s*索/ }));
    expect(onSearch).toHaveBeenCalledWith({});
  });

  it('点重置触发 onReset 并清空输入', () => {
    const onReset = vi.fn();
    render(<SearchBar fields={[textField('Name', '名称')]} onSearch={() => {}} onReset={onReset} />);
    fireEvent.change(screen.getByPlaceholderText(/请输入名称/), { target: { value: 'admin' } });
    fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByPlaceholderText(/请输入名称/)).toHaveValue('');
  });

  it('开关字段渲染是/否下拉', () => {
    render(<SearchBar fields={[switchField('Enable', '启用')]} onSearch={() => {}} onReset={() => {}} />);
    // Select 组件渲染为 combobox
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  it('字段过多时默认折叠，点击展开显示全部', () => {
    const fields = [
      textField('A', '甲'),
      textField('B', '乙'),
      textField('C', '丙'),
      textField('D', '丁'),
    ];
    render(<SearchBar fields={fields} onSearch={() => {}} onReset={() => {}} />);
    // jsdom 下 clientWidth=0 → 1 列 × 2 行，折叠默认只显示前 2 项
    expect(screen.getByText('甲')).toBeInTheDocument();
    expect(screen.getByText('乙')).toBeInTheDocument();
    expect(screen.queryByText('丙')).not.toBeInTheDocument();
    // 展开后全部显示
    fireEvent.click(screen.getByRole('button', { name: /展\s*开/ }));
    expect(screen.getByText('丙')).toBeInTheDocument();
    expect(screen.getByText('丁')).toBeInTheDocument();
    // 可再收起
    fireEvent.click(screen.getByRole('button', { name: /收\s*起/ }));
    expect(screen.queryByText('丙')).not.toBeInTheDocument();
  });
});

describe('SearchBar 查询项语义（LIST-11）', () => {
  /** 关键字查询项（kind=keyword） */
  function keywordField(): FieldMapping {
    return { widget: 'text', field: { name: 'q', displayName: '关键字', typeName: 'String', kind: 'keyword' } };
  }

  /** 区间查询项（kind=range，结束参数 dtEnd） */
  function rangeField(): FieldMapping {
    return {
      widget: 'number',
      field: { name: 'dtStart', displayName: '数量', typeName: 'Int32', kind: 'range', end: 'dtEnd', field: 'CreateTime' },
    };
  }

  it('splitSearchFields 按 kind 拆分关键字/区间/普通', () => {
    const groups = splitSearchFields([keywordField(), textField('Name', '名称'), rangeField()]);
    expect(groups.keyword?.field.name).toBe('q');
    expect(groups.normals.map((x) => x.field.name)).toEqual(['Name']);
    expect(groups.ranges.map((x) => x.field.name)).toEqual(['dtStart']);
  });

  it('关键字紧邻搜索按钮、无标签并按字段名提交', () => {
    const onSearch = vi.fn();
    const { container } = render(
      <SearchBar fields={[textField('Name', '名称'), keywordField()]} onSearch={onSearch} onReset={() => {}} />,
    );
    // 关键字不再作为普通条件显示标签，而是放在动作区、紧邻搜索按钮
    expect(screen.queryByText('关键字')).not.toBeInTheDocument();
    const keyword = container.querySelector('.cube-search-actions .cube-search-keyword');
    expect(keyword).not.toBeNull();
    fireEvent.change(screen.getByPlaceholderText(/请输入关键字/), { target: { value: 'abc' } });
    fireEvent.click(screen.getByRole('button', { name: /搜\s*索/ }));
    expect(onSearch).toHaveBeenCalledWith({ q: 'abc' });
  });

  it('只有关键字项时仍渲染关键字框与查询按钮', () => {
    const { container } = render(<SearchBar fields={[keywordField()]} onSearch={() => {}} onReset={() => {}} />);
    expect(container.querySelector('.cube-search-actions .cube-search-keyword')).not.toBeNull();
    expect(screen.getByRole('button', { name: /搜\s*索/ })).toBeInTheDocument();
  });

  it('区间项提交 name 与 end 两参（dtStart/dtEnd）', () => {
    const onSearch = vi.fn();
    render(<SearchBar fields={[rangeField()]} onSearch={onSearch} onReset={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText('最小值'), { target: { value: '1' } });
    fireEvent.change(screen.getByPlaceholderText('最大值'), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: /搜\s*索/ }));
    expect(onSearch).toHaveBeenCalledWith({ dtStart: 1, dtEnd: 9 });
  });

  it('日期范围提供上一/下一周期，平移长度等于原区间', async () => {
    const onSearch = vi.fn();
    const fm: FieldMapping = {
      widget: 'text',
      // resolveSearchControl 按 ItemType=daterange 判定为日期区间控件
      field: { name: 'CreateTime', displayName: '创建时间', typeName: 'DateTime', itemType: 'daterange' },
    };
    // fields 必须是稳定引用：SearchBar 在 fields 变化时会重置表单，新建数组会让回显被清掉
    const fields = [fm];
    const initialValues = { CreateTime: ['2026-01-01', '2026-01-07'] };
    const { container } = render(
      <SearchBar fields={fields} initialValues={initialValues} onSearch={onSearch} onReset={() => {}} />,
    );

    // initialValues 经 useEffect 回填，需等一帧
    // initialValues 经 useEffect 回填，需等一帧
    await waitFor(() => {
      expect(container.querySelector('[data-range-step="prev"]')).not.toBeNull();
    });
    const prev = container.querySelector('[data-range-step="prev"]')!;
    expect(container.querySelector('[data-range-step="next"]')).not.toBeNull();

    // 7 天区间整体前移 7 天：2026-01-01~07 → 2025-12-25~31
    fireEvent.click(prev);
    fireEvent.click(screen.getByRole('button', { name: /搜\s*索/ }));
    // dateRange 控件按字段名提交区间数组（dtStart/dtEnd 的映射在 URL 解析侧完成）
    expect(onSearch).toHaveBeenLastCalledWith({ CreateTime: ['2025-12-25', '2025-12-31'] });
  });

  it('字段声明 view 时使用已注册渲染器（META-4）', () => {
    registerFieldRenderer('selectRange', {
      component: ({ value, onChange }) => (
        <input aria-label="custom-range" value={String(value ?? '')} onChange={(e) => onChange?.(e.target.value)} />
      ),
    });
    const fm: FieldMapping = {
      widget: 'text',
      field: { name: 'Range', typeName: 'String', displayName: '范围', view: 'selectRange' },
    };
    render(<SearchBar fields={[fm]} onSearch={() => {}} onReset={() => {}} />);
    fireEvent.change(screen.getByLabelText('custom-range'), { target: { value: 'x' } });
    expect(screen.getByLabelText('custom-range')).toHaveValue('x');
    clearFieldRenderers();
  });
});

describe('SearchBar URL 固定范围', () => {
  it('固定范围只读显示、不随搜索提交，重置后仍保留', () => {
    const onSearch = vi.fn();
    const onReset = vi.fn();
    const fields: FieldMapping[] = [
      textField('Name', '名称'),
      {
        widget: 'number',
        field: { name: 'CreateUserId', displayName: '用户编号', typeName: 'Int32' },
      },
    ];
    render(
      <SearchBar
        fields={fields}
        initialValues={{ Name: 'abc', CreateUserId: [1, 9] }}
        lockedQuery={{ CreateUserId_min: 1, CreateUserId_max: 9, q: 'abc' }}
        onSearch={onSearch}
        onReset={onReset}
      />,
    );
    const fixed = screen.getByLabelText('用户编号');
    expect(fixed).toBeDisabled();
    expect(fixed).toHaveValue('1 ~ 9');
    fireEvent.click(screen.getByRole('button', { name: /搜\s*索/ }));
    expect(onSearch).toHaveBeenCalledWith({ Name: 'abc' });
    fireEvent.click(screen.getByRole('button', { name: /重\s*置/ }));
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('用户编号')).toHaveValue('1 ~ 9');
    expect(screen.getByPlaceholderText(/请输入名称/)).toHaveValue('');
  });
});

describe('SearchBar 外部条件回填', () => {
  it('initialValues 变为空时同步清空输入，旧条件不残留', async () => {
    const fields = [textField('Name', '名称')];
    const { rerender } = render(
      <SearchBar
        fields={fields}
        initialValues={{ Name: 'abc' }}
        onSearch={() => {}}
        onReset={() => {}}
      />,
    );
    const input = screen.getByPlaceholderText(/请输入名称/);
    await waitFor(() => expect(input).toHaveValue('abc'));

    rerender(<SearchBar fields={fields} initialValues={{}} onSearch={() => {}} onReset={() => {}} />);
    await waitFor(() => expect(input).toHaveValue(''));
  });
});
