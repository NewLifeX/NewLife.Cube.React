/**
 * 地区页呈现配置
 *
 * - 地区是分页实体：后端 /meta 的 setting.tree=false，当前页只有 20 行，不能拿本页局部行拼层级。
 *   这里显式关闭树形，避免编码列被逐级缩进挤到折行、误显示树节点才有的上移/下移。
 * - 搜索区去掉「父级」数字区间（后端 Search 并不读取 ParentId_min/ParentId_max）和用处不大的更新时间；
 *   换成省/市/县三级地区选择（AreaCascader，选任意一级即可），提交 ParentId 走后端已有的上级地区过滤。
 * - 增补「层级」下拉（对应后端已有的 Level 参数），只看省/市/县/乡镇街道某一级。
 * - 拼音/简拼/地址编码几个搜索框后端 Search 并未读取；统一收口到后端已支持的 Q 关键字
 *   （名称、全名、拼音/简拼、区号、邮编、编码等都由 Area.Search 的 Q 口径处理）。
 */
import { registerPagePreset } from '@newlifex/cube';
import { t } from '@/i18n';

registerPagePreset('/Cube/Area', {
  treeBy: false,
  search: {
    remove: ['ParentId', 'PinYin', 'JianPin', 'GeoHash', 'dtStart'],
    append: [
      {
        name: 'ParentId',
        displayName: t('上级地区'),
        typeName: 'Int32',
        itemType: 'area3',
      },
      {
        name: 'Level',
        displayName: t('层级'),
        typeName: 'Int32',
        dataSource: {
          '1': t('省份'),
          '2': t('城市'),
          '3': t('区县'),
          '4': t('乡镇街道'),
        },
      },
      {
        name: 'Q',
        displayName: t('关键字'),
        typeName: 'String',
        kind: 'keyword',
      },
    ],
  },
});
