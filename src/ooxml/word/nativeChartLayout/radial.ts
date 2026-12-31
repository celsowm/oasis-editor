import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed, TAU } from "./scales.js";
import { pushLabel } from "./scene.js";
import { seriesPrimitiveStyle } from "./seriesStyle.js";
import type { ChartLayoutResult } from "./types.js";

export function layoutRadial({
  model,
  scene,
}: ChartLayoutContext): ChartLayoutResult {
  if (model.series.length !== 1) {
    return unsupported("multiple-radial-series");
  }
  const series = model.series[0]!;
  const categories = indexed(series.categories);
  const values = series.values.points.filter((point) => finite(point.value));
  if (values.some((point) => point.value! < 0)) {
    return unsupported("negative-radial-values");
  }
  let max = 0;
  for (const point of values) max = Math.max(max, point.value!);
  if (max === 0) return unsupported("empty-radial-data");
  const positive = values.filter((point) => point.value! > 0);
  const total = positive.reduce((sum, point) => sum + point.value! / max, 0);
  const center = {
    x: scene.plot.x + scene.plot.width / 2,
    y: scene.plot.y + scene.plot.height / 2,
  };
  const radius = Math.min(scene.plot.width, scene.plot.height) / 2;
  const hole = (model.holeSize ?? 50) / 100;
  const startAngle =
    -Math.PI / 2 + ((model.firstSliceAngle ?? 0) * Math.PI) / 180;
  let angle = startAngle;
  for (const [i, point] of positive.entries()) {
    const endAngle =
      i === positive.length - 1
        ? startAngle + TAU
        : angle + (TAU * (point.value! / max)) / total;
    const innerRadius = model.kind === "doughnutChart" ? radius * hole : 0;
    scene.primitives.push({
      kind: "sector",
      center,
      radius,
      innerRadius,
      startAngle: angle,
      endAngle,
      series: series.index,
      point: point.index,
      ...seriesPrimitiveStyle(series, point.index),
    });
    if (model.dataLabels?.showValue) {
      const mid = (angle + endAngle) / 2;
      const labelRadius =
        innerRadius > 0 ? (innerRadius + radius) / 2 : radius * 0.65;
      pushLabel(
        scene,
        model,
        series.index,
        point.index,
        point.value!,
        center.x + Math.cos(mid) * labelRadius,
        center.y + Math.sin(mid) * labelRadius,
        model.dataLabels.position ?? "ctr",
        (model.dataLabels.position ?? "ctr") === "ctr",
      );
    }
    angle = endAngle;
  }
  if (model.legendPosition) {
    scene.legend = values.map((point) => ({
      series: series.index,
      point: point.index,
      text: categories.get(point.index) ?? String(point.index + 1),
    }));
  }
  return { kind: "scene", scene };
}
