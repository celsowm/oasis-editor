import type {
  ChartLabelPosition,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import { finite } from "./scales.js";
import type { ChartBox, ChartScene, ChartXY } from "./types.js";

export interface ChartSceneInit {
  width: number;
  height: number;
  plot: ChartBox;
  title?: string;
  orientation: ChartScene["orientation"];
}

export function createChartScene(init: ChartSceneInit): ChartScene {
  return {
    bounds: { x: 0, y: 0, width: init.width, height: init.height },
    plot: init.plot,
    ...(init.title ? { title: init.title } : {}),
    orientation: init.orientation,
    ticks: [],
    categories: [],
    legend: [],
    primitives: [],
    dataLabels: [],
  };
}

export function addSeriesLegend(
  scene: ChartScene,
  model: Pick<NativeChartModel, "legendPosition" | "series">,
): void {
  if (!model.legendPosition) return;
  scene.legend = model.series.map((series) => ({
    series: series.index,
    text: series.name ?? String(series.index + 1),
  }));
}

export function addCategories(
  scene: ChartScene,
  texts: readonly string[],
  positions: readonly number[],
): void {
  for (let index = 0; index < texts.length; index += 1) {
    scene.categories.push({
      index,
      text: texts[index]!,
      position: positions[index]!,
    });
  }
}

export function pushLabel(
  scene: ChartScene,
  model: Pick<NativeChartModel, "dataLabels">,
  series: number,
  point: number,
  value: number,
  x: number,
  y: number,
  position: ChartLabelPosition,
  inside = position === "ctr",
): void {
  if (!model.dataLabels?.showValue || !finite(value)) return;
  scene.dataLabels.push({
    series,
    point,
    value,
    x,
    y,
    position,
    ...(inside ? { inside: true } : {}),
  });
}

/**
 * Anchor a label beside a bar/column box. Horizontal bars keep the vertical
 * centre for `t`/`b` because the box height is the bar thickness.
 */
export function boxLabelAnchor(
  box: ChartBox,
  position: ChartLabelPosition,
  horizontal = false,
): ChartXY {
  let x = box.x + box.width / 2;
  let y = box.y + box.height / 2;
  if (position === "t") {
    if (!horizontal) y = box.y;
  } else if (position === "b") {
    if (!horizontal) y = box.y + box.height;
  } else if (position === "l") {
    x = box.x;
  } else if (position === "r") {
    x = box.x + box.width;
  }
  return { x, y };
}
