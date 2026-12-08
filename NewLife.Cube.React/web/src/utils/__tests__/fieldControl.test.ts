/**
 * 字段控件映射单元测试（对齐 Vue 皮肤 fieldControl 测试）
 */
import { describe, expect, it } from 'vitest';
import {
  defaultCategory,
  groupByCategory,
  hasCategory,
  isDateOnlyField,
  mapDataToFormValues,
  resolveControl,
  resolveDescription,
  resolveSearchControl,
  resolveListControl,
  widgetToControl,
  serializeSubmitModel,
  pickChangedModel,
  resolveNumberPrecision,
  isFullWidthControl,
  resolveAreaMaxLevel,
  mapUrlParamsToSearchValues,
  resolveFormLayout,
  findPresetPatch,
  applyPresetDefaults,
  type FieldPresetPatchExt,
  resolveUploadAccept,
  isAttachmentItemType,
  mapValueKey,
  isNumericMapKey,
  isEditableFormField,
} from '@/utils/fieldControl';
import { toFieldMeta } from '@/types/field';
import type { FieldMeta } from '@/types/field';
import type { DataField } from '@newlifex/cube';

function f(partial: Partial<DataField>): FieldMeta {
  return toFieldMeta({ name: 'F', typeName: 'String', ...partial });
}

describe('ItemType 数值/压缩包映射（META-7）', () => {
  it('percent / money / decimal 表单控件为数值输入', () => {
    expect(resolveControl(f({ itemType: 'percent', typeName: 'Double' }))).toBe('inputNumber');
    expect(resolveControl(f({ itemType: 'Percentage', typeName: 'Int32' }))).toBe('inputNumber');
    expect(resolveControl(f({ itemType: 'money', typeName: 'Decimal' }))).toBe('inputNumber');
    expect(resolveControl(f({ itemType: 'decimal(18,2)', typeName: 'Decimal' }))).toBe('inputNumber');
  });

  it('file-zip 表单控件为上传', () => {
    expect(resolveControl(f({ itemType: 'file-zip' }))).toBe('upload');
  });

  it('列表控件区分 percent / money / decimal，file-zip 走文件链接', () => {
    expect(resolveListControl(f({ itemType: 'percent', typeName: 'Double' }))).toBe('percent');
    expect(resolveListControl(f({ itemType: 'money', typeName: 'Decimal' }))).toBe('money');
    expect(resolveListControl(f({ itemType: 'decimal(10,3)', typeName: 'Decimal' }))).toBe('decimal');
    expect(resolveListControl(f({ itemType: 'file-zip' }))).toBe('file');
  });

  it('搜索控件：显式数值 ItemType 走范围、纯计数列不提供搜索项、压缩包走存在性', () => {
    // SPA-20r：无数据源、无映射的「普通」数值列（计数/金额/百分比）区间查询没有意义，不渲染该搜索项
    expect(resolveSearchControl(f({ itemType: 'percent', typeName: 'Double', name: 'Rate' }))).toBe('hidden');
    expect(resolveSearchControl(f({ itemType: 'money', typeName: 'Decimal', name: 'Amount' }))).toBe('hidden');
    // 外键/编号类列仍保留区间兜底
    expect(resolveSearchControl(f({ itemType: 'money', typeName: 'Decimal', name: 'OrderId' }))).toBe('numberRange');
    expect(resolveSearchControl(f({ itemType: 'file-zip' }))).toBe('fileExists');
  });
});

describe('ItemType 附件 accept 推导（ITYPE-2）', () => {
  it('单后缀与多后缀按 MVC _Form_File 词表拼接', () => {
    expect(resolveUploadAccept(f({ itemType: 'image' }))).toBe('image/*');
    // 多词按出现顺序拼接（MVC `_Form_File` 口径：image-png → image/* + image/png）
    expect(resolveUploadAccept(f({ itemType: 'image-png' }))).toBe('image/*,image/png');
    expect(resolveUploadAccept(f({ itemType: 'image-jpg' }))).toBe('image/*,image/jpeg');
    expect(resolveUploadAccept(f({ itemType: 'file-zip' }))).toBe(
      'application/zip,application/x-zip,application/x-zip-compressed',
    );
    expect(resolveUploadAccept(f({ itemType: 'file-pdf-xml' }))).toBe('application/pdf,text/xml, application/xml');
  });

  it('未声明或词表外后缀 → undefined（不限制类型）', () => {
    expect(resolveUploadAccept(f({ typeName: 'String' }))).toBeUndefined();
    expect(resolveUploadAccept(f({ itemType: 'file-unknown' }))).toBeUndefined();
  });

  it('isAttachmentItemType 识别前缀（对齐 CubeNC DataField.IsAttachment）', () => {
    expect(isAttachmentItemType('file')).toBe(true);
    expect(isAttachmentItemType('Image')).toBe(true);
    expect(isAttachmentItemType('file-zip')).toBe(true);
    expect(isAttachmentItemType('image-png')).toBe(true);
    expect(isAttachmentItemType('json')).toBe(false);
    expect(isAttachmentItemType(undefined)).toBe(false);
  });
});

describe('搜索控件 ItemType 扩容（ITYPE-8）', () => {
  it('附件前缀与 area/dateRange', () => {
    expect(resolveSearchControl(f({ itemType: 'image-png' }))).toBe('fileExists');
    expect(resolveSearchControl(f({ itemType: 'file-doc' }))).toBe('fileExists');
    expect(resolveSearchControl(f({ itemType: 'avatar' }))).toBe('text');
    expect(resolveSearchControl(f({ typeName: 'Int32', itemType: 'area' }))).toBe('areaCascader');
    expect(resolveSearchControl(f({ typeName: 'DateTime', itemType: 'dateRange' }))).toBe('dateRange');
    expect(resolveSearchControl(f({ typeName: 'Int32', itemType: 'user' }))).toBe('user');
  });
});

