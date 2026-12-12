/**
 * 文件管理（H-05）
 *
 * 端点全部来自 `FileController`（`/api/Admin/File/*`）：
 * Index / Delete / Compress / Decompress / Upload / Download / Copy / Paste / Move / CancelCopy / ClearClipboard。
 *
 * - 浏览：路径面包屑 + 目录/文件表格（名称、大小、修改时间）
 * - 操作：进入目录、下载、删除、压缩、解压（zip）、复制、粘贴、移动
 * - 上传：当前目录，前端做大小/后缀提示（J-04），最终以服务端限制为准
 * - 权限：后端 `FileManagerAuthorize` 对普通管理员返回 403，页面按错误态展示不白屏
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { App, Breadcrumb, Button, Card, Empty, Input, Modal, Result, Space, Table, Tag, Tooltip, Upload } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  ArrowLeftOutlined,
  AudioOutlined,
  CopyOutlined,
  EditOutlined,
  FileImageOutlined,
  FileTextOutlined,
  FileZipOutlined,
  FolderAddOutlined,
  FolderOutlined,
  InboxOutlined,
  PlaySquareOutlined,
  ReloadOutlined,
  ScissorOutlined,
  SnippetsOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import { api } from '@/api';
import { t } from '@/i18n';
import { validateEntryName } from '@/utils/fileEntry';

/** 后端 FileItem（字段与 FileController 返回一致） */
interface FileItem {
  name: string;
  fullName?: string;
  raw?: string;
  directory?: boolean;
  lastWrite?: string;
  size?: string;
}

export interface FilePageProps {
  /** 实体路径前缀，固定 /Admin/File */
  type?: string;
}

/** 上传大小上限提示（MB）：服务端以 CubeSetting.UploadMaxSize 为准 */
const UPLOAD_MAX_MB = 100;

/** 上传后缀白名单（提示用；服务端不做后缀白名单时仍可上传） */
const UPLOAD_ACCEPT = 'image/*,.pdf,.zip,.doc,.docx,.xls,.xlsx,.csv,.json,.txt,.md,.bak,.gz';

/** 判断文件扩展名 */
function extOf(name?: string): string {
  const text = (name || '').toLowerCase();
  const index = text.lastIndexOf('.');
  return index > 0 ? text.slice(index + 1) : '';
}

/** 文件类型分组：图标 + 颜色，参考 ACE 让列表一眼分出图片/压缩包/文档/媒体/代码 */
interface FileKind {
  kind: string;
  label: string;
  icon: React.ReactNode;
  color: string;
  exts: string[];
}

const FILE_KINDS: FileKind[] = [
  {
    kind: 'image',
    label: '图片',
    icon: <FileImageOutlined />,
    color: 'var(--cube-success, #52c41a)',
    exts: ['png', 'jpg', 'jpeg', 'gif', 'bmp', 'webp', 'svg', 'ico', 'tif', 'tiff'],
  },
  {
    kind: 'archive',
    label: '压缩包',
    icon: <FileZipOutlined />,
    color: 'var(--cube-warning, #faad14)',
    exts: ['zip', 'gz', '7z', 'rar', 'tar', 'bz2', 'xz', 'tgz', 'jar'],
  },
  {
    kind: 'document',
    label: '文档',
    icon: <FileTextOutlined />,
    color: 'var(--cube-primary, #1677ff)',
    exts: ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'pdf', 'txt', 'md', 'csv', 'json', 'xml', 'html', 'htm'],
  },
  {
    kind: 'media',
    label: '音视频',
    icon: <PlaySquareOutlined />,
    color: 'var(--cube-info, #1677ff)',
    exts: ['mp4', 'avi', 'mov', 'mkv', 'flv', 'mp3', 'wav', 'flac', 'ogg'],
  },
  {
    kind: 'code',
    label: '代码',
    icon: <AudioOutlined />,
    color: 'var(--cube-danger, #ff4d4f)',
    exts: ['cs', 'js', 'ts', 'vue', 'css', 'scss', 'sql', 'py', 'java', 'go', 'yml', 'yaml', 'config'],
  },
];

/** 按扩展名归类，未命中归为「其它」 */
function kindOf(item: FileItem): Omit<FileKind, 'exts'> {
  if (item.directory)
    return { kind: 'folder', label: '目录', icon: <FolderOutlined />, color: 'var(--cube-warning, #faad14)' };
  const ext = extOf(item.name);
  const hit = FILE_KINDS.find((kind) => kind.exts.includes(ext));
  return hit ?? { kind: 'other', label: '其它', icon: <SnippetsOutlined />, color: 'var(--cube-text-muted)' };
}

/** 目录/文件图标（带类型颜色） */
function itemIcon(item: FileItem) {
  const kind = kindOf(item);
  return <span style={{ color: kind.color, display: 'inline-flex' }}>{kind.icon}</span>;
}

