import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { App } from 'antd';
import { MemoryRouter } from 'react-router-dom';
import type { DataField, FieldMapping } from '@newlifex/cube';
import { api } from '@/api';
import AuditLogDetailDialog from '../AuditLogDetailDialog';

function mapping(name: string, extra: Partial<DataField> = {}): FieldMapping {
  return { widget: 'text', field: { name, typeName: 'String', displayName: name, ...extra } };
}

const detailFields = [
  mapping('Id', { displayName: '编号' }),
  mapping('Category', { displayName: '类别' }),
  mapping('Action', { displayName: '操作' }),
  mapping('Success', { displayName: '结果', typeName: 'Boolean' }),
  mapping('UserName', { displayName: '用户名' }),
  mapping('TraceId', { displayName: '性能追踪' }),
  mapping('CreateTime', { displayName: '时间', typeName: 'DateTime' }),
  mapping('Remark', { displayName: '详细信息' }),
];

const listFields = [
  mapping('TraceId', {
    displayName: '追踪',
    text: '追踪',
    url: 'https://star.example.com/trace?id={TraceId}',
    target: '_blank',
  }),
];

const row = {
  Id: 42,
  Category: '用户',
  Action: '修改',
  Success: false,
  UserName: '管理员',
  TraceId: 'abc123',
  CreateTime: '2026-12-21 10:25:50',
  Remark: '<b>原样文本</b>\n第二行',
};

function renderDialog(extra: { row?: Record<string, unknown> } = {}) {
  return render(
    <MemoryRouter>
      <App>
        <AuditLogDetailDialog
          open
          apiPrefix="/Admin/Log"
          id={42}
          fields={detailFields}
          linkFields={listFields}
          row={row}
          onClose={() => undefined}
          {...extra}
        />
      </App>
    </MemoryRouter>,
  );
}

describe('AuditLogDetailDialog', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('按结论/正文/调用链阅读顺序渲染，正文按纯文本展示，调用链新窗口打开', async () => {
    const getDetail = vi.spyOn(api.page, 'getDetail').mockResolvedValue({ code: 0, data: row } as never);
    renderDialog();

    await waitFor(() => expect(getDetail).toHaveBeenCalledWith('/Admin/Log', '42'));
    expect(screen.getByRole('heading', { name: '修改' })).toBeInTheDocument();
    expect(screen.getByText('失败')).toBeInTheDocument();
    expect(document.querySelector('.cube-audit-detail-body')?.textContent).toBe('<b>原样文本</b>\n第二行');
    expect(document.querySelector('.cube-audit-detail-body b')).toBeNull();
    expect(screen.getByText(`${row.Remark.length} 个字符`)).toBeInTheDocument();

    const traceLink = screen.getByRole('link', { name: /查看调用链/ });
    expect(traceLink).toHaveAttribute('href', 'https://star.example.com/trace?id=abc123');
    expect(traceLink).toHaveAttribute('target', '_blank');
    expect(screen.getByText('abc123')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /附近日志/ })).toHaveAttribute(
      'href',
      '/Admin/Log?act=near&id=42&range=10',
    );
    expect(screen.getByText('编号')).toBeInTheDocument();
  });

  it('无星尘地址时显示提示，不生成空链接', async () => {
    vi.spyOn(api.page, 'getDetail').mockResolvedValue({ code: 0, data: row } as never);
    render(
      <MemoryRouter>
        <App>
          <AuditLogDetailDialog
            open
            apiPrefix="/Admin/Log"
            id={42}
            fields={detailFields}
            linkFields={[]}
            row={row}
            onClose={() => undefined}
          />
        </App>
      </MemoryRouter>,
    );

    await waitFor(() => expect(screen.getByText('未配置星尘追踪地址')).toBeInTheDocument());
    expect(screen.queryByRole('link', { name: /查看调用链/ })).toBeNull();
  });

  it('详情接口失败时保留列表行兜底并给出重试入口', async () => {
    vi.spyOn(api.page, 'getDetail').mockRejectedValue(new Error('网络错误'));
    renderDialog();

    await waitFor(() => expect(screen.getByText('加载详情失败')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /重\s*试/ })).toBeInTheDocument();
    expect(document.querySelector('.cube-audit-detail-body')?.textContent).toContain('原样文本');
  });
});