describe('列表控件 ItemType 扩容（ITYPE-3/4/6/7）', () => {
  it('附件前缀与别名族', () => {
    expect(resolveListControl(f({ itemType: 'image-png' }))).toBe('image');
    expect(resolveListControl(f({ itemType: 'avatar' }))).toBe('image');
    expect(resolveListControl(f({ itemType: 'file-doc' }))).toBe('file');
    expect(resolveListControl(f({ itemType: 'attachment' }))).toBe('file');
    expect(resolveListControl(f({ itemType: 'richtext' }))).toBe('html');
    expect(resolveListControl(f({ itemType: 'email' }))).toBe('text');
    expect(resolveListControl(f({ itemType: 'phone' }))).toBe('text');
    expect(resolveListControl(f({ itemType: 'secret' }))).toBe('text');
  });

  it('时长：TimeSpan 声明与 CLR TimeSpan 都按时长展示', () => {
    expect(resolveListControl(f({ itemType: 'TimeSpan', typeName: 'Int32' }))).toBe('timespan');
    expect(resolveListControl(f({ itemType: "TimeSpan:d'.'hh':'mm':'ss", typeName: 'Int32' }))).toBe('timespan');
    expect(resolveListControl(f({ typeName: 'TimeSpan' }))).toBe('timespan');
    // 时长列显式声明 time 表示时钟时间
    expect(resolveListControl(f({ typeName: 'TimeSpan', itemType: 'time' }))).toBe('time');
  });

  it('Unix 时间戳：数值列 ItemType=Time', () => {
    expect(resolveListControl(f({ itemType: 'Time', typeName: 'Int64' }))).toBe('timestamp');
    expect(resolveListControl(f({ itemType: 'Time:yyyy/MM/dd', typeName: 'Int32' }))).toBe('timestamp');
  });

  it('容量：GMK', () => {
    expect(resolveListControl(f({ itemType: 'GMK', typeName: 'Int64' }))).toBe('gmk');
  });
});

describe('resolveControl 表单控件映射', () => {
  it('ItemType 优先于 TypeName', () => {
    expect(resolveControl(f({ itemType: 'json', typeName: 'String' }))).toBe('json');
    expect(resolveControl(f({ itemType: 'image' }))).toBe('image');
    expect(resolveControl(f({ itemType: 'mail' }))).toBe('email');
    expect(resolveControl(f({ itemType: 'mobile' }))).toBe('tel');
    expect(resolveControl(f({ itemType: 'color' }))).toBe('color');
    expect(resolveControl(f({ itemType: 'html' }))).toBe('richHtml');
    expect(resolveControl(f({ itemType: 'markdown' }))).toBe('richMarkdown');
    expect(resolveControl(f({ itemType: 'textarea', typeName: 'String' }))).toBe('textarea');
  });

  it('ItemType 别名族（ITYPE-1）→ 对应控件', () => {
    expect(resolveControl(f({ itemType: 'email', typeName: 'String' }))).toBe('email');
    expect(resolveControl(f({ itemType: 'phone', typeName: 'String' }))).toBe('tel');
    expect(resolveControl(f({ itemType: 'fax', typeName: 'String' }))).toBe('tel');
    expect(resolveControl(f({ itemType: 'tel', typeName: 'String' }))).toBe('tel');
    expect(resolveControl(f({ itemType: 'secret', typeName: 'String' }))).toBe('password');
    expect(resolveControl(f({ itemType: 'text', typeName: 'String' }))).toBe('input');
    expect(resolveControl(f({ itemType: 'number', typeName: 'Int32' }))).toBe('inputNumber');
    expect(resolveControl(f({ itemType: 'richtext', typeName: 'String' }))).toBe('richHtml');
    expect(resolveControl(f({ itemType: 'avatar', typeName: 'String' }))).toBe('image');
    expect(resolveControl(f({ itemType: 'attachment', typeName: 'String' }))).toBe('upload');
    // 时长（秒/毫秒/分/小时）：编辑为「时:分:秒」分栏，对外仍是原始存储值
    expect(resolveControl(f({ itemType: 'timespan', typeName: 'Int32' }))).toBe('timeSpan');
  });

  it('附件后缀 ItemType（image-png / file-doc）→ 对应上传控件', () => {
    expect(resolveControl(f({ itemType: 'image-png' }))).toBe('image');
    expect(resolveControl(f({ itemType: 'file-doc' }))).toBe('upload');
  });

  it('无后缀 area 等价三级（CubeNC `area3,area` 口径）', () => {
    expect(resolveControl(f({ typeName: 'Int32', itemType: 'area' }))).toBe('areaCascader');
    expect(resolveAreaMaxLevel(f({ typeName: 'Int32', itemType: 'area' }))).toBe(3);
  });

  it('用户/大基数关联（itemType=user）→ 远程用户选择（不落成数字输入）', () => {
    expect(resolveControl(f({ typeName: 'Int32', itemType: 'user' }))).toBe('userSelect');
    expect(resolveControl(f({ typeName: 'Int32', itemType: 'USER' }))).toBe('userSelect');
    expect(
      resolveControl(
        f({ name: 'UserName', mapField: 'UserId', typeName: 'Int32', itemType: 'user' } as Partial<DataField>),
      ),
    ).toBe('userSelect');
  });

  it('Guid → readonly', () => {
    expect(resolveControl(f({ typeName: 'Guid' }))).toBe('readonly');
  });

  it('lovCode → lov / lovMulti', () => {
    expect(resolveControl(f({ typeName: 'Int32', lovCode: 'Enum.Kind' }))).toBe('lov');
    expect(resolveControl(f({ typeName: 'String', lovCode: 'Enum.Tags', multiple: true }))).toBe('lovMulti');
  });

  it('CLR 类型映射', () => {
    expect(resolveControl(f({ typeName: 'Boolean' }))).toBe('switch');
    expect(resolveControl(f({ typeName: 'DateTime' }))).toBe('datePicker');
    expect(resolveControl(f({ typeName: 'TimeSpan' }))).toBe('timePicker');
    expect(resolveControl(f({ typeName: 'Int32' }))).toBe('inputNumber');
    expect(resolveControl(f({ typeName: 'Decimal' }))).toBe('inputNumber');
    expect(resolveControl(f({ typeName: 'Enum' }))).toBe('lov');
  });

  it('大文本 → textarea，普通 → input', () => {
    expect(resolveControl(f({ typeName: 'String', length: 300 }))).toBe('textarea');
    expect(resolveControl(f({ typeName: 'String', length: 50 }))).toBe('input');
  });

  it('省市区级联（itemType=area1~4）→ areaCascader', () => {
    expect(resolveControl(f({ typeName: 'Int32', itemType: 'area1' }))).toBe('areaCascader');
    expect(resolveControl(f({ typeName: 'Int32', itemType: 'area2' }))).toBe('areaCascader');
    expect(resolveControl(f({ typeName: 'Int32', itemType: 'area3' }))).toBe('areaCascader');
    expect(resolveControl(f({ typeName: 'Int32', itemType: 'area4' }))).toBe('areaCascader');
  });
});

