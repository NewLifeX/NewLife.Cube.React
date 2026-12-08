/**
 * 表单表单项（label | 控件 | description 同排三栏，对齐 MVC _Form_Item）
 *
 * 供 FormDialog / FormPage / ConfigPage 共用：
 * - Form.Item 直接包裹 FieldControl，保证 value/onChange 注入与表单状态联动；
 * - 标签与描述列由 CSS Grid 同排布局（见 styles/entity.css `.cube-form-inline-*`）；
 * - 描述列仅当裁剪后非空时渲染，单行省略、悬浮显示完整；
 * - 必填/邮箱/手机校验规则内聚于此，视图无需重复构建。
 */
import { Col, Form } from 'antd';
import type { RuleObject } from 'antd/es/form';
import FieldControl from '@/components/field/FieldControl';
import { t } from '@/i18n';
import { isFullWidthControl, isUserField, mapValueKey, resolveControl, resolveDescription } from '@/utils/fieldControl';
import { isValidJsonText } from '@/utils/json';
import { validateCronDetail } from '@/utils/cron';
import type { FieldMeta } from '@/types/field';
import { useReactSetting } from '@/stores/reactSetting';

export interface FormFieldItemProps {
  /** 字段元数据 */
  field: FieldMeta;
  /** 实体路径前缀（上传需要，如 '/Admin/User'） */
  apiPrefix?: string;
  /** 主记录主键（上传需要，0=新增） */
  recordId?: number | string;
  /** 表单列数（1/2/3，默认 2） */
  columns?: 1 | 2 | 3;
  /** 必填覆盖（preset.requiredWhen 的结果；未传时用字段自身 required） */
  required?: boolean;
}

/**
 * 是否应在表单上强制填写
 *
 * 后端 meta 的 required 对非空值类型（数值/布尔/枚举/日期）同样为 true，
 * 但它表示数据库列不可空，而非用户必须输入：省略时服务端取 CLR 默认值（与 MVC 表单一致）。
 * 只有非空引用类型（String）缺失会触发 ApiController 隐式必填 400，才需要前端拦截。
 *
 * @param meta 字段元数据
 * @param required preset.requiredWhen 的显式覆盖
 * @returns 是否需要必填校验
 */
function needsRequiredRule(meta: FieldMeta, required?: boolean): boolean {
  if (required !== undefined) return required;
  // 用户/大基数关联（ItemType=user）以编号存储，数值类型也要按元数据必填，避免空选提交 0/不传
  if (isUserField(meta)) return meta.required === true;
  return meta.required === true && meta.typeName === 'String';
}

/** 构建字段校验规则（必填 + 邮箱/手机格式） */
function buildRules(meta: FieldMeta, required?: boolean): RuleObject[] {
  const rules: RuleObject[] = [];
  const label = meta.displayName || meta.name;
  if (needsRequiredRule(meta, required)) {
    if (isUserField(meta)) {
      // Ant Form 把数字 0 视为有效值；用户编号 0 表示未选择，必须额外拦截
      rules.push({
        validator: (_rule, value) => {
          const id = Number(value);
          return Number.isFinite(id) && id > 0
            ? Promise.resolve()
            : Promise.reject(new Error(t('请输入{{name}}', { name: label })));
        },
      });
    } else {
      rules.push({ required: true, message: t('请输入{{name}}', { name: label }) });
    }
  }
  if (meta.itemType === 'mail') {
    rules.push({ type: 'email', message: t('邮箱格式不正确') });
  }
  if (meta.itemType === 'mobile') {
    rules.push({ pattern: /^1\d{10}$/, message: t('手机号格式不正确') });
  }
  if (meta.itemType?.toLowerCase() === 'json') {
    rules.push({
      validator: (_rule, value) => {
        const text = value === null || value === undefined ? '' : String(value);
        if (!text.trim() || isValidJsonText(text)) return Promise.resolve();
        return Promise.reject(new Error(t('JSON 格式不正确')));
      },
    });
  }
  // Cron（itemType=cron）：段数不足或任一段越界都要拦在提交前，不能只靠编辑器里的黄色提示
  if (resolveControl(meta) === 'cron') {
    rules.push({
      validator: (_rule, value) => {
        const text = value === null || value === undefined ? '' : String(value).trim();
        // 非必填时允许留空
        if (!text) return Promise.resolve();
        const { valid, count, error } = validateCronDetail(text);
        if (valid) return Promise.resolve();
        if (!error) {
          return Promise.reject(new Error(t('Cron 表达式需要六段：秒 分 时 日 月 周（当前 {{count}} 段）', { count })));
        }
        return Promise.reject(
          new Error(
            t('第 {{index}} 段（{{label}}）的值 {{value}} 超出范围 {{range}}', {
              index: error.index + 1,
              label: t(error.label),
              value: error.value,
              range: error.range,
            }),
          ),
        );
      },
    });
  }
  return rules;
}

