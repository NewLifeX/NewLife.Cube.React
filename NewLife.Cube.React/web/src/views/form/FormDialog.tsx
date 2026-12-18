/**
 * 列表表单弹窗（命令式 add/edit Modal）
 *
 * 依据 FieldMapping 渲染 FieldControl，提交时 serializeSubmitModel 序列化。
 * 编辑模式自动回填行数据（mapDataToFormValues 按字段名大小写不敏感匹配，布尔串转布尔、多选转数组）。
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { App, Button, Form, Modal, Row, Tabs } from 'antd';
import FormFieldItem from './FormFieldItem';
import {
  groupByCategory,
  findPresetPatch,
  applyPresetDefaults,
  isEditableFormField,
  mapDataToFormValues,
  mapUrlParamsToFormDefaults,
  pickChangedModel,
  resolveFormLayout,
  serializeSubmitModel,
  mapValueKey,
} from '@/utils/fieldControl';
import { t } from '@/i18n';
import { toFieldMeta, type FieldMeta } from '@/types/field';
import { getValueByKey, setValueByKey } from '@/utils/url';
import type { FieldMapping, PagePreset } from '@newlifex/cube';
import { useAiFillForm } from '@/hooks/useAiFillForm';
import { subscribeFieldErrors } from '@/utils/fieldErrors';
import { applyFieldErrors } from '@/utils/formErrors';

export interface FormDialogProps {
  open: boolean;
  title?: string;
  mode: 'add' | 'edit';
  fields: FieldMapping[];
  /** 编辑时的行数据（含主键） */
  row?: Record<string, unknown> | null;
  apiPrefix?: string;
  submitting?: boolean;
  onSubmit?: (data: Record<string, unknown>) => Promise<void>;
  onCancel?: () => void;
  /** 页面呈现配置的表单段（列数/分组/字段补丁） */
  formPreset?: PagePreset['form'] | null;
  /** 新增模式的 URL 查询参数预填（如从租户列表带 tenantId 进入关系新增，SPA-63r） */
  initialQuery?: Record<string, unknown>;
  /** 自定义弹窗页脚；保留默认按钮时复用同一套校验、保存与防重复提交 */
  renderFooter?: (info: { submitForm: string; okText: string; cancelText: string }) => React.ReactNode;
}

