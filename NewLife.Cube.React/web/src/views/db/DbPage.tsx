/**
 * 数据库管理页（K-06 / SPA-66，/Admin/Db）
 *
 * 数据库控制器（DbController）是特殊控制器，非实体 CRUD。后端端点：
 * - GET  /api/Admin/Db                → 连接列表（连接名/类型/版本/驱动/实体数/表数/备份数/脱敏连接串）
 * - GET  /api/Admin/Db/tables?name=   → 数据库实际表与列结构
 * - GET  /api/Admin/Db/entities?name= → 实体模型表与列结构
 * - GET  /api/Admin/Db/diff?name=     → 模型差异（数据库有、实体没有的表/列）
 * - POST /api/Admin/Db/compact?name=  → 压缩数据库（回收空闲空间）
 * - POST /api/Admin/Db/Backup?name=   → 备份
 * - POST /api/Admin/Db/BackupAndCompress?name= → 备份并压缩
 * - GET  /api/Admin/Db/Download?name= → 下载表结构 XML
 *
 * 安全：连接串按后端 `ProtectedKey.Hide` 与本地 `sensitive` 双重脱敏；
 * 压缩/备份属变更操作，二次确认后才执行，并展示成功/失败反馈。
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { App, Button, Card, Empty, Input, Popconfirm, Space, Spin, Table, Tabs, Tag, Tooltip } from 'antd';
import { CloudDownloadOutlined, CompressOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import PageHeader from '@/components/PageHeader';
import { api } from '@/api';
import {
  compactDatabase,
  downloadBlob,
  fetchDatabases,
  fetchDbEntities,
  fetchDbModelDiff,
  fetchDbTables,
  saveBlob,
  type DbDiffTable,
  type DbItem,
  type DbSchemaColumn,
  type DbSchemaTable,
} from '@/api/admin';
import { t } from '@/i18n';
import { resolveApiErrorMessage } from '@/utils/apiError';
import { isSensitiveName, maskByName } from '@/utils/sensitive';

export interface DbPageProps {
  /** 实体路径前缀，如 '/Admin/Db' */
  type: string;
}

/** 连接字符串中需隐藏的密码键（对齐 MVC ProtectedKey.Names=["password","pass","pwd"]） */
const CONN_SECRET_NAMES = ['password', 'pass', 'pwd'];

/**
 * 隐藏连接字符串中的密码（对齐 MVC ProtectedKey.Hide：password/pass/pwd 键的值替换为 {***}）。
 *
 * @param connStr 连接字符串（如 `Data Source=..;Password=123;...`）
 * @returns 隐藏密码后的连接字符串
 * @example
 * hideConnSecret('Data Source=x;Password=1') // => 'Data Source=x;Password={***}'
 */
export function hideConnSecret(connStr: string): string {
  return connStr
    .split(';')
    .map((pair) => {
      const eq = pair.indexOf('=');
      if (eq <= 0) return pair;
      const key = pair.slice(0, eq).trim().toLowerCase();
      if (CONN_SECRET_NAMES.includes(key) || isSensitiveName(key)) return `${pair.slice(0, eq)}={***}`;
      return pair;
    })
    .join(';');
}

/** 数据库类型转标签色（常见类型配色，未知走默认） */
function typeColor(type: string): string {
  const text = String(type || '').toLowerCase();
  if (text.includes('sqlite')) return 'green';
  if (text.includes('mysql') || text.includes('mariadb')) return 'blue';
  if (text.includes('sqlserver') || text.includes('mssql')) return 'red';
  if (text.includes('postgre') || text.includes('pgsql')) return 'cyan';
  if (text.includes('oracle')) return 'orange';
  if (text.includes('mongodb')) return 'purple';
  return 'default';
}

/** 列结构标记（主键/自增/唯一/可空） */
function columnTags(column: DbSchemaColumn): string[] {
  const flags: string[] = [];
  if (column.primaryKey) flags.push(t('主键'));
  if (column.identity) flags.push(t('自增'));
  if (column.unique) flags.push(t('唯一'));
  if (!column.nullable) flags.push(t('非空'));
  return flags;
}