export default function FormFieldItem({ field, apiPrefix, recordId, columns = 2, required }: FormFieldItemProps) {
  const control = resolveControl(field);
  const fullWidth = isFullWidthControl(control);
  const displayName = field.displayName || field.name;
  const desc = resolveDescription(field);
  // React 皮肤设置：表单风格（inline-三栏同排 / vertical-标签一行控件一行）与注释显示方式
  const { formStyle, descMode } = useReactSetting();
  // 级联：父字段（parentField）当前值 → LovSelect 子字典过滤
  const form = Form.useFormInstance();
  const allValues = Form.useWatch([], form) as Record<string, unknown> | undefined;
  const parentValue = field.parentField && allValues ? allValues[field.parentField] : undefined;
  const span = fullWidth ? 24 : Math.floor(24 / columns);
  // 响应式栅格（B-09/B-10）：手机单列、平板两列、≥1200 三列（对齐设计稿"三列栅格"）
  const wideSpan = fullWidth ? 24 : Math.floor(24 / Math.max(columns, 3));
  const colProps = fullWidth
    ? { xs: 24, sm: 24, md: 24 }
    : { xs: 24, sm: columns > 1 ? 12 : 24, md: span, lg: span, xl: wideSpan };

  // antd6 风格：标签一行 + 控件一行，注释小字跟在标签后（descMode=1）或问号图标悬浮（descMode=2）
  if (formStyle === 'vertical') {
    const labelNode =
      desc && descMode === 1 ? (
        <span className="cube-form-vertical-label">
          {displayName}
          <span className="cube-form-vertical-desc">{desc}</span>
        </span>
      ) : (
        displayName
      );
    return (
      <Col {...colProps}>
        <Form.Item
          name={mapValueKey(field)}
          label={labelNode}
          tooltip={descMode === 2 && desc ? desc : undefined}
          rules={buildRules(field, required)}
          className="cube-form-vertical-item"
        >
          <FieldControl field={field} apiPrefix={apiPrefix} recordId={recordId} parent={parentValue} />
        </Form.Item>
      </Col>
    );
  }

  // MVC 风格：label | 控件 | description 同排三栏
  const cls = [
    'cube-form-inline-cell',
    desc ? 'cube-form-inline-cell--desc' : '',
    fullWidth ? 'cube-form-inline-cell--top' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Col {...colProps}>
      <div className={cls}>
        <label className="cube-form-inline-label" title={displayName}>
          {displayName}
        </label>
        <Form.Item name={mapValueKey(field)} rules={buildRules(field, required)} className="cube-form-inline-control">
          <FieldControl field={field} apiPrefix={apiPrefix} recordId={recordId} parent={parentValue} />
        </Form.Item>
        {desc && (
          <div className="cube-form-inline-desc" title={desc}>
            {desc}
          </div>
        )}
      </div>
    </Col>
  );
}
