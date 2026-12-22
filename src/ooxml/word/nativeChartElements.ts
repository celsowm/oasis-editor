import type {
  ChartBox,
  ChartPrimitive,
  ChartXY,
} from "@/ooxml/word/nativeChartLayout.js";
import type { DecoratedChartScene } from "@/ooxml/word/nativeChartDecorations.js";

/**
 * Semantic chart elements derived from the same decorated scene the Canvas
 * and PDF painters consume (OX-021 T). Selection state is transient UI state:
 * nothing here is serialized into the document.
 */
export type ChartElementRole =
  | "chartArea"
  | "plotArea"
  | "title"
  | "legend"
  | "legendEntry"
  | "categoryAxis"
  | "valueAxis"
  | "series"
  | "dataPoint"
  | "dataLabel"
  | "gridline";

export interface ChartElement {
  /** Stable id derived from role and series/point indices, never from order. */
  id: string;
  role: ChartElementRole;
  bounds: ChartBox;
  series?: number;
  point?: number;
  /** Higher paints on top and wins hit testing. */
  z: number;
  /** Precise hit region for non-rectangular marks. */
  hit?: (p: ChartXY) => boolean;
}

const Z: Record<ChartElementRole, number> = {
  chartArea: 0,
  plotArea: 1,
  gridline: 2,
  categoryAxis: 3,
  valueAxis: 3,
  series: 4,
  dataPoint: 5,
  title: 6,
  legend: 6,
  legendEntry: 7,
  dataLabel: 8,
};

export function chartElementId(
  role: ChartElementRole,
  series?: number,
  point?: number,
): string {
  return [role, series, point].filter((v) => v !== undefined).join(":");
}

function inBox(box: ChartBox, p: ChartXY, slop = 0): boolean {
  return (
    p.x >= box.x - slop &&
    p.x <= box.x + box.width + slop &&
    p.y >= box.y - slop &&
    p.y <= box.y + box.height + slop
  );
}

function union(a: ChartBox | undefined, b: ChartBox): ChartBox {
  if (!a) return { ...b };
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

function distToSegment(p: ChartXY, a: ChartXY, b: ChartXY): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t =
    len2 === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function pointInPolygon(p: ChartXY, pts: readonly ChartXY[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i, i += 1) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside;
  }
  return inside;
}

function primitiveElement(prim: ChartPrimitive): ChartElement | null {
  const slop = 3;
  switch (prim.kind) {
    case "rect":
      return {
        id: chartElementId("dataPoint", prim.series, prim.point),
        role: "dataPoint",
        bounds: prim.box,
        series: prim.series,
        point: prim.point,
        z: Z.dataPoint,
        hit: (p): boolean => inBox(prim.box, p),
      };
    case "marker": {
      const r = prim.radius + slop;
      return {
        id: chartElementId("dataPoint", prim.series, prim.point),
        role: "dataPoint",
        bounds: {
          x: prim.center.x - r,
          y: prim.center.y - r,
          width: r * 2,
          height: r * 2,
        },
        series: prim.series,
        point: prim.point,
        z: Z.dataPoint,
        hit: (p): boolean =>
          Math.hypot(p.x - prim.center.x, p.y - prim.center.y) <= r,
      };
    }
    case "sector": {
      const r = prim.radius;
      return {
        id: chartElementId("dataPoint", prim.series, prim.point),
        role: "dataPoint",
        bounds: {
          x: prim.center.x - r,
          y: prim.center.y - r,
          width: r * 2,
          height: r * 2,
        },
        series: prim.series,
        point: prim.point,
        z: Z.dataPoint,
        hit: (p): boolean => {
          const d = Math.hypot(p.x - prim.center.x, p.y - prim.center.y);
          if (d > r || d < prim.innerRadius) return false;
          const TAU = Math.PI * 2;
          const norm = (a: number): number => ((a % TAU) + TAU) % TAU;
          const a = norm(Math.atan2(p.y - prim.center.y, p.x - prim.center.x));
          const start = norm(prim.startAngle);
          const span = Math.min(
            TAU,
            Math.max(0, prim.endAngle - prim.startAngle),
          );
          return span >= TAU - 1e-9 || norm(a - start) <= span;
        },
      };
    }
    default:
      return null;
  }
}

