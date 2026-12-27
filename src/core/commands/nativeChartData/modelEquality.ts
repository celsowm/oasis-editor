import type {
  ChartCache,
  ChartDataLabelModel,
  NativeChartModel,
  NativeChartStyleConfig,
} from "@/ooxml/word/nativeChartModel.js";

function numberCacheEqual(
  left: ChartCache<number>,
  right: ChartCache<number>,
): boolean {
  if ((left.count ?? 0) !== (right.count ?? 0)) return false;
  if (Boolean(left.formula) !== Boolean(right.formula)) return false;
  if (left.points.length !== right.points.length) return false;
  for (let i = 0; i < left.points.length; i += 1) {
    const a = left.points[i]!;
    const b = right.points[i]!;
    if (a.index !== b.index || a.value !== b.value) return false;
  }
  return true;
}

function stringCacheEqual(
  left: ChartCache<string> | undefined,
  right: ChartCache<string> | undefined,
): boolean {
  if (!left || !right) return left === right;
  if ((left.count ?? 0) !== (right.count ?? 0)) return false;
  if (Boolean(left.formula) !== Boolean(right.formula)) return false;
  if (left.points.length !== right.points.length) return false;
  for (let i = 0; i < left.points.length; i += 1) {
    const a = left.points[i]!;
    const b = right.points[i]!;
    if (a.index !== b.index || a.value !== b.value) return false;
  }
  return true;
}

/** Data-equality guard so an unchanged Apply never creates phantom history. */
export function nativeChartDataModelEqual(
  left: NativeChartModel,
  right: NativeChartModel,
): boolean {
  if (left.kind !== right.kind || left.series.length !== right.series.length) {
    return false;
  }
  for (let i = 0; i < left.series.length; i += 1) {
    const a = left.series[i]!;
    const b = right.series[i]!;
    if (
      a.index !== b.index ||
      a.order !== b.order ||
      a.plotAs !== b.plotAs ||
      a.secondary !== b.secondary ||
      (a.name ?? "") !== (b.name ?? "") ||
      a.formatCode !== b.formatCode ||
      a.seriesColor !== b.seriesColor ||
      a.trendline?.kind !== b.trendline?.kind ||
      a.errorBars?.value !== b.errorBars?.value ||
      !numberCacheEqual(a.values, b.values) ||
      !stringCacheEqual(a.categories, b.categories) ||
      !numberCacheEqual(
        a.xValues ?? { points: [] },
        b.xValues ?? { points: [] },
      )
    ) {
      return false;
    }
  }
  if (
    left.title !== right.title ||
    left.direction !== right.direction ||
    left.grouping !== right.grouping ||
    left.legendPosition !== right.legendPosition ||
    left.externalDataRelationshipId !== right.externalDataRelationshipId ||
    left.numberFormat !== right.numberFormat ||
    left.firstSliceAngle !== right.firstSliceAngle ||
    left.holeSize !== right.holeSize ||
    left.varyColors !== right.varyColors ||
    left.scatterStyle !== right.scatterStyle ||
    left.valueAxisScale?.min !== right.valueAxisScale?.min ||
    left.valueAxisScale?.max !== right.valueAxisScale?.max ||
    left.valueAxisScale?.majorUnit !== right.valueAxisScale?.majorUnit ||
    left.valueAxisScale?.logBase !== right.valueAxisScale?.logBase ||
    left.secondaryAxis?.scale?.min !== right.secondaryAxis?.scale?.min ||
    left.secondaryAxis?.scale?.max !== right.secondaryAxis?.scale?.max ||
    left.secondaryAxis?.scale?.majorUnit !==
      right.secondaryAxis?.scale?.majorUnit ||
    left.secondaryAxis?.scale?.logBase !==
      right.secondaryAxis?.scale?.logBase ||
    left.secondaryAxis?.numberFormat !== right.secondaryAxis?.numberFormat ||
    left.secondaryAxis?.visible !== right.secondaryAxis?.visible ||
    !nativeChartStyleEqual(left.style, right.style) ||
    !nativeChartDataLabelsEqual(left.dataLabels, right.dataLabels) ||
    left.axisIds.length !== right.axisIds.length ||
    !left.axisIds.every((id, index) => id === right.axisIds[index])
  ) {
    return false;
  }
  return true;
}

function nativeChartStyleEqual(
  left: NativeChartStyleConfig | undefined,
  right: NativeChartStyleConfig | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  if (
    left.chartStyle !== right.chartStyle ||
    left.useThemeColors !== right.useThemeColors ||
    left.useThemeFonts !== right.useThemeFonts ||
    left.areaFill !== right.areaFill ||
    left.seriesColors?.length !== right.seriesColors?.length
  ) {
    return false;
  }
  if (
    left.seriesColors &&
    right.seriesColors &&
    !left.seriesColors.every(
      (value, index): boolean => value === right.seriesColors?.[index],
    )
  ) {
    return false;
  }
  return (
    nativeChartTitleStyleEqual(left.title, right.title) &&
    nativeChartLegendStyleEqual(left.legend, right.legend) &&
    nativeChartAxesStyleEqual(left.axes, right.axes) &&
    nativeChartGridlinesEqual(left.gridlines, right.gridlines)
  );
}

function nativeChartTitleStyleEqual(
  left: { visible?: boolean; text?: string } | undefined,
  right: { visible?: boolean; text?: string } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible && left.text === right.text;
}

function nativeChartLegendStyleEqual(
  left: { visible?: boolean; position?: string } | undefined,
  right: { visible?: boolean; position?: string } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible && left.position === right.position;
}

function nativeChartAxesStyleEqual(
  left:
    | {
        category?: { visible?: boolean; title?: string };
        value?: { visible?: boolean; title?: string };
      }
    | undefined,
  right:
    | {
        category?: { visible?: boolean; title?: string };
        value?: { visible?: boolean; title?: string };
      }
    | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return (
    nativeChartAxisPartEqual(left.category, right.category) &&
    nativeChartAxisPartEqual(left.value, right.value)
  );
}

function nativeChartAxisPartEqual(
  left: { visible?: boolean; title?: string } | undefined,
  right: { visible?: boolean; title?: string } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible && left.title === right.title;
}

function nativeChartGridlinesEqual(
  left: { visible?: boolean } | undefined,
  right: { visible?: boolean } | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return left.visible === right.visible;
}

function nativeChartDataLabelsEqual(
  left: ChartDataLabelModel | undefined,
  right: ChartDataLabelModel | undefined,
): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return (
    left.showValue === right.showValue &&
    left.position === right.position &&
    left.formatCode === right.formatCode
  );
}
