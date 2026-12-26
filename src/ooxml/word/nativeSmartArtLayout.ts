import type { SmartArtModel } from "./smartArtTypes.js";
import { getFontMetricsProvider } from "@/text/fonts/FontMetricsProvider.js";
import {
  layoutSmartArtGeometry,
  type SmartArtBox,
  type SmartArtLabel,
  type SmartArtPoint,
  type SmartArtScene,
  type SmartArtSceneNode,
} from "./smartArtSceneGeometry.js";
export type {
  SmartArtBox,
  SmartArtLabel,
  SmartArtPoint,
  SmartArtScene,
  SmartArtSceneConnector,
  SmartArtSceneNode,
} from "./smartArtSceneGeometry.js";
export { SMARTART_PAINT } from "./smartArtSceneGeometry.js";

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

/** Attach font-aware preview labels without changing the geometry used by
 * the DOCX worker's persisted drawing cache. */
export function layoutNativeSmartArt(
  model: SmartArtModel,
  width: number,
  height: number,
): SmartArtScene {
  const scene = layoutSmartArtGeometry(model, width, height);
  for (const node of scene.nodes)
    node.label = labels(model.nodes.get(node.id)?.text ?? "", node.labelBox);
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