/** Enumerate every selectable element of one scene, in stable id order. */
export function collectChartElements(
  scene: DecoratedChartScene,
): ChartElement[] {
  const out: ChartElement[] = [];
  const add = (e: ChartElement): void => {
    out.push(e);
  };
  add({
    id: chartElementId("chartArea"),
    role: "chartArea",
    bounds: scene.bounds,
    z: Z.chartArea,
  });
  if (scene.orientation !== "radial" || scene.plot.width > 0) {
    add({
      id: chartElementId("plotArea"),
      role: "plotArea",
      bounds: scene.plot,
      z: Z.plotArea,
    });
  }
  const seriesBounds = new Map<number, ChartBox>();
  for (const prim of scene.primitives) {
    const el = primitiveElement(prim);
    if (el) {
      add(el);
      seriesBounds.set(
        el.series!,
        union(seriesBounds.get(el.series!), el.bounds),
      );
    } else if (prim.kind === "line" || prim.kind === "polygon") {
      const pts = prim.kind === "line" ? [prim.from, prim.to] : prim.points;
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const bounds = {
        x: Math.min(...xs),
        y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      };
      seriesBounds.set(
        prim.series,
        union(seriesBounds.get(prim.series), bounds),
      );
      add({
        id: `${chartElementId("series", prim.series)}:${out.length}`,
        role: "series",
        bounds,
        series: prim.series,
        z: Z.series,
        hit:
          prim.kind === "line"
            ? (p): boolean => distToSegment(p, prim.from, prim.to) <= 4
            : (p): boolean => pointInPolygon(p, prim.points),
      });
    }
  }
  for (const run of scene.textRuns) {
    const role: ChartElementRole | null =
      run.role === "title"
        ? "title"
        : run.role === "dataLabel"
          ? "dataLabel"
          : run.role === "category"
            ? "categoryAxis"
            : run.role === "tick"
              ? "valueAxis"
              : null;
    if (!role) continue;
    add({
      id: `${chartElementId(role, run.series, run.point)}:${out.length}`,
      role,
      bounds: run.box,
      ...(run.series !== undefined ? { series: run.series } : {}),
      ...(run.point !== undefined ? { point: run.point } : {}),
      z: Z[role],
    });
  }
  for (const key of scene.legendKeys) {
    add({
      id: chartElementId("legendEntry", key.series, key.point),
      role: "legendEntry",
      bounds: key.box,
      series: key.series,
      ...(key.point !== undefined ? { point: key.point } : {}),
      z: Z.legendEntry,
    });
  }
  for (const rule of scene.rules) {
    if (rule.kind !== "grid") continue;
    const minX = Math.min(rule.from.x, rule.to.x);
    const minY = Math.min(rule.from.y, rule.to.y);
    add({
      id: `gridline:${out.length}`,
      role: "gridline",
      bounds: {
        x: minX,
        y: minY,
        width: Math.abs(rule.to.x - rule.from.x),
        height: Math.abs(rule.to.y - rule.from.y),
      },
      z: Z.gridline,
      hit: (p): boolean => distToSegment(p, rule.from, rule.to) <= 3,
    });
  }
  return out;
}

/** Topmost element under the point (scene coordinates), or null. */
export function hitTestChartElement(
  elements: readonly ChartElement[],
  p: ChartXY,
): ChartElement | null {
  let best: ChartElement | null = null;
  for (const el of elements) {
    const hit = el.hit ? el.hit(p) : inBox(el.bounds, p);
    if (!hit) continue;
    if (!best || el.z >= best.z) best = el;
  }
  return best;
}

/**
 * Selection walk: first click on a chart selects the object, later clicks
 * select the element under the pointer, Escape returns to the object.
 */
export type ChartSelectionState =
  | { level: "text" }
  | { level: "object" }
  | { level: "element"; elementId: string };

export function nextChartSelection(
  current: ChartSelectionState,
  action: { type: "click"; element: ChartElement | null } | { type: "escape" },
): ChartSelectionState {
  if (action.type === "escape") {
    return current.level === "element"
      ? { level: "object" }
      : current.level === "object"
        ? { level: "text" }
        : current;
  }
  if (current.level === "text") return { level: "object" };
  const el = action.element;
  if (!el || el.role === "chartArea") return { level: "object" };
  return { level: "element", elementId: el.id };
}