export default function FormDialog({
  open,
  title = t('新增'),
  mode,
  fields,
  row,
  apiPrefix,
  submitting,
  onSubmit,
  onCancel,
  formPreset,
  initialQuery,
  renderFooter,
}: FormDialogProps) {
  const { message, modal } = App.useApp();
  const [form] = Form.useForm();
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<{
    fields: string[];
    values: Record<string, unknown>;
  } | null>(null);
  const pendingSubmit = useRef<Promise<boolean> | null>(null);
  const [attempt, setAttempt] = useState(0);
  const formId = useId();
  // AI 填表：弹窗打开时监听 AiAssistant 派发的 cube:ai-fill-form 事件
  useAiFillForm(form, open);

  // 表单字段元数据（过滤主键与只读字段；映射显示字段只读但关联键可编辑时保留，编辑时主键由 setFieldsValue(row) 保留）
  const metas = useMemo(() => fields.map((f) => toFieldMeta(f.field)).filter((f) => isEditableFormField(f)), [fields]);
  // 主键字段名（元数据大小写可能变化，统一按 FieldMeta 读取）
  const pkName = useMemo(() => fields.map((f) => toFieldMeta(f.field)).find((f) => f.primaryKey)?.name, [fields]);

  // 表单布局：preset 覆盖优先，否则按 auto 规则（≤1 分类平铺；2~3 分类且 ≤24 字段分区；否则 Tabs）
  const layout = useMemo(() => resolveFormLayout(metas, formPreset), [metas, formPreset]);
  const presetPatch = formPreset?.patch;
  const filtersValues = Boolean(
    presetPatch && Object.entries(presetPatch).some(([name, p]) => p?.visibleWhen && !name.startsWith('$')),
  );
  // 条件显隐/必填（preset.visibleWhen / requiredWhen）
  const watchedValues = Form.useWatch([], form) as Record<string, unknown> | undefined;
  const values = filtersValues ? watchedValues : undefined;
  const visibleMetas = useMemo(
    () => metas.filter((m) => findPresetPatch(formPreset?.patch, m.name)?.visibleWhen?.(values ?? {}) !== false),
    [metas, formPreset, values],
  );
  const isHiddenByPreset = useCallback(
    (name: string, current: Record<string, unknown>) =>
      findPresetPatch(presetPatch, name)?.visibleWhen?.(current) === false,
    [presetPatch],
  );
  const groups = useMemo(
    () => (layout.mode === 'flat' ? null : groupByCategory(visibleMetas)),
    [layout.mode, visibleMetas],
  );

  // 打开时初始化表单值
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setDirty(false);
    setErrors(null);
    setAttempt(0);
    pendingSubmit.current = null;
    if (mode === 'edit' && row) {
      // 后端 camelCase 数据 → 表单字段名（PascalCase）大小写不敏感回填
      const values = mapDataToFormValues(
        row,
        fields.map((f) => toFieldMeta(f.field)),
      );
      form.setFieldsValue(values);
    } else if (mode === 'add') {
      // 新增表单初值：preset.form.patch[字段].defaultValue，再用 URL 查询参数预填
      // （如从租户列表带 ?tenantId=5 进入关系新增，直接把租户填好；SPA-63r）
      const defaults: Record<string, unknown> = {};
      applyPresetDefaults(defaults, metas, formPreset?.patch);
      const values = {
        ...defaults,
        ...mapUrlParamsToFormDefaults(initialQuery, metas, formPreset?.patch),
      };
      if (Object.keys(values).length) form.setFieldsValue(values);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, row, form, fields, metas, formPreset]);

  const validateCurrent = async (once = false) => {
    const current = form.getFieldsValue(true);
    const hidden = metas.filter((m) => isHiddenByPreset(mapValueKey(m), current));
    // 条件隐藏字段的旧错误不能阻止保存。
    form.setFields(hidden.map((m) => ({ name: mapValueKey(m), errors: [] })));
    const fields = metas.filter((m) => !hidden.includes(m)).map((m) => mapValueKey(m));
    try {
      const values = await form.validateFields(fields);
      return {
        values: { ...current, ...values },
        errorFields: [] as { name: (string | number)[] }[],
      };
    } catch (error) {
      const errors = (error as { errorFields?: { name: (string | number)[] }[] })?.errorFields ?? [];
      if (once) throw error;
      return { values: current, errorFields: errors };
    }
  };

  const handleOk = async () => {
    if (pendingSubmit.current) return;
    const task = (async () => {
      try {
        const current = await validateCurrent(renderFooter != null);
        if (current.errorFields.length) {
          setErrors({
            fields: current.errorFields.map((e) => String(e.name[0])),
            values: current.values,
          });
          return false;
        }
        const values = serializeSubmitModel(current.values, metas);
        let model = applyPresetDefaults(values, metas, formPreset?.patch);
        // 编辑模式：只提交变更字段，避免整表覆盖与后端对大小写别名字段的反射歧义
        if (mode === 'edit' && row) {
          // 初始模型与提交模型同口径：回填映射 → 序列化 → preset 默认值
          const initialValues = mapDataToFormValues(row, metas);
          const initialModel = applyPresetDefaults(
            serializeSubmitModel(initialValues, metas),
            metas,
            formPreset?.patch,
          );
          model = pickChangedModel(model, initialModel, metas);
        }
        // 编辑模式：主键字段未渲染为 Form.Item（metas 已过滤主键），validateFields 不一定返回主键；
        // 从行数据按主键字段名显式合并到 body，api-core 据此拼出 PUT {type}/{id}
        if (mode === 'edit' && row) {
          if (pkName && getValueByKey(model, pkName) === undefined) {
            const id = getValueByKey(row, pkName);
            if (id !== undefined) setValueByKey(model, pkName, id);
          }
        }
        await onSubmit?.(model);
        setErrors(null);
        setAttempt(0);
        return true;
      } catch (err) {
        // 校验失败或提交失败
        if ((err as Error)?.message) message.error((err as Error).message);
        return false;
      }
    })();
    pendingSubmit.current = task;
    try {
      return await task;
    } finally {
      pendingSubmit.current = null;
    }
  };

  useEffect(() => {
    if (
      !open ||
      !errors ||
      !presetPatch ||
      !errors.fields.some((name) => isHiddenByPreset(name, form.getFieldsValue()))
    )
      return;
    const current = form.getFieldsValue();
    const hidden = errors.fields.filter((name) => isHiddenByPreset(name, current));
    if (!hidden.length) return;
    form.setFields(hidden.map((name) => ({ name, errors: [] })));
    setErrors({
      fields: errors.fields.filter((name) => !hidden.includes(name)),
      values: current,
    });
  }, [attempt, errors, form, values, open, presetPatch, isHiddenByPreset]);

  // 后端字段级错误就地显示（D-04）
  useEffect(() => {
    if (!open) return;
    return subscribeFieldErrors((errors) => {
      applyFieldErrors(form, metas, errors);
    });
  }, [open, form, metas]);

  const handleCancel = () => {
    if (!dirty) {
      onCancel?.();
      return;
    }
    modal.confirm({
      title: t('有未保存的修改'),
      content: t('离开后修改的内容将丢失，确定离开吗？'),
      okText: t('放弃修改'),
      cancelText: t('继续编辑'),
      okButtonProps: { danger: true },
      onOk: () => onCancel?.(),
    });
  };

  // 上传关联的主记录主键（编辑模式从行数据按主键字段名取值，避免假设主键是行对象首字段）
  const recordId =
    mode === 'edit' && row ? (getValueByKey(row, pkName ?? 'id') as number | string | undefined) : undefined;

  /** 渲染一组字段栅格（分组内 / 平铺共用，label|控件|description 同排） */
  const renderFields = (list: FieldMeta[]) => (
    <Row gutter={16}>
      {list.map((meta) => (
        <FormFieldItem
          key={meta.name}
          field={meta}
          apiPrefix={apiPrefix}
          recordId={recordId}
          columns={layout.columns}
          required={findPresetPatch(formPreset?.patch, meta.name)?.requiredWhen?.(values ?? {})}
        />
      ))}
    </Row>
  );

  return (
    <Modal
      open={open}
      title={title}
      onCancel={handleCancel}
      confirmLoading={submitting}
      width={1040}
      style={{ maxWidth: '92vw', top: 24 }}
      destroyOnHidden
      // 高度自适应：内容少时模态窗贴合内容，接近视口上限才出现滚动条；overflowX 兜底横向溢出
      styles={{
        body: {
          maxHeight: 'calc(100vh - 200px)',
          overflowY: 'auto',
          overflowX: 'hidden',
        },
      }}
      footer={
        renderFooter
          ? () =>
              renderFooter({
                submitForm: formId,
                okText: t('保存'),
                cancelText: t('取消'),
              })
          : (_origin, { CancelBtn }) => (
              <>
                <CancelBtn />
                <Button type="primary" htmlType="submit" form={formId} loading={submitting}>
                  {t('保存')}
                </Button>
              </>
            )
      }
    >
      <Form
        id={formId}
        form={form}
        layout="vertical"
        requiredMark={false}
        style={{ marginTop: 16 }}
        onValuesChange={() => {
          setDirty(true);
          setAttempt((n) => n + 1);
        }}
        onFinish={handleOk}
        onFinishFailed={({ errorFields, values }) => {
          setDirty(true);
          setErrors({
            fields: errorFields.map((e) => String(e.name[0])),
            values,
          });
        }}
        onFieldsChange={(changed) => {
          if (!changed.length) return;
          setAttempt((n) => n + 1);
          if (!errors) return;
          const missing = new Set(errors.fields.filter((name) => form.getFieldValue(name) === undefined));
          if (missing.size) setErrors((current) => (current ? { ...current, fields: current.fields.filter((name) => !missing.has(name)) } : current));
        }}
      >
        {layout.mode === 'tabs' && groups ? (
          <Tabs
            items={groups.map((g) => ({
              key: g.category,
              label: g.category,
              // forceRender：非激活分组表单项也注册进 Form，跨 Tab 必填校验生效
              forceRender: true,
              children: renderFields(g.fields),
            }))}
          />
        ) : layout.mode === 'sections' && groups ? (
          groups.map((g) => (
            <div key={g.category} className="cube-form-section">
              <div className="cube-form-section-title" style={{ fontWeight: 600, margin: '8px 0' }}>
                {g.category}
              </div>
              {renderFields(g.fields)}
            </div>
          ))
        ) : (
          renderFields(visibleMetas)
        )}
      </Form>
    </Modal>
  );
}