/** 表结构表格（数据库表与实体模型共用） */
function SchemaTables({ rows, keyword }: { rows: DbSchemaTable[]; keyword: string }) {
  const filtered = useMemo(() => {
    const key = keyword.trim().toLowerCase();
    if (!key) return rows;
    return rows.filter(
      (r) => (r.name ?? '').toLowerCase().includes(key) || (r.tableName ?? '').toLowerCase().includes(key),
    );
  }, [rows, keyword]);

  return (
    <Table<DbSchemaTable>
      size="small"
      rowKey={(r) => r.tableName || r.name || ''}
      dataSource={filtered}
      pagination={false}
      scroll={{ x: 'max-content' }}
      locale={{ emptyText: t('暂无数据') }}
      expandable={{
        expandedRowRender: (table) => (
          <Table<DbSchemaColumn>
            size="small"
            rowKey={(c) => c.columnName || c.name || ''}
            dataSource={table.columns ?? []}
            pagination={false}
            locale={{ emptyText: t('暂无数据') }}
            columns={[
              { title: t('字段'), dataIndex: 'name', width: 200, render: (v?: string) => <span style={{ fontFamily: 'monospace' }}>{v}</span> },
              { title: t('列名'), dataIndex: 'columnName', width: 200 },
              { title: t('类型'), dataIndex: 'type', width: 140 },
              {
                title: t('长度/精度'),
                key: 'len',
                width: 110,
                render: (_, c) => (c.length ? String(c.length) : c.precision ? `${c.precision}${c.scale ? `,${c.scale}` : ''}` : '-'),
              },
              {
                title: t('标记'),
                key: 'flags',
                render: (_, c) => (
                  <>
                    {columnTags(c).map((f) => (
                      <Tag key={f} style={{ marginInlineEnd: 4 }}>
                        {f}
                      </Tag>
                    ))}
                  </>
                ),
              },
              { title: t('说明'), dataIndex: 'description', ellipsis: true },
            ]}
          />
        ),
      }}
      columns={[
        { title: t('实体'), dataIndex: 'name', width: 200 },
        { title: t('数据表'), dataIndex: 'tableName', width: 220, render: (v?: string) => <span style={{ fontFamily: 'monospace' }}>{v || '-'}</span> },
        { title: t('显示名'), dataIndex: 'displayName', width: 200 },
        { title: t('记录数'), dataIndex: 'count', width: 110, render: (v?: number) => (v ?? 0).toLocaleString() },
        { title: t('字段数'), key: 'cols', width: 90, render: (_, r) => (r.columns ?? []).length },
      ]}
    />
  );
}

/** 模型差异表格 */
function DiffTables({ rows }: { rows: DbDiffTable[] }) {
  return (
    <Table<DbDiffTable>
      size="small"
      rowKey={(r) => r.tableName || r.name || ''}
      dataSource={rows}
      pagination={false}
      scroll={{ x: 'max-content' }}
      locale={{ emptyText: t('模型与数据库结构一致') }}
      expandable={{
        expandedRowRender: (row) => (
          <pre style={{ margin: 0, maxHeight: 240, overflow: 'auto', fontSize: 12 }}>{row.xmlFragment || ''}</pre>
        ),
      }}
      columns={[
        { title: t('表'), dataIndex: 'name', width: 200 },
        { title: t('数据表'), dataIndex: 'tableName', width: 220, render: (v?: string) => <span style={{ fontFamily: 'monospace' }}>{v || '-'}</span> },
        {
          title: t('实体模型'),
          dataIndex: 'hasEntityModel',
          width: 120,
          render: (v?: boolean) => (v ? <Tag color="green">{t('有')}</Tag> : <Tag color="orange">{t('无')}</Tag>),
        },
        {
          title: t('数据库多出的字段'),
          dataIndex: 'extraColumns',
          render: (cols?: string[]) => (
            <>
              {(cols ?? []).map((c) => (
                <Tag key={c} style={{ marginInlineEnd: 4 }} color="blue">
                  {c}
                </Tag>
              ))}
            </>
          ),
        },
      ]}
    />
  );
}

