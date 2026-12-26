import { NATIVE_CHART_MAX_POINTS } from "@/ooxml/word/nativeChartModel.js";
import type { NativeChartModel } from "@/ooxml/word/nativeChartModel.js";
import type { ChartFamilyEntry, ChartLayoutContext } from "./familyTypes.js";
import { findChartFamily } from "./registry.js";
import { unsupported } from "./result.js";
import { extent, finite } from "./scales.js";
import { createChartScene } from "./scene.js";
import type { ChartBox, ChartLayoutResult } from "./types.js";

const MAX_CATEGORIES = 512;
const MAX_POINTS = 4096;

export interface ChartLayoutSetup {
  entry: ChartFamilyEntry;
  context: ChartLayoutContext;
}

export type ChartLayoutValidation =
  | { ok: true; setup: ChartLayoutSetup }
  | { ok: false; result: ChartLayoutResult };

function unsupportedValidation(reason: string): ChartLayoutValidation {
  return { ok: false, result: unsupported(reason) };
}

export function validateChartLayout(
  model: NativeChartModel,
  width: number,
  height: number,
  plotOverride?: ChartBox,
): ChartLayoutValidation {
  if (
    !finite(width) ||
    !finite(height) ||
    width < 120 ||
    height < 100 ||
    width > 4096 ||
    height > 4096
  ) {
    return unsupportedValidation("invalid-chart-bounds");
  }
  if (model.series.length === 0 || model.series.length > 128) {
    return unsupportedValidation("invalid-series-count");
  }
  const entry = findChartFamily(model.kind);
  if (!entry) {
    return unsupportedValidation("layout-family-not-supported");
  }
  const stacked =
    model.grouping === "stacked" || model.grouping === "percentStacked";
  if (entry.grouping === "forbidden" && model.grouping !== undefined) {
    return unsupportedValidation("layout-grouping-not-supported");
  }
  const groupingAllowed =
    model.grouping === undefined ||
    model.grouping === "clustered" ||
    model.grouping === "standard" ||
    (entry.grouping === "stacking" && stacked);
  if (!groupingAllowed) {
    return unsupportedValidation("layout-grouping-not-supported");
  }
  const count = Math.max(
    ...model.series.map((series) =>
      Math.max(
        extent(series.values),
        extent(series.categories),
        entry.usesXValues ? extent(series.xValues) : 0,
      ),
    ),
  );
  if (entry.emptyReason && count === 0) {
    return unsupportedValidation(entry.emptyReason);
  }
  const maxCount =
    entry.pointLimit === "categories"
      ? MAX_CATEGORIES
      : NATIVE_CHART_MAX_POINTS;
  const overLimit =
    !Number.isInteger(count) ||
    count < 1 ||
    count > maxCount ||
    (entry.pointLimit === "categories"
      ? count * model.series.length > MAX_POINTS
      : entry.pointLimit === "boxWhisker" &&
        count * model.series.length > NATIVE_CHART_MAX_POINTS);
  if (overLimit) {
    return unsupportedValidation("layout-point-limit");
  }

  const horizontal =
    entry.orientation === "horizontal" ||
    (entry.orientation === "axis" &&
      model.kind === "barChart" &&
      model.direction === "bar");
  const radial = entry.orientation === "radial";
  const top = model.title ? 32 : 12;
  const left = radial ? 12 : 48;
  const bottom = radial ? 12 : 28;
  const plot = plotOverride ?? {
    x: left,
    y: top,
    width: width - left - 12,
    height: height - top - bottom,
  };
  if (
    ![plot.x, plot.y, plot.width, plot.height].every(Number.isFinite) ||
    plot.x < 0 ||
    plot.y < 0 ||
    plot.width < 24 ||
    plot.height < 24 ||
    plot.x + plot.width > width ||
    plot.y + plot.height > height
  ) {
    return unsupportedValidation("invalid-plot-bounds");
  }
  const scene = createChartScene({
    width,
    height,
    plot,
    title: model.title,
    orientation: radial ? "radial" : horizontal ? "horizontal" : "vertical",
  });
  const context: ChartLayoutContext = {
    model,
    scene,
    count,
    plot,
    horizontal,
    isBubble: model.kind === "bubbleChart",
  };
  return { ok: true, setup: { entry, context } };
}
