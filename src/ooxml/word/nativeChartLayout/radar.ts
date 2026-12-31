import { categoryLabels } from "./categories.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed, linearScale, TAU } from "./scales.js";
import { addSeriesLegend, pushLabel } from "./scene.js";
import { seriesPrimitiveStyle } from "./seriesStyle.js";
import type { ChartLayoutResult, ChartXY } from "./types.js";

/** Radar: categories on spokes, one closed polygon per series. */
export function layoutRadar({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  if (count < 3) return unsupported("radar-needs-three-categories");
  const values: number[] = [0];
  for (const series of model.series) {
    for (const point of series.values.points) {
      if (finite(point.value)) values.push(point.value);
    }
  }
  const unit = { x: 0, y: 0, width: 1, height: 1 };
  const scale = linearScale(values, true, unit, true, model.valueAxisScale);
  if (!scale) return unsupported("invalid-radar-scale");
  const center = {
    x: scene.plot.x + scene.plot.width / 2,
    y: scene.plot.y + scene.plot.height / 2,
  };
  // Leave a margin outside the outer ring for the category labels.
  const radius = (Math.min(scene.plot.width, scene.plot.height) / 2) * 0.72;
  const angle = (index: number): number => -Math.PI / 2 + (TAU * index) / count;
  const at = (value: number, index: number): ChartXY => {
    const f = Math.max(0, Math.min(1, scale.position(value)));
    return {
      x: center.x + Math.cos(angle(index)) * radius * f,
      y: center.y + Math.sin(angle(index)) * radius * f,
    };
  };
  const labels = categoryLabels(model.series[0]?.categories);
  const spokes = Array.from({ length: count }, (_, index) => ({
    index,
    angle: angle(index),
    end: {
      x: center.x + Math.cos(angle(index)) * radius,
      y: center.y + Math.sin(angle(index)) * radius,
    },
    text: labels.get(index) ?? String(index + 1),
  }));
  const rings = scale.ticks
    .filter((tick) => tick.position > 0)
    .map((tick) => ({
      value: tick.value,
      points: Array.from({ length: count }, (_, index) =>
        at(tick.value, index),
      ),
    }));
  scene.radar = { center, spokes, rings };
  scene.ticks = scale.ticks.map((tick) => ({
    value: tick.value,
    position: center.y - radius * tick.position,
  }));
  const filled = model.radarStyle === "filled";
  for (const series of model.series) {
    const data = indexed(series.values);
    const points: ChartXY[] = [];
    for (let index = 0; index < count; index += 1) {
      const value = data.get(index);
      if (!finite(value)) {
        points.length = 0;
        break;
      }
      points.push(at(value, index));
    }
    if (points.length < 3) continue;
    if (filled) {
      scene.primitives.push({
        kind: "polygon",
        points,
        series: series.index,
        ...seriesPrimitiveStyle(series),
      });
    }
    for (const [index, from] of points.entries()) {
      scene.primitives.push({
        kind: "line",
        from,
        to: points[(index + 1) % points.length]!,
        series: series.index,
        ...seriesPrimitiveStyle(series),
      });
      if (model.radarStyle === "marker") {
        scene.primitives.push({
          kind: "marker",
          center: from,
          radius: 3,
          series: series.index,
          point: index,
          ...seriesPrimitiveStyle(series, index),
        });
      }
      const raw = data.get(index);
      if (finite(raw)) {
        pushLabel(
          scene,
          model,
          series.index,
          index,
          raw,
          from.x,
          from.y,
          model.dataLabels?.position ?? "t",
        );
      }
    }
  }
  addSeriesLegend(scene, model);
  return { kind: "scene", scene };
}
