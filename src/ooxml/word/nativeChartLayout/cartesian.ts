import type { ChartLabelPosition } from "@/ooxml/word/nativeChartModel.js";
import { categoryCenters, categoryLabels } from "./categories.js";
import { linearFit } from "./cartesianSupport.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed, linearScale } from "./scales.js";
import {
  addCategories,
  addSeriesLegend,
  boxLabelAnchor,
  pushLabel,
} from "./scene.js";
import { seriesPrimitiveStyle } from "./seriesStyle.js";
import type { ChartLayoutResult, ChartXY } from "./types.js";

interface AreaRun {
  top: ChartXY[];
  bottom: ChartXY[];
  points: Array<{ index: number; raw: number }>;
}

export function layoutCartesian({
  model,
  scene,
  count,
  plot,
  horizontal,
}: ChartLayoutContext): ChartLayoutResult {
  const isBar = model.kind === "barChart";
  const isLine = model.kind === "lineChart";
  const stacked =
    model.grouping === "stacked" || model.grouping === "percentStacked";
  const percent = model.grouping === "percentStacked";
  const rawValues = model.series.map((series) => indexed(series.values));
  const shareTotals = new Map<number, number>();
  if (percent) {
    for (let index = 0; index < count; index += 1) {
      let total = 0;
      for (const [seriesPosition, data] of rawValues.entries()) {
        if (model.series[seriesPosition]!.plotAs === "line") continue;
        const value = data.get(index);
        if (finite(value)) total += Math.abs(value);
      }
      shareTotals.set(index, total);
    }
  }
  const plottedValues = model.series.map((series, seriesPosition) => {
    const raw = rawValues[seriesPosition]!;
    if (!percent || series.plotAs === "line") return raw;
    return new Map(
      Array.from(raw.entries()).map(([index, value]) => {
        if (!finite(value)) return [index, null] as const;
        const total = shareTotals.get(index) ?? 0;
        return [index, total > 0 ? value / total : 0] as const;
      }),
    );
  });

  const all: number[] = [];
  const secondaryValues: number[] = [];
  for (const [seriesPosition, data] of plottedValues.entries()) {
    const series = model.series[seriesPosition]!;
    // In a percent-stacked combo, a primary-axis line keeps raw values and
    // may extend past the 0..1 plot domain (clipped by the painter), just as
    // bar shares do not grow the axis around it.
    if (percent && series.plotAs === "line" && !series.secondary) continue;
    const target = series.secondary ? secondaryValues : all;
    for (const value of data.values()) if (finite(value)) target.push(value);
  }
  if (!all.length) return unsupported("empty-cartesian-data");
  if (percent) {
    // Percent shares always live within at least [-1, 1]; keep zero baseline.
    all.push(0, 1);
  }
  const scale = linearScale(all, horizontal, plot, true, model.valueAxisScale);
  if (!scale) return unsupported("invalid-cartesian-scale");
  scene.ticks = scale.ticks;
  const primaryPosition = scale.position;
  let secondaryPosition = primaryPosition;
  if (secondaryValues.length) {
    const secondary = linearScale(
      secondaryValues,
      horizontal,
      plot,
      true,
      model.secondaryAxis?.scale,
    );
    if (!secondary) return unsupported("invalid-secondary-scale");
    scene.secondaryTicks = secondary.ticks;
    secondaryPosition = secondary.position;
  }
  const positionOf = (series: {
    secondary?: true;
  }): ((value: number) => number) =>
    series.secondary ? secondaryPosition : primaryPosition;
  const position = primaryPosition;

  const slot = (horizontal ? plot.height : plot.width) / count;
  const categoryMaps = model.series.map((series) =>
    categoryLabels(series.categories),
  );
  const centers = categoryCenters(
    model,
    count,
    horizontal ? plot.y : plot.x,
    horizontal ? plot.height : plot.width,
  );
  const texts = Array.from({ length: count }, (_, index) => {
    const text = categoryMaps
      .map((categories) => categories.get(index))
      .find((item) => item != null);
    return text ?? String(index + 1);
  });
  addCategories(scene, texts, centers);
  addSeriesLegend(scene, model);

  // Combo charts draw plotAs="line" series over the columns; only the
  // column series share the slot, in their own order.
  const barOrdinal = new Map<number, number>();
  for (const [seriesPosition, item] of model.series.entries()) {
    if (item.plotAs !== "line") barOrdinal.set(seriesPosition, barOrdinal.size);
  }
  const barCount = Math.max(1, barOrdinal.size);
  const barWidth = stacked ? slot * 0.8 : (slot * 0.8) / barCount;
  const positiveStacks = new Map<number, number>();
  const negativeStacks = new Map<number, number>();
  const stackBase = model.series.map(() => new Map<number, number>());
  const stackEnd = model.series.map(() => new Map<number, number>());
  if (stacked) {
    for (const [seriesPosition, series] of model.series.entries()) {
      // Combo line series overlay the stack; they are not part of it.
      if (series.plotAs === "line") continue;
      const data = plottedValues[seriesPosition]!;
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (!finite(value)) continue;
        const stacks = value >= 0 ? positiveStacks : negativeStacks;
        const base = stacks.get(index) ?? 0;
        const end = base + value;
        stacks.set(index, end);
        stackBase[seriesPosition]!.set(index, base);
        stackEnd[seriesPosition]!.set(index, end);
      }
    }
  }

  for (const [seriesPosition, series] of model.series.entries()) {
    const data = plottedValues[seriesPosition]!;
    const raw = rawValues[seriesPosition]!;
    const baseFor = (index: number): number =>
      stacked ? (stackBase[seriesPosition]!.get(index) ?? 0) : 0;
    const endFor = (index: number, value: number): number =>
      stacked
        ? (stackEnd[seriesPosition]!.get(index) ?? baseFor(index) + value)
        : value;
    if (isBar && series.plotAs !== "line") {
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (!finite(value)) continue;
        const rawValue = raw.get(index);
        const center = (horizontal ? plot.y : plot.x) + (index + 0.5) * slot;
        const offset = stacked
          ? center - slot * 0.4
          : center -
            slot * 0.4 +
            (barOrdinal.get(seriesPosition) ?? 0) * barWidth;
        const base = baseFor(index);
        const end = endFor(index, value);
        const coordinateBase = position(base);
        const coordinateEnd = position(end);
        const box = horizontal
          ? {
              x: Math.min(coordinateBase, coordinateEnd),
              y: offset,
              width: Math.abs(coordinateEnd - coordinateBase),
              height: barWidth,
            }
          : {
              x: offset,
              y: Math.min(coordinateBase, coordinateEnd),
              width: barWidth,
              height: Math.abs(coordinateEnd - coordinateBase),
            };
        scene.primitives.push({
          kind: "rect",
          series: series.index,
          point: index,
          box,
          ...seriesPrimitiveStyle(series, index),
        });
        if (model.dataLabels?.showValue && finite(rawValue)) {
          const requested = model.dataLabels.position ?? "ctr";
          const labelPosition: ChartLabelPosition =
            model.dataLabels.position ?? (horizontal ? "r" : "t");
          const anchor = boxLabelAnchor(box, labelPosition, horizontal);
          pushLabel(
            scene,
            model,
            series.index,
            index,
            rawValue,
            anchor.x,
            anchor.y,
            labelPosition,
            requested === "ctr" && labelPosition === "ctr",
          );
        }
      }
      continue;
    }

    if (isLine || series.plotAs === "line") {
      let previous: ChartXY | undefined;
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (!finite(value)) {
          previous = undefined;
          continue;
        }
        const end = endFor(index, value);
        const valuePosition = positionOf(series)(end);
        const current = horizontal
          ? { x: valuePosition, y: centers[index]! }
          : { x: centers[index]!, y: valuePosition };
        if (previous) {
          scene.primitives.push({
            kind: "line",
            from: previous,
            to: current,
            series: series.index,
            ...seriesPrimitiveStyle(series),
          });
        }
        scene.primitives.push({
          kind: "marker",
          center: current,
          radius: Math.min(3, slot / 4),
          series: series.index,
          point: index,
          ...seriesPrimitiveStyle(series, index),
        });
        const rawValue = raw.get(index);
        if (finite(rawValue)) {
          pushLabel(
            scene,
            model,
            series.index,
            index,
            rawValue,
            current.x,
            current.y,
            model.dataLabels?.position ?? (horizontal ? "r" : "t"),
          );
        }
        previous = current;
      }
      continue;
    }

    // Area chart: contiguous filled bands between the series baseline and its
    // top edge; null points split bands instead of bridging across gaps.
    const runs: AreaRun[] = [];
    let run: AreaRun | undefined;
    for (let index = 0; index < count; index += 1) {
      const value = data.get(index);
      if (!finite(value)) {
        if (run) runs.push(run);
        run = undefined;
        continue;
      }
      const end = endFor(index, value);
      const x = (horizontal ? plot.y : plot.x) + (index + 0.5) * slot;
      const top = { x, y: position(end) };
      const bottom = { x, y: position(baseFor(index)) };
      if (!run) run = { top: [], bottom: [], points: [] };
      run.top.push(top);
      run.bottom.push(bottom);
      const rawValue = raw.get(index);
      if (finite(rawValue)) run.points.push({ index, raw: rawValue });
    }
    if (run) runs.push(run);
    for (const band of runs) {
      if (band.top.length < 2) continue;
      scene.primitives.push({
        kind: "polygon",
        series: series.index,
        points: [...band.top, ...[...band.bottom].reverse()],
        ...seriesPrimitiveStyle(series),
      });
      for (const point of band.points) {
        const topIndex = band.points.indexOf(point);
        const anchor = band.top[topIndex]!;
        pushLabel(
          scene,
          model,
          series.index,
          point.index,
          point.raw,
          anchor.x,
          anchor.y,
          model.dataLabels?.position ?? "t",
        );
      }
    }
  }
  if (!stacked && !horizontal && !percent) {
    for (const [seriesPosition, series] of model.series.entries()) {
      const bars = series.errorBars;
      if (bars && bars.value > 0 && Number.isFinite(bars.value)) {
        const data = rawValues[seriesPosition]!;
        const cap = Math.min(6, slot / 6);
        for (let index = 0; index < count; index += 1) {
          const value = data.get(index);
          if (!finite(value)) continue;
          const x =
            plot.x +
            (index + 0.5) * slot +
            (isBar && series.plotAs !== "line"
              ? ((barOrdinal.get(seriesPosition) ?? 0) - (barCount - 1) / 2) *
                barWidth
              : 0);
          const at = positionOf(series);
          const top = { x, y: at(value + bars.value) };
          const bottom = { x, y: at(value - bars.value) };
          scene.primitives.push(
            {
              kind: "line",
              from: top,
              to: bottom,
              series: series.index,
              ...seriesPrimitiveStyle(series),
            },
            {
              kind: "line",
              from: { x: x - cap, y: top.y },
              to: { x: x + cap, y: top.y },
              series: series.index,
              ...seriesPrimitiveStyle(series),
            },
            {
              kind: "line",
              from: { x: x - cap, y: bottom.y },
              to: { x: x + cap, y: bottom.y },
              series: series.index,
              ...seriesPrimitiveStyle(series),
            },
          );
        }
      }
      if (series.trendline?.kind !== "linear") continue;
      const data = rawValues[seriesPosition]!;
      const pts: { x: number; y: number }[] = [];
      for (let index = 0; index < count; index += 1) {
        const value = data.get(index);
        if (finite(value)) pts.push({ x: index, y: value });
      }
      const fit = linearFit(pts);
      if (!fit) continue;
      const at = (index: number): ChartXY => ({
        x: plot.x + (index + 0.5) * slot,
        y: positionOf(series)(fit.slope * index + fit.intercept),
      });
      scene.primitives.push({
        kind: "line",
        from: at(pts[0]!.x),
        to: at(pts[pts.length - 1]!.x),
        series: series.index,
        ...seriesPrimitiveStyle(series),
      });
    }
  }
  return { kind: "scene", scene };
}
