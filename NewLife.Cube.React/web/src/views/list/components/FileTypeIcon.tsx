/**
 * 导出格式文件图标
 *
 * 五种导出格式使用同一套文件轮廓 + 不同色标识，既统一又能在菜单里一眼区分；
 * 图标只作辅助，菜单文字始终保留。
 */
export type ExportFileKind = 'xlsx' | 'csv' | 'json' | 'xml' | 'zip';

const FILE_GLYPHS: Record<ExportFileKind, string> = {
  xlsx: 'X',
  csv: 'CSV',
  json: '{}',
  xml: '<>',
  zip: 'ZIP',
};

/** 归一导出格式名：兼容导出接口的 Excel/Csv/Json/Xml/Zip 与文件扩展名 */
export function resolveExportFileKind(format: string): ExportFileKind {
  const value = String(format ?? '').trim().toLowerCase();
  if (value === 'excel' || value === 'xlsx') return 'xlsx';
  if (value === 'csv') return 'csv';
  if (value === 'xml') return 'xml';
  if (value === 'zip') return 'zip';
  return 'json';
}

export default function FileTypeIcon({ format }: { format: string }) {
  const kind = resolveExportFileKind(format);
  return (
    <span
      className={`cube-file-type-icon cube-file-type-icon--${kind}`}
      data-format-icon={kind}
      aria-hidden="true"
    >
      <svg viewBox="0 0 20 20" fill="none" focusable="false">
        <path
          d="M4.5 2.25h6.9l4.1 4.1v11.4h-11z"
          fill="currentColor"
          fillOpacity=".08"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
        <path
          d="M11.4 2.25v4.1h4.1"
          stroke="currentColor"
          strokeWidth="1.3"
          strokeLinejoin="round"
        />
      </svg>
      <span className="cube-file-type-icon__badge">{FILE_GLYPHS[kind]}</span>
    </span>
  );
}