describe('resolveSearchControl 搜索控件映射', () => {
  it('范围类控件', () => {
    expect(resolveSearchControl(f({ typeName: 'Int32', name: 'OrderId' }))).toBe('numberRange');
    expect(resolveSearchControl(f({ typeName: 'DateTime' }))).toBe('datetimeRange');
    expect(resolveSearchControl(f({ typeName: 'TimeSpan' }))).toBe('timeRange');
  });

  it('LOV / 开关 / 附件存在性', () => {
    expect(resolveSearchControl(f({ typeName: 'Int32', lovCode: 'Enum.Kind' }))).toBe('lov');
    expect(resolveSearchControl(f({ typeName: 'String', lovCode: 'Enum.T', multiple: true }))).toBe('lovMulti');
    expect(resolveSearchControl(f({ typeName: 'Boolean' }))).toBe('switch');
    expect(resolveSearchControl(f({ itemType: 'file' }))).toBe('fileExists');
  });

  it('默认文本', () => {
    expect(resolveSearchControl(f({ typeName: 'String' }))).toBe('text');
  });

  it('dataSource 数据字典 → 下拉（性别 SexKinds 单选）', () => {
    expect(
      resolveSearchControl(f({ name: 'Sex', typeName: 'SexKinds', dataSource: { '0': '未知', '1': '男', '2': '女' } })),
    ).toBe('lov');
  });

  it('dataSource + multiple → 多选下拉（部门 DepartmentId）', () => {
    expect(
      resolveSearchControl(
        f({ name: 'DepartmentId', typeName: 'Int32', dataSource: { '1': '研发部', '2': '运营部' }, multiple: true }),
      ),
    ).toBe('lovMulti');
  });

  it('lovCode + multiple → 多选下拉（角色 RoleId）', () => {
    expect(resolveSearchControl(f({ name: 'RoleId', typeName: 'Int32', lovCode: 'Role', multiple: true }))).toBe(
      'lovMulti',
    );
  });

  it('枚举类型名（非基元）无 dataSource 兜底 → 下拉', () => {
    expect(resolveSearchControl(f({ name: 'Kind', typeName: 'SomeEnum' }))).toBe('lov');
  });

  it('无选项的 Int32 仍是数字范围（部门未配置数据源时兜底）', () => {
    expect(resolveSearchControl(f({ name: 'DepartmentId', typeName: 'Int32' }))).toBe('numberRange');
  });

  it('省市区级联（itemType=area1~4）→ areaCascader', () => {
    expect(resolveSearchControl(f({ name: 'AreaId', typeName: 'Int32', itemType: 'area3' }))).toBe('areaCascader');
    expect(resolveSearchControl(f({ name: 'AreaId', typeName: 'Int32', itemType: 'area4' }))).toBe('areaCascader');
    expect(resolveSearchControl(f({ name: 'AreaId', typeName: 'Int32', itemType: 'area2' }))).toBe('areaCascader');
    expect(resolveSearchControl(f({ name: 'AreaId', typeName: 'Int32', itemType: 'area1' }))).toBe('areaCascader');
  });

  it('resolveAreaMaxLevel 按 itemType 后缀推导，默认 3 级', () => {
    expect(resolveAreaMaxLevel(f({ itemType: 'area1' }))).toBe(1);
    expect(resolveAreaMaxLevel(f({ itemType: 'area2' }))).toBe(2);
    expect(resolveAreaMaxLevel(f({ itemType: 'area3' }))).toBe(3);
    expect(resolveAreaMaxLevel(f({ itemType: 'area4' }))).toBe(4);
    expect(resolveAreaMaxLevel(f({ typeName: 'Int32' }))).toBe(3);
    expect(resolveAreaMaxLevel(f({ itemType: 'Area3' }))).toBe(3);
  });
});

describe('resolveListControl 列表单元格映射', () => {
  it('类型映射', () => {
    expect(resolveListControl(f({ typeName: 'Boolean' }))).toBe('boolean');
    expect(resolveListControl(f({ typeName: 'DateTime' }))).toBe('date');
    expect(resolveListControl(f({ typeName: 'Int32' }))).toBe('number');
    expect(resolveListControl(f({ typeName: 'String', lovCode: 'Enum.K' }))).toBe('lov');
    expect(resolveListControl(f({ itemType: 'image' }))).toBe('image');
    expect(resolveListControl(f({ itemType: 'color' }))).toBe('color');
    expect(resolveListControl(f({ typeName: 'Guid' }))).toBe('readonly');
  });
});

