/**
 * 通用配置页（魔方设置等 ConfigController<T> 页面）
 *
 * 魔方后台的配置控制器（如 /Admin/Cube 魔方设置、/Admin/Sys 系统设置、/Admin/XCode XCode设置）
 * 与实体控制器不同，后端只暴露：
 * - GET  `{type}`             → 返回配置对象（单对象，非列表）
 * - PUT  `{type}`             → 保存配置对象
 * - GET  `{type}/meta`        → 返回页面元数据，字段在 `editForm`（按 [Category] 分组）
 *
 * 本组件通用渲染任意配置控制器页面：按分类 Tabs 分组渲染字段表单，保存时 PUT 提交。
 * 字段元数据与配置对象分别加载：任一失败都显示错误并禁止保存，不能用空表单覆盖已有配置。
 * 保存成功后更新“已保存基线”；「恢复」同时回滚字段与表单打开方式草稿。
 *
 * 字段布局（对齐 MVC _Form_Item）：每行一个配置项——左侧标签 + 中间控件 + 右侧 Description，
 * 保证配置说明始终可见。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, App, Button, Card, Form, Spin, Tabs } from 'antd';
import type { DataField } from '@newlifex/cube';
import FieldControl from '@/components/field/FieldControl';
import { t } from '@/i18n';
import {
  groupByCategory,
  isEditableFormField,
  isFullWidthControl,
  isUserField,
  mapValueKey,
  resolveControl,
  serializeSubmitModel,
} from '@/utils/fieldControl';
import { toFieldMeta, type FieldMeta } from '@/types/field';
import { getValueByKey, setValueByKey } from '@/utils/url';
import { api } from '@/api';
import { useAiFillForm } from '@/hooks/useAiFillForm';
import { getFormSurface, setAndPersist, useFormSurface, type FormSurface } from '@/stores/formSurface';
import FormSurfacePreferenceCard from './FormSurfacePreferenceCard';
import {
  buildConfigInitialValues,
  cloneConfigSnapshot,
  extractConfigObject,
  isConfigModelDirty,
  isCubeSettingsType,
} from './configForm';
import './config.css';

export interface ConfigPageProps {
  /** 实体路径前缀，如 '/Admin/Cube' */
  type: string;
}

interface ConfigLoadErrors {
  /** 字段元数据加载失败原因 */
  meta?: string;
  /** 当前配置对象读取失败原因（此状态不可提交空表单） */
  object?: string;
}

/** 用户关联是否有值（0/null/空串视为无值） */
function hasUserValue(v: unknown): boolean {
  if (v === null || v === undefined || v === '') return false;
  const id = Number(v);
  return Number.isFinite(id) ? id > 0 : true;
}

