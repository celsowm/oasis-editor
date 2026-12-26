import {
  categoryCenters,
  categoryLabels,
  categoryTexts,
} from "./categories.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed } from "./scales.js";
import {
  addCategories,
  addSeriesLegend,
  boxLabelAnchor,
  pushLabel,
} from "./scene.js";
import type { ChartLayoutResult } from "./types.js";

/** Funnel (chartEx, import-only): centered bars in data-row order. */
export function layoutFunnel({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("funnel-needs-one-series");
  }
  const series = model.series[0]!;
  const data = indexed(series.values);
  const items: Array<{ index: number; value: number }> = [];
  for (let index = 0; index < count; index += 1) {
    const value = data.get(index);
    if (!finite(value)) continue;
    if (value < 0) return unsupported("funnel-negative-value");
    items.push({ index, value });
  }
  if (!items.length) return unsupported("empty-funnel-data");
  const max = Math.max(...items.map((item) => item.value));
  if (!(max > 0)) return unsupported("empty-funnel-data");
  const categories = categoryLabels(series.categories);
  const centers = categoryCenters(
    model,
    count,
    scene.plot.y,
    scene.plot.height,
  );
  addCategories(scene, categoryTexts(categories, count), centers);
  addSeriesLegend(scene, model);
  const slot = scene.plot.height / count;
  const barHeight = slot * 0.86;
  const centerX = scene.plot.x + scene.plot.width / 2;
  for (const item of items) {
    const width = (item.value / max) * scene.plot.width;
    const centerY = centers[item.index]!;
    const box = {
      x: centerX - width / 2,
      y: centerY - barHeight / 2,
      width,
      height: barHeight,
    };
    scene.primitives.push({
      kind: "rect",
      series: series.index,
      point: item.index,
      box,
    });
    if (model.dataLabels?.showValue) {
      const position = model.dataLabels.position ?? "ctr";
      const anchor = boxLabelAnchor(box, position);
      pushLabel(
        scene,
        model,
        series.index,
        item.index,
        item.value,
        anchor.x,
        anchor.y,
        position,
        position === "ctr",
      );
    }
  }
  return { kind: "scene", scene };
}
