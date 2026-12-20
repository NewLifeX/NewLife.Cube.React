/**
 * 通用表单页（对齐 Vue 皮肤 core/views/form.vue）
 *
 * 通过 URL 判定模式：
 * - `?id=123` → 编辑模式（加载详情）
 * - 无 id → 新增模式
 * 提交 POST/PUT 后返回上一页。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Card, Form, Row, Space, Spin, Tabs } from 'antd';
import type { FieldError } from '@newlifex/cube';
import { ArrowLeftOutlined, SaveOutlined } from '@ant-design/icons';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  restoreVisibleFields,
  serializeVisibleFields,
  useFormPageDraft,
  useReturnToList,
} from './useFormPageDraft';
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
} from '@/utils/fieldControl';
import { t } from '@/i18n';
import { getValueByKey, routeToApiPrefix, setValueByKey } from '@/utils/url';
import { toFieldMeta, type FieldMeta } from '@/types/field';
import { usePageStore } from '@/hooks/usePageStore';
import { useAiFillForm } from '@/hooks/useAiFillForm';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { subscribeFieldErrors } from '@/utils/fieldErrors';
import { applyFieldErrors } from '@/utils/formErrors';

export interface FormPageProps {
  title?: string;
}

export default function FormPage({ title }: FormPageProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  // AI 填表：监听 AiAssistant 派发的 cube:ai-fill-form 事件
  useAiFillForm(form);
  const location = useLocation();
  const [params] = useSearchParams();
  const resource = location.pathname.replace(/\/+(edit|add|new|detail)$/i, '');
  const type = routeToApiPrefix(resource);
  const isEdit = params.get('id') != null;
  const store = usePageStore(type);
  const back = useReturnToList(type);
  const draft = useFormPageDraft(type, isEdit ? params.get('id') : undefined);
  const draftRead = useRef(0);
  useEffect(() => { if (draft.draft) draftRead.current += 1; }, [draft.draft]);
  const [fieldErrors, setFieldErrors] = useState<FieldError[] | null>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const [activeGroup, setActiveGroup] = useState<string | undefined>(undefined);
  const addFields = store((s) => s.addFields);
  const editFields = store((s) => s.editFields);
  const formLoading = store((s) => s.formLoading);
  const pagePreset = store((s) => s.preset);

  const [detailLoading, setDetailLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const saving = useRef(false);
  // 是否有未保存修改（D-04：离开确认 + 浏览器关闭确认）
  const [dirty, setDirty] = useState(false);
  useUnsavedChanges(dirty);
  // 编辑回填的原始详情，提交时用于计算变更字段（后端 PUT 为部分更新）
  const detailRef = useRef<Record<string, unknown> | null>(null);

  const fields = isEdit && editFields.length ? editFields : addFields;
  // 过滤主键与只读字段（映射显示字段只读但关联键可编辑时保留；编辑时主键已随详情 setFieldsValue 保留）
  const metas = useMemo(
    () => fields.map((f) => toFieldMeta(f.field)).filter((f) => isEditableFormField(f)),
    [fields],
  );

  // 表单布局：preset 覆盖优先，否则按 auto 规则（≤1 分类平铺；2~3 分类且 ≤24 字段分区；否则 Tabs）
  const layout = useMemo(() => resolveFormLayout(metas, pagePreset?.form), [metas, pagePreset]);
  // 条件显隐/必填（preset.visibleWhen / requiredWhen）
  const values = Form.useWatch([], form) as Record<string, unknown> | undefined;
  const visibleMetas = useMemo(
    () => metas.filter((m) => findPresetPatch(pagePreset?.form?.patch, m.name)?.visibleWhen?.(values ?? {}) !== false),
    [metas, pagePreset, values],
  );
  const groups = useMemo(
    () => (layout.mode === 'flat' ? null : groupByCategory(visibleMetas)),
    [layout.mode, visibleMetas],
  );

  const restoreDraft = (allMetas: FieldMeta[]) => {
    const saved = draft.draft;
    if (!saved || pagePreset?.setting?.isReadOnly) return;
    const editable = allMetas.filter((m) => isEditableFormField(m));
    const restored = restoreVisibleFields(editable, saved);
    form.setFieldsValue(restored);
    setDirty(Object.keys(restored).length > 0);
    setDetailLoading(false);
    setDraftRestored(Object.keys(restored).length > 0);
  };

  // 加载字段 + 详情
  useEffect(() => {
    let cancelled = false;
    store
      .getState()
      .loadFields()
      .then(async () => {
        if (cancelled) return;
        setDetailLoading(false);
        if (isEdit) {
          const id = params.get('id')!;
          setDetailLoading(true);
          try {
            const detail = await store.getState().getDetail<Record<string, unknown>>(id);
            if (!cancelled) {
              detailRef.current = detail;
              // 后端 camelCase 数据 → 表单字段名（PascalCase）大小写不敏感回填。
              // 必须读 store 的最新字段：本回调闭包捕获的是 loadFields 之前的空数组
              const state = store.getState();
              const latestFields = isEdit && state.editFields.length ? state.editFields : state.addFields;
              form.setFieldsValue(
                mapDataToFormValues(detail, latestFields.map((f) => toFieldMeta(f.field))),
              );
              if (draft.draft) restoreDraft(latestFields.map((f) => toFieldMeta(f.field)));
            }
          } catch {
            message.error(t('加载详情失败'));
          } finally {
            if (!cancelled) setDetailLoading(false);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDetailLoading(false);
          message.error(t('加载失败'));
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, isEdit, params.get('id')]);

  // 新增模式：字段元数据就绪后应用 preset 默认值，再用 URL 查询参数预填
  // （如从租户列表「成员管理」带 ?tenantId=5 进入关系新增页，直接把租户填好；SPA-63r）
  useEffect(() => {
    if (isEdit || !metas.length) return;
    const defaults: Record<string, unknown> = {};
    applyPresetDefaults(defaults, metas, pagePreset?.form?.patch);
    const query = Object.fromEntries(params.entries());
    const prefilled = mapUrlParamsToFormDefaults(query, metas, pagePreset?.form?.patch);
    const values = { ...defaults, ...prefilled };
    if (Object.keys(values).length) form.setFieldsValue(values);
    if (draft.draft) restoreDraft(metas);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, metas, pagePreset, form]);

  // 字段元数据就绪后的字段级错误订阅：后端 fieldErrors 就地显示到字段下方
  useEffect(() => {
    return subscribeFieldErrors((errors) => {
      applyFieldErrors(form, metas, errors);
    });
  }, [form, metas]);

  const closeForm = () => back();
  const onDraft = () => {
    const values = form.getFieldsValue(true) as Record<string, unknown>;
    // 草稿保存原始表单值（枚举码值/多选数组/0/false），不得先序列化为标签或逗号串
    const raw = serializeVisibleFields(visibleMetas, values, pagePreset?.form);
    if (draft.save(raw)) message.success(t('保存成功'));
    else message.warning(t('保存失败'));
  };

  const handleSubmit = async () => {
    if (saving.current) return;
    const revision = draftRead.current;
    try {
      setFieldErrors(null);
      const active = metas.filter((m) => findPresetPatch(pagePreset?.form?.patch, m.name)?.visibleWhen?.(values ?? {}) !== false);
      const names = active.map((m) => m.mapField || m.name);
      await form.validateFields(names);
      const current = form.getFieldsValue(true) as Record<string, unknown>;
      // 保留未渲染的只读、映射和隐藏字段，提交转换仍由统一序列化器完成。
      const serialized = serializeSubmitModel(current, metas);
      let model = applyPresetDefaults(
        Object.fromEntries(active.flatMap((field) => {
          const key = field.mapField || field.name;
          return Object.prototype.hasOwnProperty.call(serialized, key) ? [[key, serialized[key]]] : [];
        })),
        metas,
        pagePreset?.form?.patch,
      );
      // 编辑模式：只提交变更字段，避免整表覆盖与后端对大小写别名字段的反射歧义
      if (isEdit && detailRef.current) {
        const initialModel = applyPresetDefaults(
          serializeSubmitModel(mapDataToFormValues(detailRef.current, metas), metas),
          metas,
          pagePreset?.form?.patch,
        );
        model = pickChangedModel(model, initialModel, metas);
      }
      // 编辑模式：主键字段未渲染为 Form.Item（metas 已过滤主键），validateFields 不一定返回主键；
      // 从路由 ?id= 显式合并到 body，api-core 据此拼出 PUT {type}/{id}（后端以路径主键为准）
      if (isEdit) {
        const pk = fields.map((f) => toFieldMeta(f.field)).find((f) => f.primaryKey)?.name;
        if (pk && getValueByKey(model, pk) === undefined) setValueByKey(model, pk, params.get('id') ?? '');
      }
      if (saving.current) return;
      saving.current = true;
      setSubmitting(true);
      if (isEdit) {
        await store.getState().update(model);
      } else {
        await store.getState().add(model);
      }
      if (draftRead.current === revision) draft.clear();
      setDraftRestored(false);
      message.success(isEdit ? t('更新成功') : t('新增成功'));
      setDirty(false);
      // 等一帧再导航，让未保存守卫读到 dirty=false，避免保存成功后仍弹「放弃修改」
      window.setTimeout(back, 0);
    } catch (err) {
      const details = (err as { errorFields?: { name: (string | number)[]; errors: string[] }[] })?.errorFields;
      if (details?.length) {
        setFieldErrors(details.map((item) => ({ field: String(item.name[0]), message: item.errors[0] })));
        const first = String(details[0]?.name?.[0] ?? '');
        const hit = groups?.find((group) => group.fields.some((meta) => (meta.mapField || meta.name) === first));
        if (hit) setActiveGroup(hit.category);
      } else if ((err as Error)?.message && !details) {
        message.error((err as Error).message);
      }
    } finally {
      saving.current = false;
      setSubmitting(false);
    }
  };
  const isReadOnly = pagePreset?.setting?.isReadOnly === true;
  const saveDisabled = isReadOnly || detailLoading;

  return (
    <Card
      className="cube-entity-card"
      title={
        <Space>
          <Button type="text" icon={<ArrowLeftOutlined />} onClick={closeForm} aria-label={t('返回')} />
          <span>{title || (isEdit ? t('编辑') : t('新增'))}</span>
        </Space>
      }
      size="small"
    >
      <Spin spinning={detailLoading || formLoading || (isEdit && !detailRef.current)}>
        <Form form={form} layout="vertical" requiredMark={false} style={{ maxWidth: 1040 }} onValuesChange={() => setDirty(true)}>
          {layout.mode === 'tabs' && groups ? (
            <Tabs
              activeKey={activeGroup ?? groups[0]?.category}
              onChange={setActiveGroup}
              items={groups.map((g) => ({
                key: g.category,
                label: g.category,
                // forceRender：非激活分组表单项也注册进 Form，跨 Tab 必填校验生效
                forceRender: true,
                children: (
                  <Row gutter={16}>
                    {g.fields.map((meta: FieldMeta) => (
                      <FormFieldItem
                        key={meta.name}
                        field={meta}
                        apiPrefix={type}
                        columns={layout.columns}
                        required={findPresetPatch(pagePreset?.form?.patch, meta.name)?.requiredWhen?.(values ?? {})}
                      />
                    ))}
                  </Row>
                ),
              }))}
            />
          ) : layout.mode === 'sections' && groups ? (
            groups.map((g) => (
              <div key={g.category} className="cube-form-section">
                <div className="cube-form-section-title" style={{ fontWeight: 600, margin: '8px 0' }}>
                  {g.category}
                </div>
                <Row gutter={16}>
                  {g.fields.map((meta: FieldMeta) => (
                    <FormFieldItem
                      key={meta.name}
                      field={meta}
                      apiPrefix={type}
                      columns={layout.columns}
                      required={findPresetPatch(pagePreset?.form?.patch, meta.name)?.requiredWhen?.(values ?? {})}
                    />
                  ))}
                </Row>
              </div>
            ))
          ) : (
            <Row gutter={16}>
              {visibleMetas.map((meta) => (
                <FormFieldItem
                  key={meta.name}
                  field={meta}
                  apiPrefix={type}
                  columns={layout.columns}
                  required={findPresetPatch(pagePreset?.form?.patch, meta.name)?.requiredWhen?.(values ?? {})}
                />
              ))}
            </Row>
          )}
          {fieldErrors && fieldErrors.length > 0 && (
            <Alert type="error" showIcon role="alert" style={{ marginBottom: 12 }} title={t('保存失败')}
              description={<ul>{fieldErrors.map((e) => <li key={e.field}>{`${e.field}: ${e.message}`}</li>)}</ul>} />
          )}
          <div className="cube-form-actions">
            <Button type="primary" loading={submitting} disabled={saveDisabled} onClick={() => void handleSubmit()}>
              {t('保存')}
            </Button>
            <Button icon={<SaveOutlined />} disabled={saveDisabled} onClick={() => { if (saving.current) return; onDraft(); }}>
              {t('保存草稿')}
            </Button>
            <Button onClick={closeForm}>{t('返回')}</Button>
          </div>
        </Form>
      </Spin>
      {draftRestored && (
        <Button size="small" style={{ marginTop: 12 }} disabled={saveDisabled} onClick={() => {
          draft.clear();
          form.resetFields();
          if (isEdit && detailRef.current) {
            form.setFieldsValue(mapDataToFormValues(detailRef.current, metas));
          } else {
            const defaults: Record<string, unknown> = {};
            applyPresetDefaults(defaults, metas, pagePreset?.form?.patch);
            const prefilled = mapUrlParamsToFormDefaults(
              Object.fromEntries(params.entries()),
              metas,
              pagePreset?.form?.patch,
            );
            form.setFieldsValue({ ...defaults, ...prefilled });
          }
          setDirty(false);
          setDraftRestored(false);
          message.success(t('已恢复为初始值'));
        }}>{t('重置')}</Button>
      )}
    </Card>
  );
}
