import type { EditorThemeData } from "@/core/model.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import {
  collectChartElements,
  hitTestChartElement,
  type ChartElement,
} from "@/ooxml/word/nativeChartElements.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import {
  measureChartPreviewText,
  resolveChartStyle,
} from "@/ooxml/word/nativeChartPreviewStyle.js";

/** Selectable elements of one chart, from the same scene Canvas/PDF paint. */
export function chartElementsFor(
  model: NativeChartModel,
  width: number,
  height: number,
  theme?: EditorThemeData,
): ChartElement[] {
  const style = resolveChartStyle(theme, model);
  const result = layoutDecoratedChart(model, width, height, {
    measure: (text, role) => measureChartPreviewText(text, role, style),
    style,
  });
  return result.kind === "scene" ? collectChartElements(result.scene) : [];
}

/**
 * Resolve the element under a pointer. `localX/localY` are chart-local CSS
 * pixels (already divided by the zoom factor). Returns null when the point
 * is outside the chart or on the bare chart area.
 */
export function resolveChartElementAt(
  elements: readonly ChartElement[],
  localX: number,
  localY: number,
): ChartElement | null {
  const hit = hitTestChartElement(elements, { x: localX, y: localY });
  return hit && hit.role !== "chartArea" ? hit : null;
}
