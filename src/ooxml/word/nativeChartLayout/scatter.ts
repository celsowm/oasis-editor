import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed, linearScale } from "./scales.js";
import { addSeriesLegend, pushLabel } from "./scene.js";
import { seriesPrimitiveStyle } from "./seriesStyle.js";
import type { ChartLayoutResult, ChartXY } from "./types.js";

/** Scatter and bubble: numeric x/y axes with line, marker or smooth styles. */
export function layoutScatter({
  model,
  scene,
  count,
  plot,
  isBubble,
}: ChartLayoutContext): ChartLayoutResult {
  const xValues: number[] = [];
  const yValues: number[] = [];
  for (const series of model.series) {
    const xs = series.xValues ? indexed(series.xValues) : undefined;
    const ys = indexed(series.values);
    for (let index = 0; index < count; index += 1) {
      const x = xs ? xs.get(index) : index + 1;
      const y = ys.get(index);
      if (finite(x) && finite(y)) {
        xValues.push(x);
        yValues.push(y);
      }
    }
  }
  if (!xValues.length) return unsupported("empty-scatter-data");
  const xScale = linearScale(xValues, true, plot, false);
  const yScale = linearScale(yValues, false, plot, false, model.valueAxisScale);
  if (!xScale || !yScale) return unsupported("invalid-scatter-scale");
  scene.ticks = yScale.ticks;
  scene.xTicks = xScale.ticks;
  addSeriesLegend(scene, model);
  const style = isBubble ? "marker" : (model.scatterStyle ?? "lineMarker");
  const drawLine = style !== "marker";
  const drawMarker = style !== "line" && style !== "smooth";
  // Bubble area is proportional to its size; the largest bubble gets a
  // provisional radius of a ninth of the plot's short side.
  let maxSize = 0;
  if (isBubble) {
    for (const series of model.series) {
      for (const point of series.bubbleSizes?.points ?? []) {
        if (finite(point.value) && point.value > maxSize) maxSize = point.value;
      }
    }
    if (!(maxSize > 0)) return unsupported("empty-bubble-sizes");
  }
  const maxRadius = Math.min(plot.width, plot.height) / 9;
  for (const series of model.series) {
    const xs = series.xValues ? indexed(series.xValues) : undefined;
    const ys = indexed(series.values);
    const sizes = isBubble ? indexed(series.bubbleSizes) : undefined;
    let previous: ChartXY | undefined;
    for (let index = 0; index < count; index += 1) {
      const x = xs ? xs.get(index) : index + 1;
      const y = ys.get(index);
      if (!finite(x) || !finite(y)) {
        previous = undefined;
        continue;
      }
      const current = { x: xScale.position(x), y: yScale.position(y) };
      if (drawLine && previous) {
        scene.primitives.push({
          kind: "line",
          from: previous,
          to: current,
          series: series.index,
          ...seriesPrimitiveStyle(series),
        });
      }
      let radius = 3;
      if (sizes) {
        const size = sizes.get(index);
        if (!finite(size) || size <= 0) {
          previous = undefined;
          continue;
        }
        radius = maxRadius * Math.sqrt(size / maxSize);
      }
      if (drawMarker) {
        scene.primitives.push({
          kind: "marker",
          center: current,
          radius,
          series: series.index,
          point: index,
          ...seriesPrimitiveStyle(series, index),
        });
      }
      pushLabel(
        scene,
        model,
        series.index,
        index,
        y,
        current.x,
        current.y,
        model.dataLabels?.position ?? "t",
      );
      previous = current;
    }
  }
  return { kind: "scene", scene };
}
