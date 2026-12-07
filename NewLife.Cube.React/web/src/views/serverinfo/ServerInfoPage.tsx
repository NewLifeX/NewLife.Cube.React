/**
 * 服务器信息页（K-05 / SPA-65，对齐 MVC 版 Areas/Admin/Views/Index/Main.cshtml）
 *
 * 工作台 CPU 使用率卡片跳转到 /Admin/Index/Main。该控制器菜单隐藏（[Menu(0,false)]），
 * API 版 IndexController 提供服务器基本信息（Main）、服务器变量（ServerVarList）、
 * 程序集（AssemblyList）与进程模块（ProcessList）；当前在线会话取工作台聚合的 LoginLog 部件。
 *
 * 安全：后端按 [EntityAuthorize(PermissionFlags.Detail)] 鉴权，前端在错误态提示无权限；
 * 请求头中的令牌/Cookie 等敏感值按名称脱敏，避免把凭据显示在页面上。
 * 按清单约定不提供「重启」「释放内存」（已在功能清单中取消）。
 */
import { useMemo, useState } from 'react';
import { Alert, Button, Card, Descriptions, Empty, Input, Segmented, Space, Spin, Table, Tabs, Tooltip } from 'antd';
import { ReloadOutlined } from '@ant-design/icons';
import PageHeader from '@/components/PageHeader';
import { useServerInfo, type ServerInfo } from '@/hooks/useServerInfo';
import { useDashboard, type DashboardSession } from '@/hooks/useDashboard';
import { t } from '@/i18n';
import { isSensitiveName, maskSensitive } from '@/utils/sensitive';
import type { AssemblyItem, NameValue, ProcessModuleItem } from '@/api/admin';

/** 组装基本信息两列表格行：返回 [label, value, title?] */
export function serverInfoRows(info: ServerInfo): Array<[string, string, string?]> {
  const rows: Array<[string, string, string?]> = [
    [t('应用系统'), info.system || '', ''],
    [t('目录'), info.path || '', ''],
  ];
  // 域名地址：主机，本地 [远程]
  const host = info.host || '';
  const local = info.local || '';
  const remote = info.remote ? `[${info.remote}]` : '';
  rows.push([t('域名地址'), [host, local, remote].filter(Boolean).join('，'), '']);
  rows.push([t('应用程序'), info.application || '', info.applicationTitle]);
  rows.push([t('.Net 版本'), info.version || '', '']);
  rows.push([t('操作系统'), [info.os, info.osVersion].filter(Boolean).join(' '), info.machineId]);
  rows.push(['CPU', info.cpu || '', '']);
  rows.push([t('内存'), info.memory || '', '']);
  rows.push([t('运行时间'), info.openTime || '', '']);
  rows.push([t('服务器时间'), info.serverTime || '', '']);
  rows.push([t('GC 设置'), info.gc || '', '']);
  rows.push([t('进程时间'), info.processTime || '', '']);
  if (info.machineProduct) rows.push([t('机器型号'), info.machineProduct, '']);
  return rows;
}

/** 变量表（请求头 / 请求属性），按名称脱敏 */
function VarTable({ rows, title }: { rows: NameValue[]; title: string }) {
  return (
    <Table<NameValue>
      size="small"
      rowKey={(r, i) => `${r.name}-${i}`}
      title={() => <span style={{ fontWeight: 600 }}>{title}</span>}
      dataSource={rows}
      pagination={{ pageSize: 10, hideOnSinglePage: true }}
      locale={{ emptyText: t('暂无数据') }}
      columns={[
        {
          title: t('名称'),
          dataIndex: 'name',
          width: 260,
          render: (v?: string) => <span style={{ fontFamily: 'monospace' }}>{v || '-'}</span>,
        },
        {
          title: t('值'),
          dataIndex: 'value',
          render: (v: unknown, row) => {
            const text = String(v ?? '');
            if (isSensitiveName(row.name))
              return <span style={{ color: 'var(--cube-text-muted)' }}>{maskSensitive(text)}</span>;
            return (
              <Tooltip title={text} placement="topLeft">
                <span style={{ fontFamily: 'monospace', fontSize: 12, wordBreak: 'break-all' }}>{text}</span>
              </Tooltip>
            );
          },
        },
      ]}
    />
  );
}

