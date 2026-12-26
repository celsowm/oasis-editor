import { categoryLabels } from "./categories.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import {
  cleanHistogramNumber,
  histogramColumns,
  type HistogramColumn,
} from "./histogram.js";
import { unsupported } from "./result.js";
import { finite, indexed, linearScale } from "./scales.js";
import {
  addCategories,
  addSeriesLegend,
  boxLabelAnchor,
  pushLabel,
} from "./scene.js";
import type { ChartLayoutResult, ChartXY } from "./types.js";

/** Pareto columns: largest first, equal columns keep their source order. */
function orderParetoColumns(
  columns: readonly HistogramColumn[],
): HistogramColumn[] {
  return columns
    .map((column, index) => ({ column, index }))
    .sort((a, b) => b.column.value - a.column.value || a.index - b.index)
    .map((entry) => entry.column);
}

/** Pareto (chartEx, import-only): sorted columns + cumulative-share line. */
export function layoutPareto({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("pareto-needs-one-series");
  }
  const series = model.series[0]!;
  const data = indexed(series.values);
  let columns: HistogramColumn[];
  if (model.pareto?.source === "bins") {
    const raw: (number | null)[] = [];
    for (let index = 0; index < count; index += 1) {
      raw.push(data.get(index) ?? null);
    }
    const built = histogramColumns(
      raw,
      model.histogram,
      series.values.formatCode,
    );
    if (built.kind !== "ok") return unsupported(built.reason);
    columns = orderParetoColumns(built.columns);
  } else {
    const categories = categoryLabels(series.categories);
    const sums = new Map<string, number>();
    for (let index = 0; index < count; index += 1) {
      const value = data.get(index);
      if (!finite(value)) continue;
      const label = categories.get(index) ?? "";
      sums.set(label, (sums.get(label) ?? 0) + value);
    }
    const aggregated: HistogramColumn[] = [];
    for (const [label, value] of sums) {
      if (!(value >= 0)) continue;
      aggregated.push({ label, value: cleanHistogramNumber(value) });
    }
    columns = orderParetoColumns(aggregated);
  }
  if (!columns.length) return unsupported("empty-pareto-data");
  let total = 0;
  for (const column of columns) total += column.value;
  if (!(total > 0)) return unsupported("empty-pareto-data");
  const primary = linearScale(
    columns.map((column) => column.value),
    false,
    scene.plot,
    true,
    model.valueAxisScale,
  );
  if (!primary) return unsupported("invalid-pareto-scale");
  const cumulative = linearScale(
    [0, 1],
    false,
    scene.plot,
    true,
    model.secondaryAxis?.scale,
  );
  if (!cumulative) return unsupported("invalid-pareto-percent-scale");
  scene.ticks = primary.ticks;
  if (model.secondaryAxis?.visible !== false) {
    scene.secondaryTicks = cumulative.ticks;
  }
  const plot = scene.plot;
  const clampY = (y: number): number =>
    Math.min(plot.y + plot.height, Math.max(plot.y, y));
  const slot = plot.width / columns.length;
  const centers = columns.map((_, index) => plot.x + (index + 0.5) * slot);
  addCategories(
    scene,
    columns.map((column) => column.label),
    centers,
  );
  addSeriesLegend(scene, model);
  const rawGap = model.pareto?.gapWidth ?? 1 / 3;
  const gap = Math.min(5, Math.max(0, rawGap));
  const barWidth = slot / (1 + gap);
  const baseline = clampY(primary.position(0));
  const points: ChartXY[] = [];
  let running = 0;
  for (const [index, column] of columns.entries()) {
    const top = clampY(primary.position(column.value));
    const box = {
      x: centers[index]! - barWidth / 2,
      y: Math.min(top, baseline),
      width: barWidth,
      height: Math.abs(baseline - top),
    };
    if (box.height > 1e-6) {
      scene.primitives.push({
        kind: "rect",
        series: series.index,
        point: index,
        box,
      });
    }
    if (model.dataLabels?.showValue) {
      const requested = model.dataLabels.position;
      const position = requested ?? "t";
      const anchor = boxLabelAnchor(box, position);
      pushLabel(
        scene,
        model,
        series.index,
        index,
        column.value,
        anchor.x,
        anchor.y,
        position,
        requested === "ctr",
      );
    }
    running += column.value;
    points.push({
      x: centers[index]!,
      y: clampY(cumulative.position(running / total)),
    });
  }
  const lineSeries = series.index + 1;
  for (let index = 1; index < points.length; index += 1) {
    scene.primitives.push({
      kind: "line",
      from: points[index - 1]!,
      to: points[index]!,
      series: lineSeries,
    });
  }
  return { kind: "scene", scene };
}
