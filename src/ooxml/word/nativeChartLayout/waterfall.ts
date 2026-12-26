import {
  categoryCenters,
  categoryLabels,
  categoryTexts,
} from "./categories.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed, linearScale } from "./scales.js";
import {
  addCategories,
  addSeriesLegend,
  boxLabelAnchor,
  pushLabel,
} from "./scene.js";
import type { ChartLayoutResult } from "./types.js";

/** Waterfall: subtotal bars reset at zero, deltas accumulate from running total. */
export function layoutWaterfall({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("waterfall-needs-one-series");
  }
  const series = model.series[0]!;
  const data = indexed(series.values);
  const subtotals = new Set(model.waterfall?.subtotals ?? []);
  if (
    [...subtotals].some(
      (index) => !Number.isInteger(index) || index < 0 || index >= count,
    )
  ) {
    return unsupported("invalid-waterfall-subtotal");
  }
  const bars: Array<{
    index: number;
    value: number;
    start: number;
    end: number;
  }> = [];
  const extentValues: number[] = [];
  let running = 0;
  for (let index = 0; index < count; index += 1) {
    const value = data.get(index);
    if (!finite(value)) continue;
    const subtotal = subtotals.has(index);
    const start = subtotal ? 0 : running;
    const end = subtotal ? value : running + value;
    running = end;
    bars.push({ index, value, start, end });
    extentValues.push(start, end);
  }
  if (!bars.length) return unsupported("empty-waterfall-data");
  const scale = linearScale(
    extentValues,
    false,
    scene.plot,
    true,
    model.valueAxisScale,
  );
  if (!scale) return unsupported("invalid-waterfall-scale");
  scene.ticks = scale.ticks;
  const categories = categoryLabels(series.categories);
  const centers = categoryCenters(model, count, scene.plot.x, scene.plot.width);
  addCategories(scene, categoryTexts(categories, count), centers);
  addSeriesLegend(scene, model);
  const slot = scene.plot.width / count;
  const barWidth = slot * 0.8;
  for (const bar of bars) {
    const centerX = scene.plot.x + (bar.index + 0.5) * slot;
    const startY = scale.position(bar.start);
    const endY = scale.position(bar.end);
    const box = {
      x: centerX - barWidth / 2,
      y: Math.min(startY, endY),
      width: barWidth,
      height: Math.abs(endY - startY),
    };
    scene.primitives.push({
      kind: "rect",
      series: series.index,
      point: bar.index,
      box,
    });
    if (model.dataLabels?.showValue) {
      const requested = model.dataLabels.position;
      const position = requested ?? (bar.end < bar.start ? "b" : "t");
      const anchor = boxLabelAnchor(box, position);
      pushLabel(
        scene,
        model,
        series.index,
        bar.index,
        bar.value,
        anchor.x,
        anchor.y,
        position,
        requested === "ctr",
      );
    }
  }
  return { kind: "scene", scene };
}
