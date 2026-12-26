import type { ChartSeriesModel } from "@/ooxml/word/nativeChartModel.js";
import { categoryLabels, categoryTexts } from "./categories.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed, linearScale } from "./scales.js";
import { addCategories, addSeriesLegend, pushLabel } from "./scene.js";
import type { ChartLayoutResult } from "./types.js";

/**
 * Stock price-component roles. Named series ("Open", "High", "Low", "Close")
 * win over the positional fallback (HLC: High, Low, Close; OHLC: Open, High,
 * Low, Close).
 */
function stockRoles(series: ChartSeriesModel[]):
  | {
      high: ChartSeriesModel;
      low: ChartSeriesModel;
      close: ChartSeriesModel;
      open?: ChartSeriesModel;
    }
  | undefined {
  if (series.length !== 3 && series.length !== 4) return undefined;
  const byRole = new Map<string, ChartSeriesModel>();
  for (const item of series) {
    const role = item.name
      ?.trim()
      .toLowerCase()
      .match(/\b(open|high|low|close)\b/)?.[1];
    if (role && !byRole.has(role)) byRole.set(role, item);
  }
  const namesComplete =
    byRole.has("high") &&
    byRole.has("low") &&
    byRole.has("close") &&
    (series.length === 3 || byRole.has("open"));
  if (namesComplete) {
    return {
      open: byRole.get("open"),
      high: byRole.get("high")!,
      low: byRole.get("low")!,
      close: byRole.get("close")!,
    };
  }
  if (series.length === 3) {
    return { high: series[0]!, low: series[1]!, close: series[2]! };
  }
  return {
    open: series[0]!,
    high: series[1]!,
    low: series[2]!,
    close: series[3]!,
  };
}

/** Stock: high-low wicks, close ticks or open-close candlestick bodies. */
export function layoutStock({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  const roles = stockRoles(model.series);
  if (!roles) return unsupported("stock-needs-three-or-four-series");
  const dataFor = (series: ChartSeriesModel): Map<number, number | null> =>
    indexed(series.values);
  const high = dataFor(roles.high);
  const low = dataFor(roles.low);
  const close = dataFor(roles.close);
  const open = roles.open ? dataFor(roles.open) : undefined;
  const values: number[] = [];
  for (const data of [high, low, close, open]) {
    if (!data) continue;
    for (const value of data.values()) if (finite(value)) values.push(value);
  }
  if (!values.length) return unsupported("empty-stock-data");
  const scale = linearScale(
    values,
    false,
    scene.plot,
    false,
    model.valueAxisScale,
  );
  if (!scale) return unsupported("invalid-stock-scale");
  scene.ticks = scale.ticks;
  const slot = scene.plot.width / count;
  const centers = Array.from(
    { length: count },
    (_, index) => scene.plot.x + (index + 0.5) * slot,
  );
  const labels = categoryLabels(
    model.series.find((series) => series.categories)?.categories,
  );
  addCategories(scene, categoryTexts(labels, count), centers);
  addSeriesLegend(scene, model);
  const config = model.stock ?? {
    kind: model.series.length === 4 ? ("ohlc" as const) : ("hlc" as const),
    hiLowLines: true,
    upDownBars: model.series.length === 4,
  };
  const bodyWidth = slot * 0.6;
  const tickWidth = Math.min(6, slot * 0.2);
  for (let index = 0; index < count; index += 1) {
    const h = high.get(index);
    const l = low.get(index);
    const c = close.get(index);
    if (!finite(h) || !finite(l) || !finite(c)) continue;
    const x = centers[index]!;
    if (config.hiLowLines) {
      scene.primitives.push({
        kind: "line",
        from: { x, y: scale.position(h) },
        to: { x, y: scale.position(l) },
        series: roles.high.index,
      });
    }
    const closeY = scale.position(c);
    if (config.kind === "hlc") {
      scene.primitives.push({
        kind: "line",
        from: { x: x - tickWidth, y: closeY },
        to: { x: x + tickWidth, y: closeY },
        series: roles.close.index,
      });
    } else if (config.upDownBars && open) {
      const o = open.get(index);
      if (!finite(o)) continue;
      const openY = scale.position(o);
      const top = Math.min(openY, closeY);
      const height = Math.max(1, Math.abs(openY - closeY));
      scene.primitives.push({
        kind: "rect",
        box: { x: x - bodyWidth / 2, y: top, width: bodyWidth, height },
        series: roles.close.index,
        point: index,
      });
    }
    pushLabel(
      scene,
      model,
      roles.close.index,
      index,
      c,
      x,
      closeY,
      model.dataLabels?.position ?? "t",
    );
  }
  return { kind: "scene", scene };
}
