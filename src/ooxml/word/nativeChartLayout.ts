import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import { validateChartLayout } from "./nativeChartLayout/validate.js";
import type { ChartBox, ChartLayoutResult } from "./nativeChartLayout/types.js";

export type {
  ChartBox,
  ChartDataLabelAnchor,
  ChartLayoutResult,
  ChartMarkerShape,
  ChartPrimitive,
  ChartPrimitiveStyle,
  ChartScene,
  ChartXY,
} from "./nativeChartLayout/types.js";
export {
  boxWhiskerGroups,
  boxWhiskerSeriesStyle,
  boxWhiskerStatistics,
  quartileOf,
} from "./nativeChartLayout/boxWhisker.js";
export { linearFit } from "./nativeChartLayout/cartesianSupport.js";

/**
 * Local CSS-pixel geometry only. No DOM, Canvas, PDF or font dependency.
 * Auto axes, gap behavior, theme colours and hole size defaults are provisional,
 * not Word fidelity claims. The original chart remains source-backed.
 */
export function layoutNativeChart(
  model: NativeChartModel,
  width: number,
  height: number,
  plotOverride?: ChartBox,
): ChartLayoutResult {
  const validation = validateChartLayout(model, width, height, plotOverride);
  if (!validation.ok) return validation.result;
  const { entry, context } = validation.setup;
  return entry.layout(context);
}
