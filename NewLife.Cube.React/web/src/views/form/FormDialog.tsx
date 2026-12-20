/**
 * 列表表单弹窗（命令式 add/edit Modal）
 *
 * 依据 FieldMapping 渲染 FieldControl，提交时 serializeSubmitModel 序列化。
 * 编辑模式自动回填行数据（mapDataToFormValues 按字段名大小写不敏感匹配，布尔串转布尔、多选转数组）。
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Form, Row, Skeleton, Space, Tabs } from 'antd';
import FormFieldItem from './FormFieldItem';
import FormSurface from './FormSurface';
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
import { api } from '@/api';
import { getFormSurface, type FormSurface as FormSurfaceMode } from '@/stores/formSurface';
import {
  formDraftScope,
  pickDraftValues,
  readDraft,
  removeDraft,
  removeSavedDraft,
  writeDraft,
} from './formDraft';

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
  /** 新增模式的业务默认值（优先级高于 preset 默认值，低于 URL 预填） */
  defaultValues?: Record<string, unknown>;
  /** 自定义弹窗页脚；保留默认按钮时复用同一套校验、保存与防重复提交 */
  renderFooter?: (info: {
    submitForm: string;
    okText: string;
    cancelText: string;
    loading?: boolean;
    onCancel: () => void;
  }) => React.ReactNode;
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
  defaultValues,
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
  const initialSnapshotRef = useRef('');
  const [attempt, setAttempt] = useState(0);
  const formId = useId();
  const [surfaceMode, setSurfaceMode] = useState<FormSurfaceMode>('drawer');
  const [detailRow, setDetailRow] = useState<Record<string, unknown> | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailLoadKey, setDetailLoadKey] = useState(0);
  const [draftRestored, setDraftRestored] = useState(false);
  const [activeGroup, setActiveGroup] = useState<string | undefined>(undefined);
  const detailSeq = useRef(0);
  // AI 填表：弹窗打开时监听 AiAssistant 派发的 cube:ai-fill-form 事件
  useAiFillForm(form, open);

  // 表单字段元数据（过滤主键与只读字段；映射显示字段只读但关联键可编辑时保留，编辑时主键由 setFieldsValue(row) 保留）
  const metas = useMemo(() => fields.map((f) => toFieldMeta(f.field)).filter((f) => isEditableFormField(f)), [fields]);
  // 主键字段名（元数据大小写可能变化，统一按 FieldMeta 读取）
  const pkName = useMemo(() => fields.map((f) => toFieldMeta(f.field)).find((f) => f.primaryKey)?.name, [fields]);
  const rowId = mode === 'edit' && row ? getValueByKey(row, pkName ?? 'id') : undefined;
  const draftScope = useMemo(
    () =>
      formDraftScope({
        namespace: typeof window !== 'undefined' ? window.location.origin : 'cube',
        collection: apiPrefix || title || 'form',
        key: mode === 'edit' ? (rowId as number | string | null | undefined) : null,
        mode,
      }),
    [apiPrefix, title, mode, rowId],
  );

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

  /** 从 sessionStorage 恢复仍存在、可见且可编辑的碎片，保留枚举码值/多选数组/0/false 原类型 */
  const restoreDraft = (): boolean => {
    const saved = readDraft(sessionStorage, draftScope);
    if (!saved) return false;
    const restored: Record<string, unknown> = {};
    for (const meta of metas) {
      const patch = findPresetPatch(formPreset?.patch, meta.name);
      if (patch?.visibleWhen?.(saved.values) === false) continue;
      const key = mapValueKey(meta);
      if (Object.prototype.hasOwnProperty.call(saved.values, key)) restored[key] = saved.values[key];
    }
    if (!Object.keys(restored).length) return false;
    form.setFieldsValue(restored);
    setDraftRestored(true);
    return true;
  };

  // 打开时初始化表单值：编辑先回源详情（避免把行内 LOV 标签/缺列当作真实值）；失败不退回旧行提交
  useEffect(() => {
    if (!open) return;
    setSurfaceMode(getFormSurface());
    form.resetFields();
    initialSnapshotRef.current = '';
    setDirty(false);
    setErrors(null);
    setAttempt(0);
    pendingSubmit.current = null;
    setDetailError(null);
    setDetailLoading(false);
    setDetailRow(null);
    setDraftRestored(false);
    setActiveGroup(undefined);
    const seq = ++detailSeq.current;
    let cancelled = false;
    const timers: number[] = [];
    /** 等表单字段挂载完成后再记录初始快照，避免 setFieldsValue 引发的程序化变更被误判为脏 */
    const settleDirty = (restored: boolean) => {
      setDirty(restored);
      timers.push(
        window.setTimeout(() => {
          if (cancelled || seq !== detailSeq.current) return;
          initialSnapshotRef.current = JSON.stringify(form.getFieldsValue(true));
          setDirty(restored);
        }, 100),
      );
    };

    const fillAdd = (): boolean => {
      const defaults: Record<string, unknown> = {};
      applyPresetDefaults(defaults, metas, formPreset?.patch);
      const values = {
        ...defaults,
        ...(defaultValues ?? {}),
        ...mapUrlParamsToFormDefaults(initialQuery, metas, formPreset?.patch),
      };
      if (Object.keys(values).length) form.setFieldsValue(values);
      initialSnapshotRef.current = JSON.stringify(form.getFieldsValue(true));
      return restoreDraft();
    };

    if (mode === 'edit' && row) {
      const id = getValueByKey(row, pkName ?? 'id');
      if (apiPrefix && id !== undefined && id !== null && id !== '') {
        setDetailLoading(true);
        void api.page
          .getDetail<Record<string, unknown>>(apiPrefix, id as number | string)
          .then((res) => {
            if (cancelled || seq !== detailSeq.current) return;
            const detail = res?.data;
            if (!detail || typeof detail !== 'object') throw new Error(t('加载详情失败'));
            setDetailRow(detail);
            setDetailLoading(false);
            form.setFieldsValue(mapDataToFormValues(detail, metas));
            initialSnapshotRef.current = JSON.stringify(form.getFieldsValue(true));
            settleDirty(restoreDraft());
          })
          .catch((err: unknown) => {
            if (cancelled || seq !== detailSeq.current) return;
            setDetailLoading(false);
            setDetailError((err as Error)?.message || t('加载详情失败'));
          });
      } else {
        // 兼容未接入详情接口的独立调用/单元测试
        setDetailLoading(false);
        form.setFieldsValue(mapDataToFormValues(row, fields.map((f) => toFieldMeta(f.field))));
        initialSnapshotRef.current = JSON.stringify(form.getFieldsValue(true));
        settleDirty(restoreDraft());
      }
    } else if (mode === 'add') {
      settleDirty(fillAdd());
    }
    return () => {
      cancelled = true;
      detailSeq.current++;
      for (const timer of timers) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    open,
    mode,
    row,
    form,
    fields,
    metas,
    formPreset,
    detailLoadKey,
    apiPrefix,
    pkName,
    initialQuery,
    defaultValues,
    draftScope,
  ]);

  const focusFirstErrorGroup = (errorFields: { name: (string | number)[] }[]) => {
    if (layout.mode !== 'tabs' || !groups?.length || !errorFields.length) return;
    const first = String(errorFields[0]?.name?.[0] ?? '');
    const hit = groups.find((group) =>
      group.fields.some((meta) => mapValueKey(meta) === first),
    );
    if (hit) setActiveGroup(hit.category);
  };

  const validateCurrent = async () => {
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
      return { values: current, errorFields: errors };
    }
  };

  const handleOk = async () => {
    if (pendingSubmit.current) return;
    if (detailLoading || detailError) return false;
    const task = (async () => {
      const raw = form.getFieldsValue(true) as Record<string, unknown>;
      // 提交前把当前可编辑值落草稿：失败/断网/关闭后重开可恢复，校验失败也不丢输入
      const draftValues = pickDraftValues(
        raw,
        visibleMetas.map((meta) => ({ name: mapValueKey(meta) })),
      );
      const attemptDraft = writeDraft(sessionStorage, draftScope, draftValues);
      try {
        const current = await validateCurrent();
        if (current.errorFields.length) {
          setErrors({
            fields: current.errorFields.map((e) => String(e.name[0])),
            values: current.values,
          });
          focusFirstErrorGroup(current.errorFields);
          return false;
        }
        const values = serializeSubmitModel(current.values, metas);
        let model = applyPresetDefaults(values, metas, formPreset?.patch);
        // 编辑模式：只提交变更字段，避免整表覆盖与后端对大小写别名字段的反射歧义
        const baseRow = mode === 'edit' ? (detailRow ?? row) : null;
        if (mode === 'edit' && baseRow) {
          // 初始模型与提交模型同口径：回填映射 → 序列化 → preset 默认值
          const initialValues = mapDataToFormValues(baseRow, metas);
          const initialModel = applyPresetDefaults(
            serializeSubmitModel(initialValues, metas),
            metas,
            formPreset?.patch,
          );
          model = pickChangedModel(model, initialModel, metas);
        }
        // 编辑模式：主键字段未渲染为 Form.Item（metas 已过滤主键），validateFields 不一定返回主键；
        // 从行数据按主键字段名显式合并到 body，api-core 据此拼出 PUT {type}/{id}
        if (mode === 'edit' && baseRow) {
          if (pkName && getValueByKey(model, pkName) === undefined) {
            const id = getValueByKey(baseRow, pkName);
            if (id !== undefined) setValueByKey(model, pkName, id);
          }
        }
        await onSubmit?.(model);
        if (attemptDraft) removeSavedDraft(sessionStorage, draftScope, attemptDraft.revision);
        setErrors(null);
        setAttempt(0);
        setDraftRestored(false);
        initialSnapshotRef.current = JSON.stringify(form.getFieldsValue(true));
        setDirty(false);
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
    if (submitting || pendingSubmit.current) return;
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
      onOk: () => {
        removeDraft(sessionStorage, draftScope);
        onCancel?.();
      },
    });
  };

  // 上传关联的主记录主键（编辑模式从行数据按主键字段名取值，避免假设主键是行对象首字段）
  const recordId =
    mode === 'edit' && (detailRow ?? row)
      ? (getValueByKey(detailRow ?? row, pkName ?? 'id') as number | string | undefined)
      : undefined;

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

  const discardDraft = () => {
    removeDraft(sessionStorage, draftScope);
    setDraftRestored(false);
    setDetailLoadKey((key) => key + 1);
  };

  const fieldCount = visibleMetas.length;
  const surfaceWidth =
    surfaceMode === 'drawer'
      ? fieldCount > 15
        ? 920
        : 680
      : fieldCount > 15
        ? 960
        : fieldCount > 10
          ? 860
          : 700;
  const formBusy = Boolean(submitting || detailLoading || detailError);
  const footerNode = renderFooter ? (
    renderFooter({
      submitForm: formId,
      okText: t('保存'),
      cancelText: t('取消'),
      loading: formBusy,
      onCancel: handleCancel,
    })
  ) : (
    <Space>
      <Button onClick={handleCancel}>{t('取消')}</Button>
      <Button
        type="primary"
        htmlType="submit"
        form={formId}
        loading={submitting}
        disabled={detailLoading || !!detailError}
      >
        {t('保存')}
      </Button>
    </Space>
  );

  return (
    <FormSurface
      open={open}
      mode={surfaceMode}
      title={title}
      onCancel={handleCancel}
      width={surfaceWidth}
      destroyOnHidden
      footer={footerNode}
    >
      {detailLoading ? (
        <Skeleton active paragraph={{ rows: 8 }} />
      ) : detailError ? (
        <Alert
          type="error"
          showIcon
          message={t('加载详情失败')}
          description={detailError}
          action={
            <Button size="small" onClick={() => setDetailLoadKey((key) => key + 1)}>
              {t('重试')}
            </Button>
          }
        />
      ) : (
        <>
          {draftRestored && (
            <Alert
              type="info"
              showIcon
              message={t('已恢复上次未保存的草稿')}
              action={
                <Button size="small" onClick={discardDraft}>
                  {t('放弃草稿')}
                </Button>
              }
              style={{ marginBottom: 12 }}
            />
          )}
          <Form
            id={formId}
            form={form}
            layout="vertical"
            requiredMark={false}
            style={{ marginTop: 4 }}
            onValuesChange={() => {
              setDirty(JSON.stringify(form.getFieldsValue(true)) !== initialSnapshotRef.current);
              setAttempt((n) => n + 1);
            }}
            onFinish={handleOk}
            onFinishFailed={({ errorFields, values }) => {
              setDirty(true);
              setErrors({
                fields: errorFields.map((e) => String(e.name[0])),
                values,
              });
              focusFirstErrorGroup(errorFields);
            }}
            onFieldsChange={(changed) => {
              if (!changed.length) return;
              setAttempt((n) => n + 1);
              if (!errors) return;
              const missing = new Set(errors.fields.filter((name) => form.getFieldValue(name) === undefined));
              if (missing.size)
                setErrors((current) =>
                  current
                    ? { ...current, fields: current.fields.filter((name) => !missing.has(name)) }
                    : current,
                );
            }}
          >
            {layout.mode === 'tabs' && groups ? (
              <Tabs
                activeKey={activeGroup ?? groups[0]?.category}
                onChange={setActiveGroup}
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
        </>
      )}
    </FormSurface>
  );
}
