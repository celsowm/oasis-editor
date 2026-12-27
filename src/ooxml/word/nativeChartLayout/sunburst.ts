import { formatChartNumber } from "../nativeChartNumberFormat.js";
import type { ChartLayoutContext } from "./familyTypes.js";
import { unsupported } from "./result.js";
import { finite, indexed, TAU } from "./scales.js";
import type { ChartBox, ChartLayoutResult, ChartXY } from "./types.js";

interface RingNode {
  name: string;
  weight: number;
  ownWeight: number;
  point: number;
  children: Map<string, RingNode>;
}

function ambiguousHierarchy(node: RingNode): boolean {
  if (node.ownWeight > 0 && node.children.size > 0) return true;
  for (const child of node.children.values()) {
    if (ambiguousHierarchy(child)) return true;
  }
  return false;
}

function ringDepth(node: RingNode, depth: number, current: number): number {
  if (!node.children.size) return Math.max(current, depth + 1);
  let deepest = current;
  for (const child of node.children.values()) {
    deepest = ringDepth(child, depth + 1, deepest);
  }
  return deepest;
}

export function layoutSunburst({
  model,
  scene,
  count,
}: ChartLayoutContext): ChartLayoutResult {
  const { sunburst } = model;
  const series = model.series[0]!;
  if (
    !sunburst ||
    model.series.length !== 1 ||
    !series.categories ||
    sunburst.parents.length > 7
  ) {
    return unsupported("invalid-sunburst-series");
  }
  const names = indexed(series.categories);
  const values = indexed(series.values);
  const parents = sunburst.parents.map(indexed).reverse();
  const path = parents.map(() => "");
  const root: RingNode = {
    name: "",
    weight: 0,
    ownWeight: 0,
    point: -1,
    children: new Map(),
  };
  for (let point = 0; point < count; point++) {
    // Sparse parent levels store a new label only at the start of a group.
    for (const [level, labels] of parents.entries()) {
      const label = labels.get(point);
      if (label) path[level] = label;
    }
    const value = values.get(point);
    if (value == null || value === 0) continue;
    if (!finite(value) || value < 0)
      return unsupported("invalid-sunburst-size");
    const leaf = names.get(point);
    // A missing deeper level terminates the hierarchy at its deepest parent.
    const segments = [...path, leaf].filter((segment): segment is string =>
      Boolean(segment),
    );
    if (!segments.length) return unsupported("missing-sunburst-category");
    let node = root;
    for (const segment of segments) {
      let child = node.children.get(segment);
      if (!child) {
        child = {
          name: segment,
          weight: 0,
          ownWeight: 0,
          point,
          children: new Map(),
        };
        node.children.set(segment, child);
      }
      child.weight += value;
      node = child;
    }
    node.ownWeight += value;
    root.weight += value;
  }
  if (!root.weight || !finite(root.weight)) {
    return unsupported("empty-sunburst-data");
  }
  if (ambiguousHierarchy(root)) {
    return unsupported("ambiguous-sunburst-hierarchy");
  }

  let ringCount = 1;
  for (const child of root.children.values()) {
    ringCount = ringDepth(child, 0, ringCount);
  }
  const center: ChartXY = {
    x: scene.plot.x + scene.plot.width / 2,
    y: scene.plot.y + scene.plot.height / 2,
  };
  const radius = Math.min(scene.plot.width, scene.plot.height) / 2;
  const ringWidth = radius / ringCount;
  const labels: NonNullable<typeof scene.tileLabels> = [];
  scene.tileLabels = labels;

  const paint = (
    node: RingNode,
    depth: number,
    startAngle: number,
    endAngle: number,
    paletteIndex: number,
  ): void => {
    const innerRadius = depth * ringWidth;
    const outerRadius = (depth + 1) * ringWidth;
    const spanAngle = endAngle - startAngle;
    if (spanAngle <= 0 || outerRadius <= innerRadius) return;
    scene.primitives.push({
      kind: "sector",
      center,
      radius: outerRadius,
      innerRadius,
      startAngle,
      endAngle,
      series: series.index,
      point: node.point,
      paletteIndex,
      strokeColor: "#ffffff",
      strokeWidth: 1,
    });

    const isLeaf = node.children.size === 0;
    const parts: string[] = [];
    if (sunburst.showCategory) parts.push(node.name);
    if (isLeaf && model.dataLabels?.showValue) {
      parts.push(
        formatChartNumber(
          node.weight,
          model.dataLabels.formatCode ?? model.numberFormat,
        ),
      );
    }
    const text = parts.join(" ").trim();
    if (text) {
      const mid = (startAngle + endAngle) / 2;
      const midRadius = (innerRadius + outerRadius) / 2;
      const chord = 2 * midRadius * Math.sin(Math.min(spanAngle, Math.PI) / 2);
      const width = Math.min(160, chord * 0.85);
      const height = Math.min(28, outerRadius - innerRadius - 4);
      if (width > 8 && height > 8) {
        const box: ChartBox = {
          x: center.x + Math.cos(mid) * midRadius - width / 2,
          y: center.y + Math.sin(mid) * midRadius - height / 2,
          width,
          height,
        };
        if (
          box.x >= 0 &&
          box.y >= 0 &&
          box.x + box.width <= scene.bounds.width &&
          box.y + box.height <= scene.bounds.height
        ) {
          labels.push({
            text,
            ...(isLeaf ? { point: node.point } : {}),
            inside: true,
            box,
          });
        }
      }
    }

    if (node.children.size) {
      const children = [...node.children.values()];
      let angle = startAngle;
      for (const [index, child] of children.entries()) {
        const next =
          index === children.length - 1
            ? endAngle
            : angle + spanAngle * (child.weight / node.weight);
        paint(child, depth + 1, angle, next, paletteIndex);
        angle = next;
      }
    }
  };

  if (model.legendPosition) {
    scene.legend = [...root.children.values()].map((node) => ({
      series: series.index,
      point: node.point,
      text: node.name,
    }));
  }
  const top = [...root.children.values()];
  let angle = -Math.PI / 2;
  for (const [index, node] of top.entries()) {
    const next =
      index === top.length - 1
        ? -Math.PI / 2 + TAU
        : angle + TAU * (node.weight / root.weight);
    paint(node, 0, angle, next, node.point);
    angle = next;
  }
  return { kind: "scene", scene };
}
