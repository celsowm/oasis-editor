import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorFreeformPath,
  EditorFreeformPathPoint,
  EditorShapeFreeform,
} from "@/core/model.js";
import { EMU_PER_PX, OOXML_ROTATION_UNITS } from "@/core/units.js";
import {
  DRAWINGML_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
} from "../xmlHelpers.js";

const MAX_PATHS = 256;
const MAX_POINTS = 5000;
const CURVE_STEPS = 8;

function numberValue(value: string | null | undefined): number | undefined {
  if (value === null || value === undefined || value.trim() === "")
    return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function coordinate(
  value: string | null,
  guides: ReadonlyMap<string, number>,
): number | undefined {
  const numeric = numberValue(value);
  if (numeric !== undefined) return numeric;
  return value ? guides.get(value.trim()) : undefined;
}

function readPoint(
  container: XmlElement,
  guides: ReadonlyMap<string, number>,
): EditorFreeformPathPoint | undefined {
  const pt = getFirstChildByTagNameNS(container, DRAWINGML_NS, "pt");
  if (!pt) return undefined;
  const x = coordinate(pt.getAttribute("x"), guides);
  const y = coordinate(pt.getAttribute("y"), guides);
  if (x === undefined || y === undefined) return undefined;
  return { x, y };
}

function cubicPoint(
  p0: EditorFreeformPathPoint,
  p1: EditorFreeformPathPoint,
  p2: EditorFreeformPathPoint,
  p3: EditorFreeformPathPoint,
  t: number,
): EditorFreeformPathPoint {
  const u = 1 - t;
  return {
    x:
      u * u * u * p0.x +
      3 * u * u * t * p1.x +
      3 * u * t * t * p2.x +
      t * t * t * p3.x,
    y:
      u * u * u * p0.y +
      3 * u * u * t * p1.y +
      3 * u * t * t * p2.y +
      t * t * t * p3.y,
  };
}

function quadraticPoint(
  p0: EditorFreeformPathPoint,
  p1: EditorFreeformPathPoint,
  p2: EditorFreeformPathPoint,
  t: number,
): EditorFreeformPathPoint {
  const u = 1 - t;
  return {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
  };
}

export function parseCustomGeometry(
  custGeom: XmlElement,
  widthPx: number,
  heightPx: number,
): EditorShapeFreeform | undefined {
  const guides = new Map<string, number>();
  const gdLst = getFirstChildByTagNameNS(custGeom, DRAWINGML_NS, "gdLst");
  if (gdLst) {
    for (const gd of getChildrenByTagNameNS(gdLst, DRAWINGML_NS, "gd")) {
      const name = gd.getAttribute("name");
      const formula = gd.getAttribute("fmla")?.trim() ?? "";
      const match = /^val\s+(-?\d+(?:\.\d+)?)$/.exec(formula);
      if (name && match) guides.set(name, Number(match[1]));
    }
  }
  const pathLst = getFirstChildByTagNameNS(custGeom, DRAWINGML_NS, "pathLst");
  if (!pathLst) return undefined;
  const paths: EditorFreeformPath[] = [];
  const fallbackW = Math.max(1, widthPx) * EMU_PER_PX;
  const fallbackH = Math.max(1, heightPx) * EMU_PER_PX;
  for (const pathEl of getChildrenByTagNameNS(pathLst, DRAWINGML_NS, "path")) {
    if (paths.length >= MAX_PATHS) break;
    const pathW = numberValue(pathEl.getAttribute("w")) ?? fallbackW;
    const pathH = numberValue(pathEl.getAttribute("h")) ?? fallbackH;
    const scaleX = pathW > 0 ? Math.max(1, widthPx) / pathW : 1 / EMU_PER_PX;
    const scaleY = pathH > 0 ? Math.max(1, heightPx) / pathH : 1 / EMU_PER_PX;
    const fill = pathEl.getAttribute("fill") === "none" ? false : undefined;
    let current: EditorFreeformPathPoint[] = [];
    let closed = false;
    const flush = (): void => {
      if (current.length === 0) return;
      const points = current
        .slice(0, MAX_POINTS)
        .map((point): EditorFreeformPathPoint => ({
          x: point.x * scaleX,
          y: point.y * scaleY,
        }));
      paths.push({
        points,
        ...(closed ? { closed: true } : {}),
        ...(fill === false ? { fill: false } : {}),
      });
      current = [];
      closed = false;
    };
    const ensureStart = (): EditorFreeformPathPoint => {
      if (current.length > 0) return current[current.length - 1]!;
      const origin = { x: 0, y: 0 };
      current.push(origin);
      return origin;
    };
    for (let index = 0; index < pathEl.childNodes.length; index += 1) {
      const node = pathEl.childNodes[index];
      if (node?.nodeType !== node.ELEMENT_NODE) continue;
      const command = node as XmlElement;
      if (command.namespaceURI !== DRAWINGML_NS) continue;
      if (command.localName === "moveTo") {
        const point = readPoint(command, guides);
        if (!point) continue;
        if (current.length > 0) flush();
        current = [point];
      } else if (command.localName === "lnTo") {
        const point = readPoint(command, guides);
        if (!point) continue;
        if (current.length === 0) current.push(point);
        else current.push(point);
      } else if (command.localName === "cubicBezTo") {
        const points = getChildrenByTagNameNS(command, DRAWINGML_NS, "pt")
          .map((pt): EditorFreeformPathPoint | undefined => {
            const x = coordinate(pt.getAttribute("x"), guides);
            const y = coordinate(pt.getAttribute("y"), guides);
            return x === undefined || y === undefined ? undefined : { x, y };
          })
          .filter((pt): pt is EditorFreeformPathPoint => Boolean(pt));
        if (points.length < 3) continue;
        const start = ensureStart();
        for (let step = 1; step <= CURVE_STEPS; step += 1) {
          current.push(
            cubicPoint(
              start,
              points[0]!,
              points[1]!,
              points[2]!,
              step / CURVE_STEPS,
            ),
          );
        }
      } else if (command.localName === "quadBezTo") {
        const points = getChildrenByTagNameNS(command, DRAWINGML_NS, "pt")
          .map((pt): EditorFreeformPathPoint | undefined => {
            const x = coordinate(pt.getAttribute("x"), guides);
            const y = coordinate(pt.getAttribute("y"), guides);
            return x === undefined || y === undefined ? undefined : { x, y };
          })
          .filter((pt): pt is EditorFreeformPathPoint => Boolean(pt));
        if (points.length < 2) continue;
        const start = ensureStart();
        for (let step = 1; step <= CURVE_STEPS; step += 1) {
          current.push(
            quadraticPoint(start, points[0]!, points[1]!, step / CURVE_STEPS),
          );
        }
      } else if (command.localName === "arcTo") {
        const wR = numberValue(command.getAttribute("wR")) ?? 0;
        const hR = numberValue(command.getAttribute("hR")) ?? 0;
        const stAng =
          (numberValue(command.getAttribute("stAng")) ?? 0) /
          OOXML_ROTATION_UNITS;
        const swAng =
          (numberValue(command.getAttribute("swAng")) ?? 0) /
          OOXML_ROTATION_UNITS;
        if (wR <= 0 || hR <= 0 || swAng === 0) continue;
        const start = ensureStart();
        const startRad = (stAng * Math.PI) / 180;
        const cx = start.x - wR * Math.cos(startRad);
        const cy = start.y - hR * Math.sin(startRad);
        const steps = Math.max(2, Math.ceil(Math.abs(swAng) / 30));
        for (let step = 1; step <= steps; step += 1) {
          const angle = ((stAng + (swAng * step) / steps) * Math.PI) / 180;
          current.push({
            x: cx + wR * Math.cos(angle),
            y: cy + hR * Math.sin(angle),
          });
        }
      } else if (command.localName === "close") {
        closed = true;
      }
    }
    flush();
  }
  if (paths.length === 0) return undefined;
  return {
    width: Math.max(1, widthPx),
    height: Math.max(1, heightPx),
    paths,
  };
}