export default function ServerInfoPage() {
  const { info, vars, assemblies, processes, loading, error, includeAll, setIncludeAll, reload } = useServerInfo();
  const { sessions } = useDashboard();
  const [keyword, setKeyword] = useState('');

  const rows = useMemo(() => (info ? serverInfoRows(info) : []), [info]);

  const header = (
    <PageHeader
      title={t('服务器信息')}
      extra={
        <Space>
          <Segmented
            value={includeAll ? 'all' : 'user'}
            onChange={(v) => setIncludeAll(v === 'all')}
            options={[
              { label: t('仅用户模块'), value: 'user' },
              { label: t('全部模块'), value: 'all' },
            ]}
          />
          <Button icon={<ReloadOutlined />} loading={loading} onClick={reload}>
            {t('刷新')}
          </Button>
        </Space>
      }
    />
  );

  if (loading && !info) {
    return (
      <div>
        {header}
        <Card size="small" styles={{ body: { display: 'flex', justifyContent: 'center', padding: 48 } }}>
          <Spin />
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div>
        {header}
        <Card size="small">
          <Alert
            type="error"
            showIcon
            title={t('服务器信息获取失败，请确认是否具备系统管理权限')}
            action={
              <Button size="small" onClick={reload}>
                {t('重试')}
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const filterText = keyword.trim().toLowerCase();
  const matchText = (text: string | undefined) => !filterText || (text ?? '').toLowerCase().includes(filterText);
  const filteredAssemblies = assemblies.filter((a) => matchText(a.name) || matchText(a.title) || matchText(a.location));
  const filteredProcesses = processes.filter(
    (p) => matchText(p.name) || matchText(p.fileName) || matchText(p.companyName),
  );

  const filterInput = (placeholder: string) => (
    <Input.Search
      allowClear
      placeholder={placeholder}
      value={keyword}
      onChange={(e) => setKeyword(e.target.value)}
      style={{ maxWidth: 320, marginBottom: 12 }}
    />
  );

  return (
    <div>
      {header}
      <Card size="small" style={{ marginBottom: 16 }}>
        <Descriptions
          bordered
          size="small"
          column={2}
          title={t('服务器信息')}
          className="cube-server-info"
          items={rows.map(([label, value, title]) => ({
            key: label,
            label,
            children: <span title={title}>{value}</span>,
          }))}
        />
      </Card>

      <Card size="small">
        <Tabs
          items={[
            {
              key: 'vars',
              label: t('服务器变量'),
              children: vars ? (
                <Space direction="vertical" size={16} style={{ width: '100%' }}>
                  <VarTable title={t('请求头')} rows={vars.server ?? []} />
                  <VarTable title={vars.requestName || t('请求属性')} rows={vars.request ?? []} />
                </Space>
              ) : (
                <Empty description={t('暂无数据')} />
              ),
            },
            {
              key: 'assemblies',
              label: `${t('程序集')} (${assemblies.length})`,
              children: (
                <>
                  {filterInput(t('按名称、标题或路径筛选'))}
                  <Table<AssemblyItem>
                    size="small"
                    rowKey={(r) => `${r.name}-${r.location}`}
                    dataSource={filteredAssemblies}
                    pagination={{ pageSize: 15, showSizeChanger: true, showTotal: (n) => t('共 {{count}} 项', { count: n }) }}
                    scroll={{ x: 'max-content' }}
                    locale={{ emptyText: t('暂无数据') }}
                    columns={[
                      { title: t('名称'), dataIndex: 'name', width: 220 },
                      { title: t('标题'), dataIndex: 'title' },
                      { title: t('文件版本'), dataIndex: 'fileVersion', width: 180 },
                      { title: t('编译时间'), dataIndex: 'compileTime', width: 200 },
                      { title: t('位置'), dataIndex: 'location', ellipsis: true },
                    ]}
                  />
                </>
              ),
            },
            {
              key: 'processes',
              label: `${t('进程模块')} (${processes.length})`,
              children: (
                <>
                  {filterInput(t('按名称、公司或路径筛选'))}
                  <Table<ProcessModuleItem>
                    size="small"
                    rowKey={(r) => `${r.name}-${r.fileName}`}
                    dataSource={filteredProcesses}
                    pagination={{ pageSize: 15, showSizeChanger: true, showTotal: (n) => t('共 {{count}} 项', { count: n }) }}
                    scroll={{ x: 'max-content' }}
                    locale={{ emptyText: t('暂无数据') }}
                    columns={[
                      { title: t('名称'), dataIndex: 'name', width: 180 },
                      { title: t('公司'), dataIndex: 'companyName', width: 200 },
                      { title: t('描述'), dataIndex: 'description', ellipsis: true },
                      { title: t('版本'), dataIndex: 'version', width: 160 },
                      { title: t('路径'), dataIndex: 'fileName', ellipsis: true },
                    ]}
                  />
                </>
              ),
            },
            {
              key: 'sessions',
              label: `${t('在线会话')} (${sessions.length})`,
              children: (
                <Table<DashboardSession>
                  size="small"
                  rowKey="key"
                  dataSource={sessions}
                  pagination={{ pageSize: 10, hideOnSinglePage: true }}
                  scroll={{ x: 'max-content' }}
                  locale={{ emptyText: t('暂无数据') }}
                  columns={[
                    { title: t('用户'), dataIndex: 'name', width: 220 },
                    { title: t('上线时间'), dataIndex: 'createTime', width: 220 },
                    { title: t('登录方式'), dataIndex: 'provider' },
                  ]}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
