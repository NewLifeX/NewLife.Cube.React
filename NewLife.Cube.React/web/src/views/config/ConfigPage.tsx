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
 *
 * 字段布局（对齐 MVC _Form_Item）：每行一个配置项——左侧标签 + 中间控件 + 右侧 Description，
 * 保证配置说明始终可见。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { App, Button, Card, Form, Spin, Tabs } from 'antd';
import type { DataField } from '@newlifex/cube';
import FieldControl from '@/components/field/FieldControl';
import { t } from '@/i18n';
import { groupByCategory, isEditableFormField, isFullWidthControl, isUserField, mapValueKey, resolveControl, serializeSubmitModel } from '@/utils/fieldControl';
import { toFieldMeta, type FieldMeta } from '@/types/field';
import { getValueByKey, setValueByKey } from '@/utils/url';
import { api } from '@/api';
import { useAiFillForm } from '@/hooks/useAiFillForm';

export interface ConfigPageProps {
  /** 实体路径前缀，如 '/Admin/Cube' */
  type: string;
}

/** 布尔串转布尔（后端可能返回 'true'/'false' 字符串） */
function normalizeValue(v: unknown): unknown {
  if (v === 'true') return true;
  if (v === 'false') return false;
  return v;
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
  const [fields, setFields] = useState<FieldMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // 配置页初始值（按提交键）：用于识别用户是否真的把用户关联从有值清空
  const initialValuesRef = useRef<Record<string, unknown>>({});

  // 加载字段元数据 + 当前配置值
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    initialValuesRef.current = {};
    Promise.all([
      // ObjectController.Meta 只返回 setting 与 editForm（配置页只有编辑表单）
      api.page.getPage(type).catch(() => null),
      // GET {type} 返回配置对象（非列表）
      api.client.get(type).catch(() => null),
    ])
      .then(([metaRes, objRes]) => {
        if (cancelled) return;
        const fieldList = (metaRes?.data?.editForm ?? []) as DataField[];
        if (!fieldList.length) {
          setError(t('无法获取配置字段，请确认 {{type}} 为配置控制器（ConfigController）', { type }));
          return;
        }
        // 过滤只读字段（映射显示字段只读但关联键可编辑时保留）
        const metas = fieldList.map((f) => toFieldMeta(f)).filter((f) => isEditableFormField(f));
        setFields(metas);

        // 回填当前值（布尔串转布尔；配置对象键与字段名大小写可能不一致，按字段名大小写不敏感取值）
        const values = (objRes?.data?.data ?? objRes?.data ?? {}) as Record<string, unknown>;
        const normalized: Record<string, unknown> = {};
        for (const f of metas) {
          // 映射字段按关联键回填（UserName→UserId），与 Form.Item name 保持一致
          const key = mapValueKey(f);
          const v = getValueByKey(values, key);
          if (v !== undefined) normalized[key] = normalizeValue(v);
        }
        initialValuesRef.current = normalized;
        form.setFieldsValue(normalized);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type]);

  const groups = useMemo(() => groupByCategory(fields), [fields]);

  const handleSave = useCallback(async () => {
    try {
      const values = await form.validateFields();
      // 整对象绑定下省略键只会落到模型/构造器默认值，不能保证清空；
      // 配置用户字段真正从有值清空时明确阻止，避免误报保存成功。
      const userFields = fields.filter((field) => isUserField(field));
      const clearedUser = userFields.find((field) => {
        const key = mapValueKey(field);
        return hasUserValue(initialValuesRef.current[key]) && !hasUserValue(getValueByKey(values, key));
      });
      if (clearedUser) throw new Error(t('暂不支持清空用户关联，请恢复原值'));

      // 初始键缺失时无法确认模型默认值；整对象绑定下省略可能把 null 改成非空默认值
      const unknownInitial = userFields.find((field) => {
        const key = mapValueKey(field);
        return !Object.prototype.hasOwnProperty.call(initialValuesRef.current, key) &&
          !hasUserValue(getValueByKey(values, key));
      });
      if (unknownInitial) throw new Error(t('无法确认配置用户关联初始值，暂不支持保存'));

      // ObjectController 为整对象绑定：空用户关联按实际加载值原样提交（null 不能省略），
      // 避免构造器默认值覆盖原 null；从有值清空已在上面显式阻断。
      const model = serializeSubmitModel(values, fields, { userClear: 'object' });
      for (const field of userFields) {
        const key = mapValueKey(field);
        if (!Object.prototype.hasOwnProperty.call(initialValuesRef.current, key)) continue;
        const initial = initialValuesRef.current[key];
        const current = getValueByKey(values, key);
        if (!hasUserValue(initial) && !hasUserValue(current)) setValueByKey(model, key, initial);
      }
      setSaving(true);
      await api.client.put(type, model);
      message.success(t('保存成功'));
      // React 皮肤设置：保存后刷新页面，让全局配置（表单风格/导航排开等）立即生效
      if (type.toLowerCase().endsWith('/react')) {
        setTimeout(() => window.location.reload(), 600);
      }
    } catch (err) {
      if ((err as Error)?.message && !(err as Error)?.message.includes('validateFields')) {
        message.error((err as Error).message);
      }
    } finally {
      setSaving(false);
    }
  }, [form, fields, type, message]);

  if (error) {
    return (
      <Card size="small">
        <div style={{ color: 'var(--cube-danger)', padding: 24, textAlign: 'center' }}>{error}</div>
      </Card>
    );
  }

  return (
    // 页面名由顶栏面包屑/多标签承担，Card 不再重复标题
    <Card
      size="small"
      extra={
        <Button type="primary" loading={saving} onClick={() => void handleSave()}>
          {t('保存设置')}
        </Button>
      }
    >
      <Spin spinning={loading}>
        <Form form={form} layout="horizontal" requiredMark={false}>
          <Tabs
            items={groups.map((g) => ({
              key: g.category,
              label: g.category,
              children: (
                <div className="cube-config-fields">
                  {g.fields.map((meta) => {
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
                          rules={meta.required ? [{ required: true, message: t('请输入{{name}}', { name: meta.displayName || meta.name }) }] : []}
                          // 非整行控件固定基础宽度（标签 200 + 控件 340，对齐 MVC _Form_Item 栅格比例），
                          // 保证「标签 | 控件 | 描述」同行；整行控件占满中间，由描述列吸收剩余空间
                          style={{ flex: full ? '1 1 auto' : '0 0 548px', minWidth: 0, marginBottom: 0 }}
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
          <div style={{ marginTop: 8 }}>
            <Button type="primary" loading={saving} onClick={() => void handleSave()}>
              {t('保存设置')}
            </Button>
          </div>
        </Form>
      </Spin>
    </Card>
  );
}