describe('widgetToControl @newlifex widget → 皮肤控件', () => {
  it('全量映射不丢', () => {
    expect(widgetToControl('text')).toBe('input');
    expect(widgetToControl('textarea')).toBe('textarea');
    expect(widgetToControl('number')).toBe('inputNumber');
    expect(widgetToControl('switch')).toBe('switch');
    expect(widgetToControl('date')).toBe('date');
    expect(widgetToControl('datetime')).toBe('datePicker');
    expect(widgetToControl('lov')).toBe('lov');
    expect(widgetToControl('lovMulti')).toBe('lovMulti');
    expect(widgetToControl('image')).toBe('image');
    expect(widgetToControl('file')).toBe('upload');
    expect(widgetToControl('json')).toBe('json');
    expect(widgetToControl('html')).toBe('richHtml');
    expect(widgetToControl('markdown')).toBe('richMarkdown');
    expect(widgetToControl('color')).toBe('color');
    expect(widgetToControl('icon')).toBe('icon');
  });
});

describe('serializeSubmitModel 提交序列化', () => {
  it('多选数组 → 逗号分隔字符串', () => {
    const fields = [
      { name: 'Tags', multiple: true, typeName: 'String' },
      { name: 'Name', typeName: 'String' },
    ] as FieldMeta[];
    const out = serializeSubmitModel({ Tags: ['a', 'b', 'c'], Name: 'x' }, fields);
    expect(out).toEqual({ Tags: 'a,b,c', Name: 'x' });
  });

  it('itemType multipleSelect 同样合并', () => {
    const fields = [{ name: 'Tags', itemType: 'multipleSelect', typeName: 'String' }] as FieldMeta[];
    const out = serializeSubmitModel({ Tags: ['1', '2'] }, fields);
    expect(out.Tags).toBe('1,2');
  });

  it('非数组原样透传', () => {
    const fields = [{ name: 'Tags', multiple: true, typeName: 'String' }] as FieldMeta[];
    const out = serializeSubmitModel({ Tags: 'a', Num: 3 }, fields);
    expect(out).toEqual({ Tags: 'a', Num: 3 });
  });

  it('表单键与字段名大小写不一致时仍合并多选（大小写不敏感）', () => {
    const fields = [{ name: 'RoleIds', multiple: true, typeName: 'String' }] as FieldMeta[];
    const out = serializeSubmitModel({ roleIds: ['1', '2'] }, fields);
    expect(out).toEqual({ roleIds: '1,2' });
  });

  it('数字下拉的字符串值还原为数字（枚举/数值列）', () => {
    const fields = [
      { name: 'Sex', typeName: 'SexKinds', dataSource: { 0: '未知', 1: '男', 2: '女' } },
      { name: 'RoleId', typeName: 'Int32', dataSource: { 1: '管理员', 3: '普通用户' } },
    ] as FieldMeta[];
    const out = serializeSubmitModel({ Sex: '1', RoleId: '3' }, fields);
    expect(out).toEqual({ Sex: 1, RoleId: 3 });
  });

  it('字符串列即使取值字典是数字键也保持字符串', () => {
    const fields = [{ name: 'Code', typeName: 'String', dataSource: { 1: 'A' } }] as FieldMeta[];
    expect(serializeSubmitModel({ Code: '1' }, fields).Code).toBe('1');
  });

  it('数字多选仍按字符串列合并为逗号分隔', () => {
    const fields = [
      { name: 'RoleIds', multiple: true, typeName: 'Int32', dataSource: { 1: '管理员', 3: '普通用户' } },
    ] as FieldMeta[];
    expect(serializeSubmitModel({ RoleIds: ['1', '3'] }, fields).RoleIds).toBe('1,3');
  });

  it('用户关联清空：非空数值列提交 0（可空列提交 null），不会静默保留旧编号', () => {
    const fields = [f({ name: 'UserId', typeName: 'Int32', itemType: 'user' })];
    expect(serializeSubmitModel({ UserId: undefined }, fields)).toEqual({ UserId: 0 });
    expect(serializeSubmitModel({ UserId: '' }, fields)).toEqual({ UserId: 0 });
    expect(serializeSubmitModel({ UserId: null }, fields)).toEqual({ UserId: 0 });
    const nullable = [f({ name: 'UserId', typeName: 'Int32', itemType: 'user', nullable: true })];
    expect(serializeSubmitModel({ UserId: undefined }, nullable)).toEqual({ UserId: null });
  });

  it('普通可空用户字段初值 0 未修改时保持 0，不转 null', () => {
    const fields = [f({ name: 'UserId', typeName: 'Int32', itemType: 'user', nullable: true })];
    expect(serializeSubmitModel({ UserId: 0 }, fields)).toEqual({ UserId: 0 });
    expect(pickChangedModel({ UserId: 0 }, { UserId: 0 }, fields)).toEqual({});
  });

  it('整对象绑定下空用户关联省略键，不据 nullable 猜测 null', () => {
    const fields = [f({ name: 'UserId', typeName: 'Int32', itemType: 'user', nullable: true })];
    const out = serializeSubmitModel({ UserId: undefined }, fields, { userClear: 'object' });
    expect(out).not.toHaveProperty('UserId');
    expect(JSON.stringify(out)).toBe('{}');
  });

  it('mapField 初始 null 未修改时不触发清空阻断', () => {
    const fields = [
      f({ name: 'UserName', mapField: 'UserId', typeName: 'Int32', itemType: 'user' } as Partial<DataField>),
    ];
    expect(() => pickChangedModel({ UserId: null }, { UserId: null }, fields)).not.toThrow();
    expect(pickChangedModel({ UserId: null }, { UserId: null }, fields)).toEqual({});
  });

  it('用户关联选中：提交选中的用户编号（数字）', () => {
    const fields = [f({ name: 'UserId', typeName: 'Int32', itemType: 'user' })];
    expect(serializeSubmitModel({ UserId: 7 }, fields)).toEqual({ UserId: 7 });
    expect(serializeSubmitModel({ UserId: '7' }, fields)).toEqual({ UserId: 7 });
  });

  it('用户关联带 mapField 时按关联键提交；清空值不凭显示字段 nullable 推断', () => {
    const fields = [
      f({ name: 'UserName', mapField: 'UserId', typeName: 'Int32', itemType: 'user' } as Partial<DataField>),
    ];
    expect(serializeSubmitModel({ UserId: 7 }, fields)).toEqual({ UserId: 7 });
    // 关联键可空性未下发：不能把显示字段 nullable 当成关联键可空性，保持键缺省
    const cleared = serializeSubmitModel({ UserId: undefined }, fields);
    expect(cleared.UserId).toBeUndefined();
    expect(JSON.stringify(cleared)).toBe('{}');
  });

  it('映射用户字段编辑态清空时明确阻止保存', () => {
    const fields = [
      f({ name: 'UserName', mapField: 'UserId', typeName: 'Int32', itemType: 'user' } as Partial<DataField>),
    ];
    expect(() => pickChangedModel({ UserId: undefined }, { UserId: 7 }, fields)).toThrow(
      '暂不支持清空映射用户关联',
    );
  });
});

