/**
 * 表格列设置（齿轮按钮 + 右侧抽屉，C-04）
 *
 * 勾选显示/隐藏列、上下调整顺序、设置固定列（左/右），恢复默认，
 * 持久化到浏览器 `localStorage`（按页面路径分桶）。
 * 呈现架构 §4.1 规则3：`/meta` 只给全量列与默认显隐，用户偏好存在浏览器并覆盖默认值；
 * 保存后由页面重新应用本地偏好，无需重取元数据。
 */
import { useEffect, useState } from 'react';
import { App, Button, Checkbox, Drawer, Select, Tooltip } from 'antd';
import { ArrowDownOutlined, ArrowUpOutlined, SettingOutlined } from '@ant-design/icons';
import { t } from '@/i18n';
import { toFieldMeta } from '@/types/field';
import type { FieldMapping } from '@newlifex/cube';
import { clearColumnPrefs, loadColumnPrefs, saveColumnPrefs, type ColumnPrefs } from '../utils/columnPrefs';

export interface ColumnSettingProps {
  /** 页面路径，如 /Cube/Area */
  type: string;
  /** 全部可用字段（meta.allList，应用配置前） */
  allFields: FieldMapping[];
  /** 当前可见字段名列表（meta.list 中 visible 未隐藏的） */
  visibleFields: string[];
  /** 保存/{t('恢复默认')}后回调（重新加载页面元数据） */
  onChanged: () => void;
}

/** 过滤可见字段：visible !== false 的字段参与渲染（已应用用户列偏好） */
export function filterVisibleFields(fields: FieldMapping[]): FieldMapping[] {
  return fields.filter((f) => toFieldMeta(f.field).visible !== false);
}

/** 固定列侧 */
type FixedSide = 'none' | 'left' | 'right';

export default function ColumnSetting({ type, allFields, visibleFields, onChanged }: ColumnSettingProps) {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [order, setOrder] = useState<string[]>([]);
  const [hidden, setHidden] = useState<string[]>([]);
  const [fixed, setFixed] = useState<Record<string, 'left' | 'right'>>({});

  // 打开面板时初始化本地状态：顺序 = 全量字段顺序；隐藏 = 全量 - 当前可见
  useEffect(() => {
    if (open) {
      const names = allFields.map((f) => toFieldMeta(f.field).name);
      setOrder(names);
      const vis = new Set(visibleFields);
      setHidden(names.filter((n) => !vis.has(n)));
      // 回显已保存的固定列；否则只改显隐再保存会把原固定列悄悄清空
      setFixed({ ...(loadColumnPrefs(type)?.fixed ?? {}) });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const list = order
    .map((name) => {
      const m = allFields.find((f) => toFieldMeta(f.field).name === name);
      return { name, meta: m ? toFieldMeta(m.field) : null };
    })
    .filter((x) => x.meta !== null);

  const toggle = (name: string) => {
    setHidden((prev) => (prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]));
  };

  const move = (name: string, dir: -1 | 1) => {
    setOrder((prev) => {
      const i = prev.indexOf(name);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };

  const setFixedSide = (name: string, side: FixedSide) => {
    setFixed((prev) => {
      const next = { ...prev };
      if (side === 'none') delete next[name];
      else next[name] = side;
      return next;
    });
  };

  const persist = (prefs: ColumnPrefs) => {
    saveColumnPrefs(type, prefs);
    message.success(t('列设置已保存'));
    setOpen(false);
    onChanged();
  };

  const handleSave = () => persist({ order, hidden, fixed });
  const handleReset = () => {
    clearColumnPrefs(type);
    message.success(t('操作成功'));
    setOpen(false);
    onChanged();
  };

  const content = (
    <div className="cube-column-setting">
      <div className="cube-column-setting-hint">{t('勾选显示的列，拖动箭头调整顺序，可固定到左侧或右侧')}</div>
      {list.length === 0 && <div style={{ color: 'var(--cube-text-muted)' }}>{t('无可用字段')}</div>}
      {list.map(({ name, meta }, idx) => {
        const side: FixedSide = fixed[name] ?? 'none';
        return (
          <div key={name} className="cube-column-setting-row">
            <Checkbox checked={!hidden.includes(name)} onChange={() => toggle(name)} style={{ flex: 1, minWidth: 0 }}>
              <span className="cube-column-setting-name" title={meta!.displayName || name}>
                {meta!.displayName || name}
              </span>
            </Checkbox>
            <Select
              size="small"
              value={side}
              style={{ width: 78 }}
              onChange={(v) => setFixedSide(name, v as FixedSide)}
              options={[
                { value: 'none', label: t('不固定') },
                { value: 'left', label: t('固定左侧') },
                { value: 'right', label: t('固定右侧') },
              ]}
            />
            <Tooltip title={t('上移')}>
              <Button type="text" size="small" icon={<ArrowUpOutlined />} disabled={idx === 0} onClick={() => move(name, -1)} />
            </Tooltip>
            <Tooltip title={t('下移')}>
              <Button
                type="text"
                size="small"
                icon={<ArrowDownOutlined />}
                disabled={idx === list.length - 1}
                onClick={() => move(name, 1)}
              />
            </Tooltip>
          </div>
        );
      })}
      <div className="cube-column-setting-actions">
        <Button onClick={handleReset}>{t('恢复默认')}</Button>
        <Button type="primary" onClick={handleSave}>
          {t('保存')}
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <Tooltip title={t('列设置')}>
        <Button
          aria-label={t('列设置')}
          type="text"
          icon={<SettingOutlined />}
          onClick={() => setOpen(true)}
          data-testid="column-setting-trigger"
        />
      </Tooltip>
      <Drawer
        title={t('列设置')}
        placement="right"
        width={360}
        open={open}
        onClose={() => setOpen(false)}
        className="cube-column-setting-drawer"
      >
        {content}
      </Drawer>
    </>
  );
}
