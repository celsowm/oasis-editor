import { formatChartNumber } from "../nativeChartNumberFormat.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed } from "./scales.js";
import type { ChartBox, ChartLayoutResult } from "./types.js";

interface Tile {
  name: string;
  weight: number;
  point: number;
  children: Map<string, Tile>;
}

/** Split along the long side, keeping each partition as close to half the weight as possible. */
function partition(
  tiles: Tile[],
  box: ChartBox,
  visit: (tile: Tile, box: ChartBox) => void,
): void {
  if (tiles.length === 1) {
    visit(tiles[0]!, box);
    return;
  }
  const total = tiles.reduce((sum, tile) => sum + tile.weight, 0);
  let split = 1;
  let weight = tiles[0]!.weight;
  while (split < tiles.length - 1) {
    const next = tiles[split]!.weight;
    if (weight + next / 2 >= total / 2) break;
    weight += next;
    split++;
  }
  const fraction = weight / total;
  const horizontal = box.width >= box.height;
  const length = (horizontal ? box.width : box.height) * fraction;
  const first = horizontal
    ? { ...box, width: length }
    : { ...box, height: length };
  const second = horizontal
    ? { ...box, x: box.x + length, width: box.width - length }
    : { ...box, y: box.y + length, height: box.height - length };
  partition(tiles.slice(0, split), first, visit);
  partition(tiles.slice(split), second, visit);
}

function sortedChildren(parent: Tile): Tile[] {
  return [...parent.children.values()].sort((a, b) => b.weight - a.weight);
}

export function layoutTreemap({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  const { treemap } = model;
  const series = model.series[0]!;
  if (
    !treemap ||
    model.series.length !== 1 ||
    !series.categories ||
    treemap.parents.length > 7
  ) {
    return unsupported("invalid-treemap-series");
  }
  const names = indexed(series.categories);
  const values = indexed(series.values);
  const parents = treemap.parents.map(indexed).reverse();
  const path = parents.map(() => "");
  const root: Tile = { name: "", weight: 0, point: -1, children: new Map() };
  for (let point = 0; point < count; point++) {
    // Sparse parent levels store a new label only at the start of a group.
    for (const [level, labels] of parents.entries()) {
      const label = labels.get(point);
      if (label) path[level] = label;
    }
    const value = values.get(point);
    if (value == null || value === 0) continue;
    if (!finite(value) || value < 0) return unsupported("invalid-treemap-size");
    const name = names.get(point);
    if (!name || path.includes(""))
      return unsupported("missing-treemap-category");
    let parent = root;
    for (const group of path) {
      let tile = parent.children.get(group);
      if (!tile) {
        tile = { name: group, weight: 0, point, children: new Map() };
        parent.children.set(group, tile);
      }
      tile.weight += value;
      parent = tile;
    }
    parent.children.set(String(point), {
      name,
      weight: value,
      point,
      children: new Map(),
    });
    root.weight += value;
  }
  if (!root.weight || !finite(root.weight))
    return unsupported("empty-treemap-data");

  const labels: NonNullable<typeof scene.tileLabels> = [];
  scene.tileLabels = labels;
  const paint = (
    tile: Tile,
    box: ChartBox,
    paletteIndex: number,
    labelTop: number,
  ): void => {
    if (box.width <= 0 || box.height <= 0) return;
    const top = Math.max(box.y, labelTop);
    const bottom = box.y + box.height;
    if (tile.children.size) {
      const show = treemap.parentLabels !== "none" && bottom - top >= 36;
      const banner = show && treemap.parentLabels === "banner";
      if (show) {
        labels.push({
          text: tile.name,
          box: { ...box, y: top, height: 18 },
          inside: !banner,
        });
      }
      const content = banner
        ? { ...box, y: box.y + 18, height: box.height - 18 }
        : box;
      partition(sortedChildren(tile), content, (child, bounds) =>
        paint(child, bounds, paletteIndex, show ? top + 18 : top),
      );
      return;
    }
    scene.primitives.push({
      kind: "rect",
      series: series.index,
      point: tile.point,
      paletteIndex,
      box,
      strokeColor: "#ffffff",
      strokeWidth: 1,
    });
    const text = [];
    if (treemap.showCategory) text.push(tile.name);
    if (model.dataLabels?.showValue) {
      text.push(
        formatChartNumber(
          tile.weight,
          model.dataLabels.formatCode ?? model.numberFormat,
        ),
      );
    }
    if (text.length && box.width > 8 && bottom - top > 8) {
      labels.push({
        text: text.join(" "),
        point: tile.point,
        inside: true,
        box: {
          x: box.x + 4,
          y: top + 4,
          width: box.width - 8,
          height: bottom - top - 8,
        },
      });
    }
  };
  if (model.legendPosition) {
    scene.legend = [...root.children.values()].map((tile) => ({
      series: series.index,
      point: tile.point,
      text: tile.name,
    }));
  }
  partition(sortedChildren(root), scene.plot, (tile, box) =>
    paint(tile, box, tile.point, box.y),
  );
  return { kind: "scene", scene };
}