describe('pickChangedModel 编辑只提交变更字段', () => {
  const fields = [
    { name: 'Name', typeName: 'String' },
    { name: 'DisplayName', typeName: 'String', nullable: true },
    { name: 'RoleId', typeName: 'Int32' },
    { name: 'DepartmentId', typeName: 'Int32' },
    { name: 'Enable', typeName: 'Boolean' },
    { name: 'Remark', typeName: 'String', nullable: true },
  ] as FieldMeta[];

  it('未变更字段省略，变更字段保留', () => {
    const initial = {
      Name: 'stone',
      DisplayName: '石头',
      RoleId: 3,
      DepartmentId: 8,
      Enable: true,
      Remark: null,
    };
    const model = { ...initial, DisplayName: '新昵称' };
    expect(pickChangedModel(model, initial, fields)).toEqual({
      Name: 'stone',
      DisplayName: '新昵称',
    });
  });

  it('非空引用类型 Name 始终保留（ApiController 隐式必填，meta 未必标 required）', () => {
    const initial = { Name: 'stone', DisplayName: '石头' };
    expect(pickChangedModel({ ...initial }, initial, fields)).toEqual({ Name: 'stone' });
  });

  it('空串与 null 视为未变更，显式清空仍提交', () => {
    const initial = { Name: 'stone', Remark: null };
    expect(pickChangedModel({ Name: 'stone', Remark: '' }, initial, fields)).toEqual({
      Name: 'stone',
    });
    expect(pickChangedModel({ Name: 'stone', Remark: '' }, { ...initial, Remark: '旧备注' }, fields)).toEqual({
      Name: 'stone',
      Remark: '',
    });
  });

  it('数字/字符串与数组按等价比较', () => {
    const initial = { Name: 'stone', RoleId: 3, Enable: true };
    expect(pickChangedModel({ Name: 'stone', RoleId: '3', Enable: 'true' }, initial, fields)).toEqual({
      Name: 'stone',
    });
  });

  it('初始缺失字段：空值省略，有值保留', () => {
    const initial = { Name: 'stone' };
    expect(pickChangedModel({ Name: 'stone', Remark: '' }, initial, fields)).toEqual({
      Name: 'stone',
    });
    expect(pickChangedModel({ Name: 'stone', Remark: '补充' }, initial, fields)).toEqual({
      Name: 'stone',
      Remark: '补充',
    });
  });
});

describe('mapDataToFormValues 编辑回填映射', () => {
  it('camelCase 数据 → PascalCase 字段名（大小写不敏感）', () => {
    const fields = [
      { name: 'Id', primaryKey: true, typeName: 'Int32' },
      { name: 'Name', typeName: 'String' },
      { name: 'DisplayName', typeName: 'String' },
    ] as FieldMeta[];
    const out = mapDataToFormValues({ id: 2, name: 'Stone', displayName: '石头' }, fields);
    expect(out).toEqual({ Id: 2, Name: 'Stone', DisplayName: '石头' });
  });

  it('布尔串转布尔（Enable 等）', () => {
    const fields = [{ name: 'Enable', typeName: 'Boolean' }] as FieldMeta[];
    expect(mapDataToFormValues({ enable: 'true' }, fields)).toEqual({ Enable: true });
    expect(mapDataToFormValues({ enable: 'false' }, fields)).toEqual({ Enable: false });
    expect(mapDataToFormValues({ enable: true }, fields)).toEqual({ Enable: true });
  });

  it('多选逗号串 → string[]（RoleIds 等）', () => {
    const fields = [{ name: 'RoleIds', multiple: true, typeName: 'String' }] as FieldMeta[];
    expect(mapDataToFormValues({ roleIds: '1,2,3' }, fields)).toEqual({ RoleIds: ['1', '2', '3'] });
  });

  it('多选 JSON 字符串 / 数组 同样归一', () => {
    const fields = [{ name: 'RoleIds', multiple: true, typeName: 'String' }] as FieldMeta[];
    expect(mapDataToFormValues({ roleIds: '["1","2"]' }, fields)).toEqual({ RoleIds: ['1', '2'] });
    expect(mapDataToFormValues({ roleIds: ['1', 2] }, fields)).toEqual({ RoleIds: ['1', '2'] });
  });

  it('itemType=multipleSelect 同样转数组', () => {
    const fields = [{ name: 'Tags', itemType: 'multipleSelect', typeName: 'String' }] as FieldMeta[];
    expect(mapDataToFormValues({ tags: 'a,b' }, fields)).toEqual({ Tags: ['a', 'b'] });
  });

  it('缺失字段跳过，不输出空 key', () => {
    const fields = [
      { name: 'Name', typeName: 'String' },
      { name: 'Mail', typeName: 'String' },
    ] as FieldMeta[];
    expect(mapDataToFormValues({ name: 'Stone' }, fields)).toEqual({ Name: 'Stone' });
  });
});

