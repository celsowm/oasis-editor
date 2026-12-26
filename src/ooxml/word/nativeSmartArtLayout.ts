import type { SmartArtModel, SmartArtNode } from "./smartArtModel.js";
import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";

export interface SmartArtPoint {
  x: number;
  y: number;
}
export interface SmartArtBox extends SmartArtPoint {
  width: number;
  height: number;
}
export interface SmartArtLabel {
  text: string;
  x: number;
  baseline: number;
  size: number;
}
export interface SmartArtSceneNode {
  id: string;
  box: SmartArtBox;
  polygon: SmartArtPoint[];
  label: SmartArtLabel[];
}
export interface SmartArtScene {
  width: number;
  height: number;
  nodes: SmartArtSceneNode[];
  connectors: SmartArtPoint[][];
}

export const SMARTART_PAINT = {
  fill: "#4472c4",
  stroke: "#264478",
  text: "#ffffff",
} as const;

function measure(text: string, size: number): number {
  const provider = getFontMetricsProvider();
  return Array.from(text).reduce(
    (width, character) =>
      width +
      (provider.getAdvanceWidthPx(
        "Arial",
        false,
        false,
        character.codePointAt(0)!,
        size,
      ) ?? size * 0.6),
    0,
  );
}

function labels(text: string, box: SmartArtBox): SmartArtLabel[] {
  const size = Math.min(14, box.height / 2.4, box.width / 3);
  if (size < 4 || !text) return [];
  const available = box.width * 0.88;
  const step = size * 1.18;
  const maximum = Math.max(1, Math.floor((box.height * 0.86) / step));
  const lines: string[] = [];
  for (const paragraph of text.split(/\r\n|\r|\n/)) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      if (line && measure(line + " " + word, size) > available) {
        lines.push(line);
        line = "";
      }
      // Long unbreakable words still wrap inside the box.
      for (const character of Array.from((line ? " " : "") + word)) {
        if (line && measure(line + character, size) > available) {
          lines.push(line);
          line = "";
        }
        line += character;
      }
    }
    lines.push(line);
    if (lines.length > maximum) break;
  }
  const visible = lines.slice(0, maximum);
  if (lines.length > maximum) {
    let last = visible[visible.length - 1] ?? "";
    while (last && measure(last + "…", size) > available)
      last = Array.from(last).slice(0, -1).join("");
    visible[visible.length - 1] = last + "…";
  }
  return visible.map((line, index) => ({
    text: line,
    x: box.x + (box.width - measure(line, size)) / 2,
    baseline:
      box.y +
      (box.height - visible.length * step) / 2 +
      size * 0.87 +
      index * step,
    size,
  }));
}

