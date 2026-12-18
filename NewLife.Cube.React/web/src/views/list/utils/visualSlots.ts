import { pickZone, type CubeCardItem, type CubeChartItem, type CubeVisualLayout } from '@newlifex/cube';

type VisualLayout = CubeVisualLayout & { toolbar?: boolean };

/** 把服务端声明的卡片和图表分到工具栏、列表外与列表内。 */
export function resolveVisualSlots(cards: CubeCardItem[], charts: CubeChartItem[]) {
  const getCharts = (zone: 'top' | 'bottom') => pickZone(charts, zone);
  const getCards = (zone: 'top' | 'bottom') => pickZone(cards, zone);
  const inline = <T extends { layout?: CubeVisualLayout }>(list: T[], show: boolean) => {
    const toolbar = (item: T) => (item.layout as VisualLayout | undefined)?.toolbar !== false;
    return show && toolbar ? list.filter(toolbar) : list.filter((item) => !toolbar(item));
  };
  const topCharts = getCharts('top');
  return {
    toolbarCards: inline(getCards('top'), true),
    boardCards: inline(getCards('top'), false),
    toolbarCharts: inline(
      topCharts.filter((e) => e.mode !== 'card'),
      true,
    ),
    boardCharts: inline(
      topCharts.filter((e) => e.mode === 'card'),
      true,
    ),
    chartsByZone: {
      top: inline(
        topCharts.filter((e) => e.mode === 'card'),
        false,
      ),
      bottom: getCharts('bottom'),
    },
    bottomCards: getCards('bottom'),
    cardsByZone: { top: getCards('top'), bottom: getCards('bottom') },
  };
}