describe('resolveNumberPrecision / isFullWidthControl', () => {
  it('精度规则', () => {
    expect(resolveNumberPrecision(f({ typeName: 'Decimal', scale: 2 }))).toBe(2);
    expect(resolveNumberPrecision(f({ typeName: 'Decimal' }))).toBe(2);
    expect(resolveNumberPrecision(f({ typeName: 'Double' }))).toBe(8);
    expect(resolveNumberPrecision(f({ typeName: 'Single' }))).toBe(4);
    expect(resolveNumberPrecision(f({ typeName: 'Int32' }))).toBeUndefined();
  });

  it('全宽控件', () => {
    expect(isFullWidthControl('textarea')).toBe(true);
    expect(isFullWidthControl('json')).toBe(true);
    expect(isFullWidthControl('input')).toBe(false);
  });
});

describe('resolveDescription 描述裁剪', () => {
  it('裁掉 displayName 前缀与首部标点', () => {
    expect(resolveDescription(f({ displayName: '名称', description: '名称。实体名称' }))).toBe('实体名称');
    expect(resolveDescription(f({ displayName: '短文本', description: '短文本。必填的短文本示例' }))).toBe('必填的短文本示例');
  });

  it('与 displayName 相同 → 空串（不展示）', () => {
    expect(resolveDescription(f({ displayName: '名称', description: '名称' }))).toBe('');
  });

  it('无描述 → 空串', () => {
    expect(resolveDescription(f({ displayName: '名称' }))).toBe('');
    expect(resolveDescription(f({ description: '   ' }))).toBe('');
  });

  it('不以 displayName 开头 → 原样保留（仅去首部标点）', () => {
    expect(resolveDescription(f({ displayName: '名称', description: 'RPC服务端口。默认1882' }))).toBe('RPC服务端口。默认1882');
    expect(resolveDescription(f({ displayName: '名称', description: '。前缀标点' }))).toBe('前缀标点');
  });
});

describe('hasCategory 是否需分组', () => {
  it('全部无分类 → false（平铺）', () => {
    expect(hasCategory([f({ name: 'A' }), f({ name: 'B' })])).toBe(false);
  });

  it('任一字段有分类 → true（分组）', () => {
    expect(hasCategory([f({ name: 'A' }), f({ name: 'B', category: '扩展' })])).toBe(true);
  });

  it('纯空白分类视为无分类', () => {
    expect(hasCategory([f({ name: 'A', category: '  ' })])).toBe(false);
  });
});

describe('groupByCategory 按分类分组', () => {
  it('全部无分类归入默认组', () => {
    const g = groupByCategory([f({ name: 'A' }), f({ name: 'B' })]);
    expect(g).toEqual([{ category: defaultCategory(), fields: [f({ name: 'A' }), f({ name: 'B' })] }]);
  });

  it('按分类分组并保序，无分类归入默认组且置首', () => {
    const fields = [
      f({ name: 'Name', category: '基本信息' }),
      f({ name: 'Enable' }),
      f({ name: 'Secret', category: '扩展' }),
      f({ name: 'Remark', category: '基本信息' }),
    ];
    const g = groupByCategory(fields);
    expect(g.map((x) => x.category)).toEqual([defaultCategory(), '基本信息', '扩展']);
    expect(g[0].fields.map((x) => x.name)).toEqual(['Enable']);
    expect(g[1].fields.map((x) => x.name)).toEqual(['Name', 'Remark']);
    expect(g[2].fields.map((x) => x.name)).toEqual(['Secret']);
  });

  it('分类前后空白被修剪', () => {
    const g = groupByCategory([f({ name: 'A', category: ' 基本信息 ' }), f({ name: 'B', category: '基本信息' })]);
    expect(g).toHaveLength(1);
    expect(g[0].category).toBe('基本信息');
  });
});

describe('对齐 MVC：枚举类型名 / 纯日期 / dataSource 多选', () => {
  it('真实枚举类型名（SexKinds）→ lov，选项由后端 dataSource 下发', () => {
    expect(resolveControl(f({ name: 'Sex', typeName: 'SexKinds', dataSource: { '0': '未知', '1': '男', '2': '女' } }))).toBe('lov');
    // 后端未下发 dataSource 时仍按枚举渲染下拉（空选项兜底）
    expect(resolveControl(f({ name: 'Sex', typeName: 'SexKinds' }))).toBe('lov');
    expect(resolveListControl(f({ typeName: 'SexKinds', dataSource: { '1': '男' } }))).toBe('lov');
  });

  it('纯日期：itemType=date 或字段名以 Date/day 结尾 → date，其余 datePicker', () => {
    expect(resolveControl(f({ name: 'Birthday', typeName: 'DateTime' }))).toBe('date');
    expect(resolveControl(f({ name: 'LastLoginDay', typeName: 'DateTime' }))).toBe('date');
    expect(resolveControl(f({ name: 'T', typeName: 'DateTime', itemType: 'date' }))).toBe('date');
    expect(resolveControl(f({ name: 'CreateTime', typeName: 'DateTime' }))).toBe('datePicker');
    expect(isDateOnlyField(f({ name: 'Birthday', typeName: 'DateTime' }))).toBe(true);
    expect(isDateOnlyField(f({ name: 'CreateTime', typeName: 'DateTime' }))).toBe(false);
    expect(isDateOnlyField(f({ name: 'T', typeName: 'DateTime', itemType: 'date' }))).toBe(true);
  });

  it('dataSource + 字段名以 s 结尾 → lovMulti，其余单选 lov', () => {
    expect(resolveControl(f({ name: 'RoleIds', typeName: 'String', dataSource: { '2': '管理员', '3': '普通用户' } }))).toBe('lovMulti');
    expect(resolveControl(f({ name: 'Tags', typeName: 'String', dataSource: { '1': 'A' }, multiple: true }))).toBe('lovMulti');
    expect(resolveControl(f({ name: 'Role', typeName: 'Int32', dataSource: { '2': '管理员' } }))).toBe('lov');
  });

  it('widgetToControl date → date', () => {
    expect(widgetToControl('date')).toBe('date');
  });

  it('纯日期搜索 → dateRange，其余 datetimeRange', () => {
    expect(resolveSearchControl(f({ name: 'Birthday', typeName: 'DateTime' }))).toBe('dateRange');
    expect(resolveSearchControl(f({ name: 'CreateTime', typeName: 'DateTime' }))).toBe('datetimeRange');
  });
});