/** 是否压缩包（可解压） */
function isArchive(item: FileItem): boolean {
  return !item.directory && /\.(zip|gz|7z|rar)$/i.test(item.name || '');
}

export default function FilePage({ type = '/Admin/File' }: FilePageProps) {
  const { message, modal } = App.useApp();
  const [path, setPath] = useState('');
  const [sort, setSort] = useState<string | undefined>(undefined);
  const [items, setItems] = useState<FileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ status?: number; message: string } | null>(null);
  /** 已复制的条目数（服务端 session 剪切板） */
  const [clipCount, setClipCount] = useState(0);
  const [clipVisible, setClipVisible] = useState(false);
  /** 新建文件夹 / 重命名弹窗（H-05） */
  const [nameDialog, setNameDialog] = useState<{ mode: 'mkdir' | 'rename'; target?: FileItem; value: string; error: string } | null>(null);
  const [nameSubmitting, setNameSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.client.get(type, { params: { r: path || undefined, sort } });
      const body = res.data as { code?: number; message?: string; data?: FileItem[] };
      if (typeof body?.code === 'number' && body.code !== 0) throw new Error(body.message || t('加载失败'));
      setItems(Array.isArray(body?.data) ? body.data : []);
    } catch (err) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      setError({ status, message: (err as Error)?.message || t('加载失败') });
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [path, sort, type]);

  useEffect(() => {
    void load();
  }, [load]);

  /** 面包屑：根目录 + 路径分段 */
  const crumbs = useMemo(() => {
    const parts = (path || '').split('/').filter(Boolean);
    const list: { title: React.ReactNode }[] = [{ title: <span className="cube-file-crumb">{t('根目录')}</span> }];
    let acc = '';
    for (const part of parts) {
      acc = acc ? `${acc}/${part}` : part;
      const target = acc;
      list.push({
        title: (
          <button type="button" className="cube-file-crumb-link" onClick={() => setPath(target)}>
            {part}
          </button>
        ),
      });
    }
    return list;
  }, [path]);

  const postForm = async (action: string, extra?: Record<string, string>) => {
    const form = new URLSearchParams({ r: path || '', ...(extra ?? {}) });
    return api.client.post(`${type}/${action}`, form);
  };

  /** 单条目动作（Delete/Compress/Decompress）：条目路径作为 r 参数提交 */
  const postItemAction = async (action: string, item: FileItem) => {
    const form = new URLSearchParams({ r: item.fullName || item.name });
    return api.client.post(`${type}/${action}`, form);
  };

  const enterDir = (item: FileItem) => {
    if (!item.directory) return;
    if (item.name === '../') {
      const parts = (path || '').split('/').filter(Boolean);
      parts.pop();
      setPath(parts.join('/'));
      return;
    }
    setPath(item.fullName || item.name);
  };

  const download = async (item: FileItem) => {
    try {
      const res = await api.client.post(`${type}/Download`, new URLSearchParams({ r: item.fullName || item.name }), {
        responseType: 'blob',
      });
      const blob = res.data as Blob;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = item.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      message.error((err as Error)?.message || t('下载失败'));
    }
  };

  const act = (item: FileItem, action: string, confirmText?: string) => {
    const run = async () => {
      try {
        await postItemAction(action, item);
        message.success(t('操作成功'));
        void load();
      } catch (err) {
        message.error((err as Error)?.message || t('操作失败'));
      }
    };
    if (!confirmText) {
      void run();
      return;
    }
    modal.confirm({
      title: confirmText,
      content: item.name,
      okText: t('确定'),
      okButtonProps: { danger: action === 'Delete' },
      cancelText: t('取消'),
      onOk: run,
    });
  };

  const copy = async (item: FileItem) => {
    try {
      await postForm('Copy', { f: item.fullName || item.name });
      setClipCount((n) => n + 1);
      setClipVisible(true);
      message.success(t('已复制到剪切板'));
      void load();
    } catch (err) {
      message.error((err as Error)?.message || t('操作失败'));
    }
  };

  const paste = async (mode: 'Paste' | 'Move') => {
    try {
      await postForm(mode);
      setClipVisible(false);
      setClipCount(0);
      message.success(t('操作成功'));
      void load();
    } catch (err) {
      message.error((err as Error)?.message || t('操作失败'));
    }
  };

  const cancelClipboard = async () => {
    try {
      await postForm('ClearClipboard');
      setClipVisible(false);
      setClipCount(0);
    } catch {
      // 静默
    }
  };

  /** 打开新建文件夹弹窗 */
  const openMkdir = () => setNameDialog({ mode: 'mkdir', value: '', error: '' });

  /** 打开重命名弹窗（文件与目录都支持） */
  const openRename = (item: FileItem) => setNameDialog({ mode: 'rename', target: item, value: item.name, error: '' });

  /** 提交新建文件夹 / 重命名（名称非空且不含 / \ ..，服务端仍会再校验一次） */
  const submitName = async () => {
    if (!nameDialog) return;
    const invalid = validateEntryName(nameDialog.value);
    if (invalid) {
      setNameDialog({
        ...nameDialog,
        error: invalid === 'empty' ? t('名称不能为空') : t('名称不能包含斜杠或双点'),
      });
      return;
    }
    const name = nameDialog.value.trim();
    setNameSubmitting(true);
    try {
      const res =
        nameDialog.mode === 'mkdir'
          ? await postForm('Mkdir', { name })
          : await postForm('Rename', { r: nameDialog.target?.fullName || nameDialog.target?.name || '', name });
      const body = res.data as { message?: string } | undefined;
      message.success(body?.message || t('操作成功'));
      setNameDialog(null);
      void load();
    } catch (err) {
      setNameDialog({ ...nameDialog, error: (err as Error)?.message || t('操作失败') });
    } finally {
      setNameSubmitting(false);
    }
  };

  /** 上传前本地提示（服务端仍会校验其自身上限与权限） */
  const beforeUpload = (file: File) => {
    if (file.size > UPLOAD_MAX_MB * 1024 * 1024) {
      message.error(t('文件大小不能超过 {{size}} MB', { size: UPLOAD_MAX_MB }));
      return Upload.LIST_IGNORE;
    }
    return true;
  };

  const uploadFile = async (file: File) => {
    const form = new FormData();
    form.append('r', path || '');
    form.append('file', file);
    try {
      await api.client.post(`${type}/Upload`, form);
      message.success(t('上传成功'));
      void load();
    } catch (err) {
      message.error((err as Error)?.message || t('上传失败'));
    }
  };

  const columns: ColumnsType<FileItem> = [
    {
      title: t('名称'),
      dataIndex: 'name',
      key: 'name',
      render: (_, row) => (
        <button
          type="button"
          className={row.directory ? 'cube-file-name is-dir' : 'cube-file-name'}
          onClick={() => (row.directory ? enterDir(row) : void download(row))}
        >
          {itemIcon(row)}
          <span>{row.name}</span>
        </button>
      ),
    },
    {
      title: t('大小'),
      dataIndex: 'size',
      key: 'size',
      width: 110,
      align: 'right',
      sorter: true,
      render: (value?: string) => value || '—',
    },
    {
      title: t('修改时间'),
      dataIndex: 'lastWrite',
      key: 'lastWrite',
      width: 180,
      sorter: true,
      render: (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '—'),
    },
    {
      title: t('类型'),
      key: 'fileType',
      width: 110,
      render: (_, row) =>
        row.directory ? (
          <Tag>{t('目录')}</Tag>
        ) : (
          <Tag color={kindOf(row).color} bordered={false}>
            {extOf(row.name).toUpperCase() || t('其它')}
          </Tag>
        ),
    },
    {
      title: t('操作'),
      key: '__ops',
      width: 360,
      render: (_, row) => (
        <Space size={0} wrap>
          {row.directory ? (
            <Button type="link" size="small" onClick={() => enterDir(row)}>
              {t('进入')}
            </Button>
          ) : (
            <Button type="link" size="small" onClick={() => void download(row)}>
              {t('下载')}
            </Button>
          )}
          <Button type="link" size="small" icon={<CopyOutlined />} onClick={() => void copy(row)}>
            {t('复制')}
          </Button>
          <Button type="link" size="small" icon={<EditOutlined />} onClick={() => openRename(row)}>
            {t('重命名')}
          </Button>
          {isArchive(row) && (
            <Button type="link" size="small" onClick={() => act(row, 'Decompress')}>
              {t('解压')}
            </Button>
          )}
          <Button type="link" size="small" onClick={() => act(row, 'Compress')}>
            {t('压缩')}
          </Button>
          <Button type="link" size="small" danger onClick={() => act(row, 'Delete', t('确定删除？'))}>
            {t('删除')}
          </Button>
        </Space>
      ),
    },
  ];

  if (error?.status === 403) {
    return (
      <Card className="cube-entity-card">
        <Result
          status="403"
          title={t('没有权限访问文件管理')}
          subTitle={t('文件管理仅对系统管理员或已授权角色开放（EnableFileManager）。')}
          extra={
            <Button type="primary" onClick={() => window.history.back()}>
              {t('返回上一页')}
            </Button>
          }
        />
      </Card>
    );
  }

  return (
    <Card className="cube-entity-card" size="small" styles={{ body: { paddingTop: 12 } }}>
      <div className="cube-file-head">
        <Space direction="vertical" size={2} style={{ minWidth: 0, flex: 1 }}>
          <div className="cube-file-title">
            <FolderOutlined /> {t('文件管理')}
          </div>
          <Breadcrumb items={crumbs} />
        </Space>
        <Space wrap>
          {path && (
            <Button icon={<ArrowLeftOutlined />} onClick={() => enterDir({ name: '../', directory: true })}>
              {t('上一级')}
            </Button>
          )}
          {clipVisible && (
            <>
              <Tag color="blue">{t('剪切板 {{count}} 项', { count: clipCount })}</Tag>
              <Button size="small" icon={<InboxOutlined />} onClick={() => void paste('Paste')}>
                {t('粘贴')}
              </Button>
              <Button size="small" icon={<ScissorOutlined />} onClick={() => void paste('Move')}>
                {t('移动')}
              </Button>
              <Button size="small" type="link" onClick={() => void cancelClipboard()}>
                {t('清空')}
              </Button>
            </>
          )}
          <Upload
            accept={UPLOAD_ACCEPT}
            showUploadList={false}
            beforeUpload={beforeUpload}
            customRequest={({ file, onSuccess, onError }) => {
              void uploadFile(file as File)
                .then(() => onSuccess?.(undefined))
                .catch((err) => onError?.(err as Error));
            }}
          >
            <Button type="primary" icon={<UploadOutlined />}>
              {t('上传')}
            </Button>
          </Upload>
          <Button icon={<FolderAddOutlined />} onClick={openMkdir}>
            {t('新建文件夹')}
          </Button>
          <Tooltip title={t('刷新')}>
            <Button icon={<ReloadOutlined />} aria-label={t('刷新')} onClick={() => void load()} />
          </Tooltip>
        </Space>
      </div>

      {error && error.status !== 403 ? (
        <Result
          status="error"
          title={t('加载失败')}
          subTitle={error.message}
          extra={
            <Button type="primary" onClick={() => void load()}>
              {t('重试')}
            </Button>
          }
        />
      ) : (
        <Table<FileItem>
          rowKey={(row) => row.fullName || row.name}
          size="middle"
          loading={loading}
          columns={columns}
          dataSource={items}
          scroll={{ x: 'max-content' }}
          pagination={false}
          onChange={(_p, _f, sorter) => {
            const field = Array.isArray(sorter) ? sorter[0]?.columnKey : sorter.columnKey;
            if (field === 'size') setSort('size');
            else if (field === 'lastWrite') setSort('lastwrite');
            else setSort(undefined);
          }}
          locale={{
            emptyText: (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t('当前目录为空')}>
                <Upload
                  accept={UPLOAD_ACCEPT}
                  showUploadList={false}
                  beforeUpload={beforeUpload}
                  customRequest={({ file, onSuccess, onError }) => {
                    void uploadFile(file as File)
                      .then(() => onSuccess?.(undefined))
                      .catch((err) => onError?.(err as Error));
                  }}
                >
                  <Button type="primary" icon={<UploadOutlined />}>
                    {t('上传文件')}
                  </Button>
                </Upload>
              </Empty>
            ),
          }}
        />
      )}
      <div className="cube-file-foot">
        <span className="cube-file-muted">
          {t('上传后缀白名单：{{accept}}', { accept: UPLOAD_ACCEPT.replace('image/*', 'png/jpg/gif/webp') })}
        </span>
        <span className="cube-file-muted">{t('大小上限 {{size}} MB（以服务端配置为准）', { size: UPLOAD_MAX_MB })}</span>
      </div>

      <Modal
        open={!!nameDialog}
        title={nameDialog?.mode === 'mkdir' ? t('新建文件夹') : t('重命名')}
        okText={t('确定')}
        cancelText={t('取消')}
        confirmLoading={nameSubmitting}
        onOk={() => void submitName()}
        onCancel={() => setNameDialog(null)}
        destroyOnHidden
      >
        <div className="cube-file-dialog">
          <div className="cube-file-dialog-label">
            {nameDialog?.mode === 'mkdir' ? t('文件夹名称') : t('新名称')}
          </div>
          <Input
            autoFocus
            value={nameDialog?.value ?? ''}
            status={nameDialog?.error ? 'error' : undefined}
            placeholder={nameDialog?.mode === 'mkdir' ? t('文件夹名称') : t('新名称')}
            onChange={(e) => setNameDialog((prev) => (prev ? { ...prev, value: e.target.value, error: '' } : prev))}
            onPressEnter={() => void submitName()}
          />
          {nameDialog?.error ? <div className="cube-file-dialog-error">{nameDialog.error}</div> : null}
          {nameDialog?.mode === 'rename' && nameDialog.target ? (
            <div className="cube-file-muted">
              {t('当前名称')}：{nameDialog.target.name}
            </div>
          ) : null}
        </div>
      </Modal>
    </Card>
  );
}