function rectangle(box: SmartArtBox): SmartArtPoint[] {
  const { x, y, width: w, height: h } = box;
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

function center(box: SmartArtBox): SmartArtPoint {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Pure geometry shared by the Canvas and PDF paths. All coordinates are
 * local CSS pixels; this is a preview layout, not Word gallery emulation. */
export function layoutNativeSmartArt(
  model: SmartArtModel,
  width: number,
  height: number,
): SmartArtScene {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  )
    throw Error("Invalid SmartArt dimensions");
  const ordered: { node: SmartArtNode; depth: number }[] = [];
  const visited = new Set<string>();
  const walk = (id: string, depth: number): void => {
    if (visited.has(id)) return;
    const node = model.nodes.get(id);
    if (!node) return;
    visited.add(id);
    ordered.push({ node, depth });
    node.children.forEach((child) => walk(child, depth + 1));
  };
  model.roots.forEach((id) => walk(id, 0));
  if (visited.size !== model.nodes.size) throw Error("Invalid SmartArt tree");
  const scene: SmartArtScene = { width, height, nodes: [], connectors: [] };
  if (!ordered.length) return scene;
  const padding = Math.min(12, width * 0.04, height * 0.04);
  const innerW = width - 2 * padding;
  const innerH = height - 2 * padding;
  const n = ordered.length;
  const boxes = new Map<string, SmartArtSceneNode>();
  const add = (
    node: SmartArtNode,
    box: SmartArtBox,
    polygon = rectangle(box),
    labelBox = box,
  ): void => {
    const item = {
      id: node.id,
      box,
      polygon,
      label: labels(node.text ?? "", labelBox),
    };
    scene.nodes.push(item);
    boxes.set(node.id, item);
  };

  if (model.layout === "orgChart" || model.layout === "hierarchy") {
    const levels: SmartArtNode[][] = [];
    for (const { node, depth } of ordered) (levels[depth] ??= []).push(node);
    const rows = levels.length;
    const columns = Math.max(...levels.map((level) => level.length));
    const cellW = innerW / columns;
    const cellH = innerH / rows;
    const w = cellW * 0.84;
    const h = Math.min(cellH * 0.66, 64);
    levels.forEach((level, row) =>
      level.forEach((node, col) => {
        add(node, {
          x:
            padding +
            (innerW - level.length * cellW) / 2 +
            col * cellW +
            (cellW - w) / 2,
          y: padding + row * cellH + (cellH - h) / 2,
          width: w,
          height: h,
        });
      }),
    );
    for (const { node } of ordered) {
      const parent = node.parentId && boxes.get(node.parentId);
      const child = boxes.get(node.id)!;
      if (!parent) continue;
      const a = {
        x: center(parent.box).x,
        y: parent.box.y + parent.box.height,
      };
      const b = { x: center(child.box).x, y: child.box.y };
      const mid = (a.y + b.y) / 2;
      scene.connectors.push([a, { x: a.x, y: mid }, { x: b.x, y: mid }, b]);
    }
  } else if (
    (model.layout === "cycle" || model.layout === "relationship") &&
    n <= 12
  ) {
    const w = Math.min(innerW * 0.35, innerW / Math.max(2, n * 0.72));
    const h = Math.min(innerH * 0.25, innerH / Math.max(3, n * 0.68));
    const rx = n === 1 ? 0 : (innerW - w) / 2;
    const ry = n === 1 ? 0 : (innerH - h) / 2;
    ordered.forEach(({ node }, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
      add(node, {
        x: width / 2 + Math.cos(angle) * rx - w / 2,
        y: height / 2 + Math.sin(angle) * ry - h / 2,
        width: w,
        height: h,
      });
    });
    if (n > 1)
      scene.nodes.forEach((node, i) => {
        const next = scene.nodes[(i + 1) % n]!;
        scene.connectors.push([center(node.box), center(next.box)]);
      });
  } else if (model.layout === "pyramid") {
    const band = innerH / n;
    ordered.forEach(({ node }, i) => {
      const topW = innerW * (0.32 + (0.68 * i) / n);
      const bottomW = innerW * (0.32 + (0.68 * (i + 1)) / n);
      const y = padding + i * band;
      const h = band * 0.95;
      const box = { x: (width - bottomW) / 2, y, width: bottomW, height: h };
      add(
        node,
        box,
        [
          { x: (width - topW) / 2, y },
          { x: (width + topW) / 2, y },
          { x: (width + bottomW) / 2, y: y + h },
          { x: (width - bottomW) / 2, y: y + h },
        ],
        { x: (width - topW) / 2, y, width: topW, height: h },
      );
    });
  } else {
    const horizontal = model.layout === "process";
    const columns =
      model.layout === "list"
        ? 1
        : horizontal
          ? Math.min(n, Math.max(1, Math.floor(innerW / 80)))
          : Math.min(
              n,
              Math.max(1, Math.ceil(Math.sqrt((n * innerW) / innerH))),
            );
    const rows = Math.ceil(n / columns);
    const cellW = innerW / columns;
    const cellH = innerH / rows;
    const w = cellW * 0.86;
    const h = Math.min(cellH * 0.75, 68);
    ordered.forEach(({ node }, i) => {
      const row = Math.floor(i / columns);
      const col =
        horizontal && row % 2 ? columns - 1 - (i % columns) : i % columns;
      add(node, {
        x: padding + col * cellW + (cellW - w) / 2,
        y: padding + row * cellH + (cellH - h) / 2,
        width: w,
        height: h,
      });
    });
    if (horizontal)
      for (let i = 1; i < n; i++)
        scene.connectors.push([
          center(scene.nodes[i - 1]!.box),
          center(scene.nodes[i]!.box),
        ]);
  }
  return scene;
}

/** Hit exactly the filled polygon that the shared Canvas/PDF scene paints.
 * Reverse paint order resolves overlapping nodes; connectors and the empty
 * corners of trapezoids do not select a node. */
export function hitTestSmartArtNode(
  scene: SmartArtScene,
  point: SmartArtPoint,
): SmartArtSceneNode | undefined {
  if (
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x < 0 ||
    point.y < 0 ||
    point.x > scene.width ||
    point.y > scene.height
  )
    return undefined;
  const contains = (polygon: SmartArtPoint[]): boolean => {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
      const a = polygon[j]!,
        b = polygon[i]!;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const cross = (point.x - a.x) * dy - (point.y - a.y) * dx;
      const dot = (point.x - a.x) * dx + (point.y - a.y) * dy;
      const lengthSquared = dx * dx + dy * dy;
      if (
        lengthSquared > 0 &&
        Math.abs(cross) <= 1e-7 * Math.max(1, Math.sqrt(lengthSquared)) &&
        dot >= 0 &&
        dot <= lengthSquared
      )
        return true;
      if (
        a.y > point.y !== b.y > point.y &&
        point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
      )
        inside = !inside;
    }
    return inside;
  };
  for (let index = scene.nodes.length - 1; index >= 0; index--) {
    const node = scene.nodes[index]!;
    const b = node.box;
    if (
      point.x >= b.x &&
      point.x <= b.x + b.width &&
      point.y >= b.y &&
      point.y <= b.y + b.height &&
      contains(node.polygon)
    )
      return node;
  }
  return undefined;
}