export default function ConfigPage({ type }: ConfigPageProps) {
  const { message } = App.useApp();
  const [form] = Form.useForm();
  // AI 填表：监听 AiAssistant 派发的 cube:ai-fill-form 事件（配置页也是表单页）
  useAiFillForm(form);
  const activeSurface = useFormSurface();
  const showSurface = isCubeSettingsType(type);

  const [fields, setFields] = useState<FieldMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [baseline, setBaseline] = useState<Record<string, unknown> | null>(null);
  // 已保存基线（按提交键）：既用于用户关联保护，也用于恢复与保存成功后的新基线
  const baselineRef = useRef<Record<string, unknown> | null>(null);
  const [loadErrors, setLoadErrors] = useState<ConfigLoadErrors>({});
  const [saveError, setSaveError] = useState('');
  const [reloadVersion, setReloadVersion] = useState(0);
  // 用户输入时同步递增（onValuesChange 在表单更新内同步触发），确保保存/恢复禁用态当帧刷新
  const [changeTick, setChangeTick] = useState(0);
  // 打开方式只改草稿；服务端保存成功后才 setAndPersist 生效
  const [surfaceDraft, setSurfaceDraft] = useState<FormSurface>(getFormSurface());
  const watchedValues = Form.useWatch([], form) as Record<string, unknown> | undefined;
  // useWatch 只作为变更信号触发重渲染；比较时直接读表单当前存储，避免订阅值首帧滞后把初始值误判为脏
  const currentFormValues = useMemo(
    () => form.getFieldsValue(true) as Record<string, unknown>,
    [form, watchedValues, changeTick],
  );

  const hasLoadError = Boolean(loadErrors.meta || loadErrors.object);
  const modelDirty =
    loaded && baseline !== null && isConfigModelDirty(currentFormValues, baseline);
  const surfaceDirty = showSurface && loaded && surfaceDraft !== activeSurface;
  /** 字段草稿或表单打开方式草稿有变化；未加载完成/加载失败时始终不是可保存的脏状态 */
  const dirty = loaded && !hasLoadError && (modelDirty || surfaceDirty);

  // 分别加载字段元数据与当前配置对象；对象失败绝不降级为空对象提交
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoaded(false);
    setFields([]);
    setSaveError('');
    setSaving(false);
    savingRef.current = false;
    setBaseline(null);
    baselineRef.current = null;
    setLoadErrors({});
    form.resetFields();
    setSurfaceDraft(getFormSurface());

    const metaTask = Promise.resolve().then(() => api.page.getPage(type));
    const objectTask = Promise.resolve().then(() => api.client.get(type));

    Promise.allSettled([metaTask, objectTask])
      .then(([metaResult, objectResult]) => {
        if (cancelled) return;
        const nextErrors: ConfigLoadErrors = {};
        let nextFields: FieldMeta[] = [];
        let nextValues: Record<string, unknown> | null = null;

        if (metaResult.status === 'rejected') {
          nextErrors.meta = t('配置字段读取失败，请重试。');
        } else {
          // ObjectController.Meta 只返回 setting 与 editForm（配置页只有编辑表单）
          const fieldList = (metaResult.value as { data?: { editForm?: unknown } } | null | undefined)?.data
            ?.editForm;
          if (!Array.isArray(fieldList) || !fieldList.length) {
            nextErrors.meta = t('配置字段读取失败，请重试。');
          } else {
            // 过滤只读字段（映射显示字段只读但关联键可编辑时保留）
            const metas = (fieldList as DataField[])
              .map((field) => toFieldMeta(field))
              .filter((field) => isEditableFormField(field));
            if (metas.length) nextFields = metas;
            else nextErrors.meta = t('配置字段读取失败，请重试。');
          }
        }

        if (objectResult.status === 'rejected') {
          nextErrors.object = t('当前配置读取失败，已禁止提交。请重试，避免用空值覆盖已有配置。');
        } else {
          const objectValue = extractConfigObject(objectResult.value);
          if (!objectValue) {
            nextErrors.object = t('当前配置读取失败，已禁止提交。请重试，避免用空值覆盖已有配置。');
          } else {
            nextValues = objectValue;
          }
        }

        if (nextErrors.meta || nextErrors.object) {
          setLoadErrors(nextErrors);
          return;
        }

        // 回填当前值（布尔串转布尔；键名大小写不敏感；仅写入服务端返回的键以保留初值缺失保护）
        const normalized = buildConfigInitialValues(nextFields, nextValues ?? {});
        // 基线必须是独立快照：表单控件更新值时不能共享引用，否则“已保存”会随输入被改写
        const savedSnapshot = cloneConfigSnapshot(normalized);
        setFields(nextFields);
        setBaseline(savedSnapshot);
        baselineRef.current = savedSnapshot;
        form.setFieldsValue(normalized);
        setChangeTick((value) => value + 1);
        setSurfaceDraft(getFormSurface());
        setLoaded(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, reloadVersion, form]);

  const groups = useMemo(() => groupByCategory(fields), [fields]);

  const handleRestore = useCallback(() => {
    if (!loaded || loading || savingRef.current || saving) return;
    const restored = cloneConfigSnapshot(baselineRef.current);
    form.resetFields();
    form.setFieldsValue(restored);
    setChangeTick((value) => value + 1);
    setSurfaceDraft(getFormSurface());
    setSaveError('');
    message.success(t('恢复成功'));
  }, [form, loaded, loading, saving, message]);

  const handleSave = useCallback(async () => {
    if (savingRef.current || loading || !loaded || hasLoadError || !dirty) return;
    savingRef.current = true;
    setSaving(true);
    setSaveError('');
    try {
      const validated = await form.validateFields();
      const currentValues = {
        ...(form.getFieldsValue(true) as Record<string, unknown>),
        ...validated,
      };
      const savedValues = baselineRef.current ?? {};

      // 整对象绑定下省略键只会落到模型/构造器默认值，不能保证清空；
      // 配置用户字段真正从有值清空时明确阻止，避免误报保存成功。
      const userFields = fields.filter((field) => isUserField(field));
      const clearedUser = userFields.find((field) => {
        const key = mapValueKey(field);
        return hasUserValue(savedValues[key]) && !hasUserValue(getValueByKey(currentValues, key));
      });
      if (clearedUser) throw new Error(t('暂不支持清空用户关联，请恢复原值'));

      // 初始键缺失时无法确认模型默认值；整对象绑定下省略可能把 null 改成非空默认值
      const unknownInitial = userFields.find((field) => {
        const key = mapValueKey(field);
        return (
          !Object.prototype.hasOwnProperty.call(savedValues, key) &&
          !hasUserValue(getValueByKey(currentValues, key))
        );
      });
      if (unknownInitial) throw new Error(t('无法确认配置用户关联初始值，暂不支持保存'));

      // ObjectController 为整对象绑定：空用户关联按实际加载值原样提交（null 不能省略），
      // 避免构造器默认值覆盖原 null；从有值清空已在上面显式阻断。
      // ObjectController 的配置字段在元数据里统一带 virtual=true（表示由配置对象承载，并非实体列）；
      // 不能按实体表单口径剔除，否则保存会提交空对象并把其它分类设置恢复为模型默认值。
      const serializeFields = fields.map((field) => (field.virtual ? { ...field, virtual: false } : field));
      const model = serializeSubmitModel(currentValues, serializeFields, { userClear: 'object' });
      for (const field of userFields) {
        const key = mapValueKey(field);
        if (!Object.prototype.hasOwnProperty.call(savedValues, key)) continue;
        const initial = savedValues[key];
        const current = getValueByKey(currentValues, key);
        if (!hasUserValue(initial) && !hasUserValue(current)) setValueByKey(model, key, initial);
      }

      await api.client.put(type, model);

      // 只有 PUT 成功才更新基线；之后无改动不可再保存，恢复回到这份新值。
      const nextBaseline = cloneConfigSnapshot(currentValues);
      baselineRef.current = nextBaseline;
      setBaseline(nextBaseline);
      setChangeTick((value) => value + 1);
      setSaveError('');
      // 打开方式偏好仅本浏览器保存：同样等后端保存成功后才落盘并生效。
      if (isCubeSettingsType(type)) {
        const persisted = setAndPersist(surfaceDraft);
        setSurfaceDraft(persisted);
      }
      message.success(t('保存成功'));
      // React 皮肤设置：保存后刷新页面，让全局配置（表单风格/导航排开等）立即生效
      if (type.toLowerCase().endsWith('/react')) {
        setTimeout(() => window.location.reload(), 600);
      }
    } catch (err) {
      const info = err as { errorFields?: unknown; message?: string } | null;
      // 字段校验失败已由 Form.Item 就地提示，不额外标成服务端保存失败
      if (!info?.errorFields) {
        const errorMessage = info?.message || t('保存失败');
        setSaveError(errorMessage);
        message.error(errorMessage);
      }
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [form, fields, type, message, loading, loaded, hasLoadError, dirty, surfaceDraft]);

  const statusText = hasLoadError
    ? t('加载失败')
    : loading || !loaded
      ? t('加载中')
      : saving
        ? t('保存中…')
        : dirty
          ? t('有未保存的修改')
          : t('已保存');
  const statusClass = hasLoadError
    ? ' is-error'
    : saving
      ? ' is-saving'
      : dirty
        ? ' is-dirty'
        : '';
  const actionsDisabled = !loaded || loading || hasLoadError || saving;

  return (
    <div className="cube-config-page" data-config-type={type}>
      {showSurface && (
        <FormSurfacePreferenceCard
          effective={activeSurface}
          draft={surfaceDraft}
          onChange={setSurfaceDraft}
          disabled={!loaded || loading || hasLoadError || saving}
        />
      )}
      <Card size="small" className="cube-config-card">
        {hasLoadError ? (
          <div className="cube-config-load-error">
            <Alert
              type="error"
              showIcon
              role="alert"
              title={t('加载失败')}
              description={
                <div>
                  {loadErrors.meta && <p style={{ margin: 0 }}>{loadErrors.meta}</p>}
                  {loadErrors.object && <p style={{ margin: 0 }}>{loadErrors.object}</p>}
                </div>
              }
              action={
                <Button size="small" onClick={() => setReloadVersion((value) => value + 1)}>
                  {t('重试')}
                </Button>
              }
            />
          </div>
        ) : loading || !loaded ? (
          <div className="cube-config-loading">
            <Spin />
          </div>
        ) : (
          <>
            {saveError && (
              <Alert
                className="cube-config-save-error"
                type="error"
                showIcon
                role="alert"
                title={t('保存失败')}
                description={
                  <div>
                    {saveError !== t('保存失败') && <p style={{ margin: 0 }}>{saveError}</p>}
                    <p style={{ margin: 0 }}>{t('修改仍保留在草稿中，请重试。')}</p>
                  </div>
                }
              />
            )}
            <Form
              form={form}
              layout="horizontal"
              requiredMark={false}
              onValuesChange={() => setChangeTick((value) => value + 1)}
            >
              <Tabs
                items={groups.map((group) => ({
                  key: group.category,
                  label: group.category,
                  children: (
                    <div className="cube-config-fields">
                      {group.fields.map((meta) => {
                        // 每行一个配置项：标签 + 控件 + 右侧 Description
                        const full = isFullWidthControl(resolveControl(meta));
                        return (
                          <div className="cube-config-row" key={meta.name}>
                            <Form.Item
                              name={mapValueKey(meta)}
                              label={meta.displayName || meta.name}
                              labelCol={{ flex: '0 0 200px' }}
                              // 控件列固定 340px 不收缩（0 0），描述列吸收剩余空间 → 各条配置描述左对齐，
                              // 文本框/数字框等控件均占满该列，视觉等宽（对齐 MVC _Form_Item 栅格）
                              wrapperCol={{ flex: full ? '1 1 auto' : '0 0 340px' }}
                              rules={
                                meta.required
                                  ? [
                                      {
                                        required: true,
                                        message: t('请输入{{name}}', {
                                          name: meta.displayName || meta.name,
                                        }),
                                      },
                                    ]
                                  : []
                              }
                              // 非整行控件固定基础宽度（标签 200 + 控件 340，对齐 MVC _Form_Item 栅格比例），
                              // 保证「标签 | 控件 | 描述」同行；整行控件占满中间，由描述列吸收剩余空间
                              style={{
                                flex: full ? '1 1 auto' : '0 0 548px',
                                minWidth: 0,
                                marginBottom: 0,
                              }}
                            >
                              <FieldControl field={meta} apiPrefix={type} />
                            </Form.Item>
                            {meta.description && (
                              <div className="cube-config-desc" title={meta.description}>
                                {meta.description}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ),
                }))}
              />
            </Form>
          </>
        )}
        <div className="cube-config-actions">
          <span
            className={`cube-config-status${statusClass}`}
            role="status"
            aria-live="polite"
            data-testid="config-status"
          >
            {statusText}
          </span>
          <div className="cube-config-actions-buttons">
            <Button
              aria-label={t('恢复')}
              disabled={actionsDisabled || !dirty}
              onClick={handleRestore}
            >
              {t('恢复')}
            </Button>
            <Button
              type="primary"
              aria-label={t('保存设置')}
              loading={saving}
              disabled={actionsDisabled || !dirty}
              onClick={() => void handleSave()}
            >
              {t('保存设置')}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