export default function DbPage({ type }: DbPageProps) {
  const { message } = App.useApp();
  const [rows, setRows] = useState<DbItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [acting, setActing] = useState('');

  // 结构抽屉：当前选中的连接及其结构数据
  const [active, setActive] = useState<DbItem | null>(null);
  const [tables, setTables] = useState<DbSchemaTable[]>([]);
  const [entities, setEntities] = useState<DbSchemaTable[]>([]);
  const [diff, setDiff] = useState<DbDiffTable[]>([]);
  const [structLoading, setStructLoading] = useState(false);
  const [structLoaded, setStructLoaded] = useState(false);
  const [keyword, setKeyword] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRows(await fetchDatabases(type));
    } catch (err) {
      setError(resolveApiErrorMessage(err, t('加载数据库列表失败')));
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 备份 / 备份并压缩 */
  const handleBackup = async (name: string, compress: boolean) => {
    const key = `${name}_${compress ? 'compress' : 'backup'}`;
    setActing(key);
    try {
      await api.client.post(`${type}/${compress ? 'BackupAndCompress' : 'Backup'}`, null, { params: { name } });
      message.success(compress ? t('数据库 {{name}} 备份并压缩成功', { name }) : t('数据库 {{name}} 备份成功', { name }));
      void load();
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('数据库 {{name}} 备份失败', { name })));
    } finally {
      setActing('');
    }
  };

  /** 压缩数据库（回收空闲空间） */
  const handleCompact = async (name: string) => {
    setActing(`${name}_compact`);
    try {
      await compactDatabase(name, type);
      message.success(t('数据库 {{name}} 压缩完成', { name }));
      void load();
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('数据库 {{name}} 压缩失败', { name })));
    } finally {
      setActing('');
    }
  };

  /** 下载表结构 XML */
  const handleDownload = async (name: string) => {
    setActing(`${name}_download`);
    try {
      const blob = await downloadBlob(`${type}/Download`, { name });
      saveBlob(blob, `${name}.xml`);
      message.success(t('表结构已下载'));
    } catch (err) {
      message.error(resolveApiErrorMessage(err, t('下载失败')));
    } finally {
      setActing('');
    }
  };

  /** 打开结构视图：首次打开时并发加载表/实体/差异 */
  const openStructure = async (row: DbItem) => {
    setActive(row);
    setKeyword('');
    setStructLoaded(false);
    setStructLoading(true);
    const name = row.name ?? '';
    try {
      const [tb, en, df] = await Promise.all([
        fetchDbTables(name, type).catch(() => []),
        fetchDbEntities(name, type).catch(() => []),
        fetchDbModelDiff(name, type).catch(() => []),
      ]);
      setTables(tb);
      setEntities(en);
      setDiff(df);
      setStructLoaded(true);
    } finally {
      setStructLoading(false);
    }
  };

  // 结构区放在连接卡片下方（非抽屉），保证与当前连接上下文一一对应
  if (active) {
    return (
      <div>
        <PageHeader
          title={t('数据库 {{name}}', { name: active.name ?? '' })}
          description={`${active.type ?? ''} ${active.version ?? ''}`.trim()}
          extra={
            <Space>
              <Button
                onClick={() => {
                  setActive(null);
                  setTables([]);
                  setEntities([]);
                  setDiff([]);
                }}
              >
                {t('返回连接列表')}
              </Button>
              <Button icon={<CloudDownloadOutlined />} onClick={() => void handleDownload(active.name ?? '')}>
                {t('下载表结构')}
              </Button>
            </Space>
          }
        />
        <Card size="small">
          <Spin spinning={structLoading}>
            {structLoading && !structLoaded ? (
              <div style={{ textAlign: 'center', padding: 48 }}>
                <Spin />
              </div>
            ) : (
              <>
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder={t('按表名筛选')}
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  style={{ maxWidth: 320, marginBottom: 12 }}
                />
                <Tabs
                  items={[
                    { key: 'tables', label: `${t('数据表')} (${tables.length})`, children: <SchemaTables rows={tables} keyword={keyword} /> },
                    { key: 'entities', label: `${t('实体模型')} (${entities.length})`, children: <SchemaTables rows={entities} keyword={keyword} /> },
                    { key: 'diff', label: `${t('模型差异')} (${diff.length})`, children: <DiffTables rows={diff} /> },
                  ]}
                />
              </>
            )}
          </Spin>
        </Card>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title={t('数据库管理')}
        extra={
          <Button icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>
            {t('刷新')}
          </Button>
        }
      />
      <Card size="small">
        {error ? (
          <Empty description={error}>
            <Button onClick={() => void load()}>{t('重试')}</Button>
          </Empty>
        ) : (
          <Spin spinning={loading}>
            <Table<DbItem>
              rowKey={(r) => r.name ?? ''}
              dataSource={rows}
              size="medium"
              pagination={false}
              locale={{ emptyText: t('暂无数据库连接') }}
              scroll={{ x: 'max-content' }}
              columns={[
                { title: t('连接名'), dataIndex: 'name', width: 160 },
                {
                  title: t('数据库类型'),
                  dataIndex: 'type',
                  width: 150,
                  render: (v: string) => <Tag color={typeColor(v)}>{v}</Tag>,
                },
                { title: t('版本'), dataIndex: 'version', width: 180, render: (v?: string) => v || '-' },
                {
                  title: t('驱动'),
                  dataIndex: 'driver',
                  width: 180,
                  render: (v?: string, r?: DbItem) =>
                    v ? (
                      <Tooltip title={r?.driverVersion || ''}>
                        <span>{v}</span>
                      </Tooltip>
                    ) : (
                      '-'
                    ),
                },
                { title: t('实体数'), dataIndex: 'entities', width: 90, render: (v?: number) => v ?? 0 },
                { title: t('表数'), dataIndex: 'tables', width: 90, render: (v?: number) => v ?? 0 },
                { title: t('备份数'), dataIndex: 'backups', width: 90, render: (v?: number) => (v ?? 0) > 0 ? v : 0 },
                {
                  title: t('连接字符串'),
                  dataIndex: 'connStr',
                  width: 380,
                  ellipsis: true,
                  // 连接串长省略，悬浮显示完整值（后端已 Hide 密码，前端再按敏感键兜底）
                  render: (v?: string) => {
                    if (!v) return '-';
                    const hidden = hideConnSecret(maskByName('connstr', v));
                    return (
                      <Tooltip title={hidden} placement="topLeft">
                        <span style={{ fontFamily: 'monospace', fontSize: 12 }}>{hidden}</span>
                      </Tooltip>
                    );
                  },
                },
                {
                  title: t('操作'),
                  key: '__ops',
                  width: 400,
                  render: (_, row) => {
                    const name = row.name ?? '';
                    return (
                      <Space size={4} wrap>
                        <Button size="small" type="primary" onClick={() => void openStructure(row)}>
                          {t('结构')}
                        </Button>
                        <Button
                          size="small"
                          loading={acting === `${name}_backup`}
                          disabled={!!acting}
                          onClick={() => void handleBackup(name, false)}
                        >
                          {t('备份')}
                        </Button>
                        <Popconfirm
                          title={t('备份并压缩数据库？')}
                          description={t('将生成 zip 压缩备份文件，耗时较长')}
                          okText={t('确定')}
                          cancelText={t('取消')}
                          onConfirm={() => void handleBackup(name, true)}
                        >
                          <Button size="small" loading={acting === `${name}_compress`} disabled={!!acting}>
                            {t('备份并压缩')}
                          </Button>
                        </Popconfirm>
                        <Button
                          size="small"
                          icon={<CloudDownloadOutlined />}
                          loading={acting === `${name}_download`}
                          onClick={() => void handleDownload(name)}
                        >
                          {t('下载表结构')}
                        </Button>
                        <Popconfirm
                          title={t('压缩数据库？')}
                          description={t('回收空闲空间，可能耗时较长')}
                          okText={t('确定')}
                          cancelText={t('取消')}
                          onConfirm={() => void handleCompact(name)}
                        >
                          <Button size="small" icon={<CompressOutlined />} loading={acting === `${name}_compact`} disabled={!!acting}>
                            {t('压缩')}
                          </Button>
                        </Popconfirm>
                      </Space>
                    );
                  },
                },
              ]}
            />
          </Spin>
        )}
      </Card>
    </div>
  );
}