describe('mapUrlParamsToSearchValues URL 查询 → 搜索控件值', () => {
  it('时间范围 dtStart/dtEnd → CreateTime 数组', () => {
    const fields = [f({ name: 'CreateTime', typeName: 'DateTime' })];
    expect(mapUrlParamsToSearchValues({ dtStart: '2026-08-31', dtEnd: '2026-09-01' }, fields)).toEqual({
      CreateTime: ['2026-08-31', '2026-09-01'],
    });
  });

  it('布尔 success=false → Success false（大小写不敏感）', () => {
    const fields = [f({ name: 'Success', typeName: 'Boolean' })];
    expect(mapUrlParamsToSearchValues({ success: 'false' }, fields)).toEqual({ Success: false });
    expect(mapUrlParamsToSearchValues({ success: 'true' }, fields)).toEqual({ Success: true });
  });

  it('其余字段大小写不敏感匹配透传，lovMulti 逗号串转数组', () => {
    const fields = [
      f({ name: 'Category', typeName: 'String' }),
      f({ name: 'RoleIds', typeName: 'String', dataSource: { '2': '管理员' } }),
    ];
    expect(mapUrlParamsToSearchValues({ category: '访问', roleids: '2,3' }, fields)).toEqual({
      Category: '访问',
      RoleIds: ['2', '3'],
    });
  });

  it('无关参数忽略，无匹配返回空对象', () => {
    const fields = [f({ name: 'Name', typeName: 'String' })];
    expect(mapUrlParamsToSearchValues({ foo: 'bar' }, fields)).toEqual({});
    expect(mapUrlParamsToSearchValues({}, fields)).toEqual({});
  });

  it('区间查询项（kind=range）：dtStart/dtEnd 回显为 name 的 [start,end]', () => {
    const fields = [f({ name: 'dtStart', typeName: 'DateTime', kind: 'range', end: 'dtEnd', field: 'CreateTime' })];
    expect(mapUrlParamsToSearchValues({ dtStart: '2026-08-01', dtEnd: '2026-08-31' }, fields)).toEqual({
      dtStart: ['2026-08-01', '2026-08-31'],
    });
  });
});

describe('resolveFormLayout 表单分流（FORM-9）', () => {
  it('无分类或单分类 → 平铺', () => {
    expect(resolveFormLayout([f({ name: 'A' })]).mode).toBe('flat');
    expect(resolveFormLayout([f({ name: 'A', category: '基本' }), f({ name: 'B', category: '基本' })]).mode).toBe('flat');
  });

  it('1 分类 + 无分类 → 分区区块（默认组也算一组）', () => {
    const fields = [f({ name: 'A', category: '基本' }), f({ name: 'B' })];
    expect(resolveFormLayout(fields).mode).toBe('sections');
  });

  it('分类 2~3 且字段 ≤24 → 分区区块', () => {
    const fields = [
      f({ name: 'A', category: '基本' }),
      f({ name: 'B', category: '扩展' }),
      f({ name: 'C' }),
    ];
    expect(resolveFormLayout(fields).mode).toBe('sections');
  });

  it('分类超过 3 → Tabs（字段多时区块过长）', () => {
    const fields = ['一', '二', '三', '四'].map((c, i) => f({ name: `F${i}`, category: c }));
    expect(resolveFormLayout(fields).mode).toBe('tabs');
  });

  it('字段超过 24 → Tabs', () => {
    const fields = Array.from({ length: 25 }, (_, i) =>
      f({ name: `F${i}`, category: i % 2 === 0 ? '单' : '双' }),
    );
    expect(resolveFormLayout(fields).mode).toBe('tabs');
  });

  it('preset 覆盖分组方式与列数', () => {
    const fields = [f({ name: 'A', category: '基本' }), f({ name: 'B', category: '扩展' }) ];
    expect(resolveFormLayout(fields, { groupBy: 'tabs', columns: 3 })).toEqual({ mode: 'tabs', columns: 3 });
    // category 别名等价于 sections
    expect(resolveFormLayout(fields, { groupBy: 'category' }).mode).toBe('sections');
    expect(resolveFormLayout(fields, { groupBy: 'flat' }).mode).toBe('flat');
    // 默认列数 2
    expect(resolveFormLayout(fields).columns).toBe(2);
  });
});

describe('findPresetPatch', () => {
  const patch = { Remark: { label: '备注X' } };

  it('按字段名大小写不敏感查找', () => {
    expect(findPresetPatch(patch, 'remark')?.label).toBe('备注X');
    expect(findPresetPatch(patch, 'Remark')?.label).toBe('备注X');
  });

  it('未命中或无补丁时返回 undefined', () => {
    expect(findPresetPatch(patch, 'Name')).toBeUndefined();
    expect(findPresetPatch(undefined, 'Remark')).toBeUndefined();
  });
});

describe('applyPresetDefaults', () => {
  const fields = [f({ name: 'Logins', typeName: 'Int32' }), f({ name: 'Remark' })];
  const patch: Record<string, FieldPresetPatchExt> = { Logins: { defaultValue: 0 }, Remark: { defaultValue: '默认备注' } };

  it('新增表单初值：空模型写入默认值', () => {
    expect(applyPresetDefaults({}, fields, patch)).toEqual({ Logins: 0, Remark: '默认备注' });
  });

  it('提交回填：只补留空字段，已有值不覆盖', () => {
    const out = applyPresetDefaults({ Logins: '', Remark: '手写' }, fields, patch);
    expect(out.Logins).toBe(0);
    expect(out.Remark).toBe('手写');
  });

  it('无默认值或未配置补丁时原样返回', () => {
    expect(applyPresetDefaults({ Logins: 5 }, fields, undefined)).toEqual({ Logins: 5 });
    expect(applyPresetDefaults({}, [f({ name: 'Name' })], patch)).toEqual({});
  });
});

describe('serializeSubmitModel 虚拟字段（FORM-10）', () => {
  it('virtual 字段不参与提交，其它字段与多选归一不变', () => {
    const fields = [
      f({ name: 'Name' }),
      f({ name: 'OrgRange', virtual: true }),
      f({ name: 'RoleIds', typeName: 'String', multiple: true }),
    ];
    const out = serializeSubmitModel({ Name: 'a', OrgRange: '1-9', RoleIds: ['1', '2'] }, fields);
    expect(out).toEqual({ Name: 'a', RoleIds: '1,2' });
    expect(out.OrgRange).toBeUndefined();
  });
});

describe('isEditableFormField 映射显示字段 readOnly 与关联键可编辑', () => {
  it('普通只读字段不进入表单', () => {
    expect(isEditableFormField(f({ name: 'UserId', typeName: 'Int32', itemType: 'user', readOnly: true }))).toBe(false);
  });

  it('映射显示字段只读但关联键为数值/有数据源时可编辑', () => {
    expect(
      isEditableFormField(
        f({ name: 'UserName', mapField: 'UserId', mapTypeName: 'Int32', typeName: 'String', readOnly: true } as Partial<DataField>),
      ),
    ).toBe(true);
    expect(
      isEditableFormField(
        f({ name: 'RoleName', mapField: 'RoleId', typeName: 'String', readOnly: true, dataSource: { 1: '管理员' } } as Partial<DataField>),
      ),
    ).toBe(true);
  });

  it('映射显示字段只读且关联键能力未知时保持只读', () => {
    expect(
      isEditableFormField(
        f({ name: 'UserName', mapField: 'UserId', typeName: 'String', readOnly: true } as Partial<DataField>),
      ),
    ).toBe(false);
  });
});

describe('映射字段、时长与 MVC 同义 ItemType（ItemType 全量对齐）', () => {
  it('映射字段有数据源 → mapSelect，整型键无数据源 → mapInput，非整型无数据源 → readonly', () => {
    const withDs = f({
      name: 'RoleName',
      mapField: 'RoleId',
      mapTypeName: 'Int32',
      dataSource: { '1': '管理员' },
    } as Partial<DataField>);
    expect(resolveControl(withDs)).toBe('mapSelect');
    expect(mapValueKey(withDs)).toBe('RoleId');

    const noDs = f({ name: 'RoleName', mapField: 'RoleId', mapTypeName: 'Int32' } as Partial<DataField>);
    expect(resolveControl(noDs)).toBe('mapInput');
    expect(isNumericMapKey(noDs)).toBe(true);

    const textKey = f({ name: 'DeptName', mapField: 'DeptCode' } as Partial<DataField>);
    expect(resolveControl(textKey)).toBe('readonly');
    expect(isNumericMapKey(textKey)).toBe(false);
  });

  it('映射字段本身只读也要先按映射判定（否则下拉永远不出现）', () => {
    const field = f({
      name: 'RoleName',
      readOnly: true,
      mapField: 'RoleId',
      mapTypeName: 'Int32',
      dataSource: { '1': '管理员' },
    } as Partial<DataField>);
    expect(resolveControl(field)).toBe('mapSelect');
  });

  it('映射字段配 lovCode → lov（大数据量关联表走远程值集）', () => {
    const field = f({ name: 'RoleName', mapField: 'RoleId', lovCode: 'Role' } as Partial<DataField>);
    expect(resolveControl(field)).toBe('lov');
  });

  it('ItemType=TimeSpan → timeSpan 时长控件（大小写与格式后缀兼容）', () => {
    expect(resolveControl(f({ name: 'OnlineTime', typeName: 'Int32', itemType: 'TimeSpan' }))).toBe('timeSpan');
    expect(
      resolveControl(f({ name: 'OnlineTime', typeName: 'Int32', itemType: "TimeSpan:d'.'hh':'mm':'ss" })),
    ).toBe('timeSpan');
  });

  it('MVC FormField.Type 同义 ItemType：select/radio/checkbox/files/gmk', () => {
    expect(resolveControl(f({ name: 'Kind', typeName: 'Int32', itemType: 'select', dataSource: { '1': 'a' } }))).toBe('lov');
    expect(resolveControl(f({ name: 'Kind', typeName: 'Int32', itemType: 'radio', dataSource: { '1': 'a' } }))).toBe('lov');
    expect(
      resolveControl(f({ name: 'Tags', typeName: 'String', itemType: 'checkbox', dataSource: { '1': 'a' } })),
    ).toBe('lovMulti');
    expect(resolveControl(f({ name: 'Files', typeName: 'String', itemType: 'files' }))).toBe('upload');
    expect(resolveControl(f({ name: 'Size', typeName: 'Int64', itemType: 'GMK' }))).toBe('inputNumber');
  });

  it('编辑回填按关联键取值（RoleName→RoleId）', () => {
    const fields = [
      f({ name: 'Name' }),
      f({ name: 'RoleName', mapField: 'RoleId', mapTypeName: 'Int32' } as Partial<DataField>),
    ];
    const values = mapDataToFormValues({ name: 'stone', roleId: 3, roleName: '管理员' }, fields);
    expect(values).toEqual({ Name: 'stone', RoleId: 3 });
  });

  it('提交模型剔除映射字段的展示名，保留关联键', () => {
    const fields = [f({ name: 'RoleName', mapField: 'RoleId' } as Partial<DataField>)];
    const out = serializeSubmitModel({ RoleId: 3, RoleName: '管理员' }, fields);
    expect(out).toEqual({ RoleId: 3 });
  });
});
