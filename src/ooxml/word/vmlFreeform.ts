import type { Element as XmlElement } from "@xmldom/xmldom";
import type { EditorFreeformPath, EditorShapeFreeform } from "@/core/model.js";

const VML_NS = "urn:schemas-microsoft-com:vml";

const MAX_PATHS = 256;
const MAX_POINTS = 5000;
const CURVE_STEPS = 8;

/** Two-letter VML path commands. */
const VML_TWO = new Set([
  "nf",
  "ns",
  "ae",
  "al",
  "at",
  "ar",
  "wa",
  "wr",
  "qx",
  "qy",
  "qb",
]);

/** Result of parsing a VML path attribute. */
export interface VmlPathResult {
  freeform: EditorShapeFreeform;
  /** `nf` appeared in the path: no fill. */
  noFill: boolean;
  /** `ns` appeared in the path: no outline. */
  noStroke: boolean;
}

function readNumber(cursor: {
  index: number;
  str: string;
}): number | undefined {
  const str = cursor.str;
  let index = cursor.index;
  const len = str.length;
  // Skip whitespace and separators.
  while (index < len && (str[index] === " " || str[index] === ",")) index += 1;
  if (index >= len) return undefined;
  const start = index;
  if (str[index] === "+" || str[index] === "-") index += 1;
  let hasDigit = false;
  let hasDot = false;
  while (index < len) {
    const ch = str[index];
    if (ch >= "0" && ch <= "9") {
      hasDigit = true;
      index += 1;
    } else if (ch === "." && !hasDot) {
      hasDot = true;
      index += 1;
    } else {
      break;
    }
  }
  if (!hasDigit) return undefined;
  const value = Number(str.slice(start, index));
  cursor.index = index;
  return Number.isFinite(value) ? value : undefined;
}

/** Tokenize a VML path string into (command, params) pairs. */
function tokenizeVmlPath(path: string): Array<[string, number[]]> {
  const tokens: Array<[string, number[]]> = [];
  let index = 0;
  const len = path.length;

  while (index < len) {
    // Skip whitespace and separators.
    while (
      index < len &&
      (path[index] === " " || path[index] === "," || path[index] === ";")
    ) {
      index += 1;
    }
    if (index >= len) break;

    const ch = path[index];
    if (ch >= "a" && ch <= "z") {
      index += 1;
      let cmd = ch.toLowerCase();
      if (index < len && VML_TWO.has(cmd + path[index].toLowerCase())) {
        cmd += path[index].toLowerCase();
        index += 1;
      }
      tokens.push([cmd, []]);
      continue;
    }

    // A number without a preceding command: treat as continuation of last command's params.
    const last = tokens[tokens.length - 1];
    if (!last) {
      // Skip the number.
      const cursor = { index, str: path };
      const n = readNumber(cursor);
      if (n !== undefined) index = cursor.index;
      else index += 1;
      continue;
    }

    const params = last[1];
    if (params.length >= MAX_POINTS * 2) {
      // Skip remaining numbers for this command.
      const cursor = { index, str: path };
      readNumber(cursor);
      index = cursor.index;
      continue;
    }
    const cursor = { index, str: path };
    const n = readNumber(cursor);
    if (n !== undefined) {
      params.push(n);
      index = cursor.index;
    } else {
      index += 1;
    }
  }

  return tokens;
}

function clampCoord(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return value > 1e6 ? 1e6 : value < -1e6 ? -1e6 : value;
}

/** The pen while a VML path is drawn. */
class VmlDraw {
  at: { x: number; y: number };
  start: { x: number; y: number };
  cur: { x: number; y: number }[];
  done: Array<{ points: { x: number; y: number }[]; closed: boolean }>;
  maxPoints: number;

  constructor(maxPoints: number) {
    this.at = { x: 0, y: 0 };
    this.start = { x: 0, y: 0 };
    this.cur = [];
    this.done = [];
    this.maxPoints = maxPoints;
  }

  full(): boolean {
    return this.done.length >= MAX_PATHS;
  }

  moveTo(p: { x: number; y: number }): void {
    this.end(false);
    this.at = p;
    this.start = p;
    this.cur = [p];
  }

  lineTo(p: { x: number; y: number }): void {
    if (this.cur.length === 0) {
      this.cur.push(this.at);
    }
    if (this.cur.length < this.maxPoints) {
      this.cur.push(p);
    }
    this.at = p;
  }

  end(closed: boolean): void {
    if (!this.cur.length || this.full()) {
      this.cur = [];
      if (closed) this.at = this.start;
      return;
    }
    this.done.push({ points: [...this.cur], closed });
    this.cur = [];
    if (closed) this.at = this.start;
  }

  flush(): void {
    this.end(false);
  }
}

function bezierPoint(
  c: Array<{ x: number; y: number }>,
  t: number,
): { x: number; y: number } {
  let p = c;
  while (p.length > 1) {
    const next: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < p.length - 1; i += 1) {
      const a = p[i]!;
      const b = p[i + 1]!;
      next.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
      });
    }
    p = next;
  }
  return p[0]!;
}

/** Parse a legacy VML `path` attribute into an `EditorShapeFreeform`.
 *
 * The path commands are defined in ECMA-376 Part 4 §14.1.2.14. The coordinate
 * space is given by `coordsize` (default 1000×1000) and `coordorigin`
 * (default 0,0), and is mapped onto the shape's `width` × `height` frame.
 *
 * Commands supported: `m`/`t` (move), `l`/`r` (line), `c`/`v` (cubic Bézier,
 * flattened), `x` (close), `e` (end), `nf`/`ns` (no fill/stroke), `qx`/`qy`
 * (quadrant, drawn straight), `qb` (drawn straight to last point), `at`/`ar`
 * /`wa`/`wr` (arcs, drawn straight to end). Ellipses (`ae`/`al`) and formulas
 * (`@n`) are skipped.
 */
export function parseVmlPath(
  path: string,
  coordsize: string | undefined,
  coordorigin: string | undefined,
  widthPx: number,
  heightPx: number,
): VmlPathResult | undefined {
  if (path.includes("@")) return undefined;

  const sizePair = (raw: string | undefined, fallback: number): number => {
    if (!raw) return fallback;
    const m = /^(-?\d+(?:\.\d+)?)(?:,\s*(-?\d+(?:\.\d+)?))?$/.exec(raw.trim());
    if (!m) return fallback;
    const w = Number(m[1]!);
    return Number.isFinite(w) && w > 0 ? w : fallback;
  };
  const cw = sizePair(coordsize, 1000);
  const ch = sizePair(coordsize, 1000);
  const oxy = (coordorigin ?? "0,0").split(",");
  const ox = Number.parseFloat(oxy[0]) || 0;
  const oy = Number.parseFloat(oxy[1]) || 0;
  const sx = widthPx / cw;
  const sy = heightPx / ch;
  const map = (p: { x: number; y: number }): { x: number; y: number } => ({
    x: clampCoord((p.x - ox) * sx),
    y: clampCoord((p.y - oy) * sy),
  });

  const tokens = tokenizeVmlPath(path);
  const draw = new VmlDraw(MAX_POINTS);
  let noFill = false;
  let noStroke = false;

  for (const [cmd, params] of tokens) {
    if (draw.full()) break;

    switch (cmd) {
      case "m": {
        // moveto: each point pair starts a new subpath (first is move, rest are lines).
        for (let i = 0; i + 1 < params.length; i += 2) {
          const p = map({ x: params[i]!, y: params[i + 1]! });
          if (i === 0) draw.moveTo(p);
          else draw.lineTo(p);
        }
        break;
      }
      case "t": {
        // relative moveto.
        for (let i = 0; i + 1 < params.length; i += 2) {
          const p = map({
            x: draw.at.x + params[i]!,
            y: draw.at.y + params[i + 1]!,
          });
          if (i === 0) draw.moveTo(p);
          else draw.lineTo(p);
        }
        break;
      }
      case "l": {
        for (let i = 0; i + 1 < params.length; i += 2) {
          draw.lineTo(map({ x: params[i]!, y: params[i + 1]! }));
        }
        break;
      }
      case "r": {
        for (let i = 0; i + 1 < params.length; i += 2) {
          draw.lineTo({
            x: draw.at.x + params[i]!,
            y: draw.at.y + params[i + 1]!,
          });
        }
        break;
      }
      case "c":
      case "v": {
        for (let i = 0; i + 5 < params.length; i += 6) {
          const start = draw.at;
          const ctrl = [
            start,
            cmd === "v"
              ? { x: draw.at.x + params[i]!, y: draw.at.y + params[i + 1]! }
              : { x: params[i]!, y: params[i + 1]! },
            cmd === "v"
              ? { x: draw.at.x + params[i + 2]!, y: draw.at.y + params[i + 3]! }
              : { x: params[i + 2]!, y: params[i + 3]! },
            cmd === "v"
              ? { x: draw.at.x + params[i + 4]!, y: draw.at.y + params[i + 5]! }
              : { x: params[i + 4]!, y: params[i + 5]! },
          ];
          for (let step = 1; step <= CURVE_STEPS; step += 1) {
            const t = step / CURVE_STEPS;
            draw.lineTo(map(bezierPoint(ctrl, t)));
          }
        }
        break;
      }
      case "qb": {
        if (params.length >= 2) {
          const p = map({
            x: params[params.length - 2]!,
            y: params[params.length - 1]!,
          });
          draw.lineTo(p);
        }
        break;
      }
      case "at":
      case "ar":
      case "wa":
      case "wr": {
        for (let i = 0; i + 7 < params.length; i += 8) {
          const start = map({ x: params[i + 4]!, y: params[i + 5]! });
          const end = map({ x: params[i + 6]!, y: params[i + 7]! });
          if (cmd === "ar" || cmd === "wr") draw.moveTo(start);
          else draw.lineTo(start);
          draw.lineTo(end);
        }
        break;
      }
      case "x": {
        draw.end(true);
        break;
      }
      case "e": {
        draw.end(false);
        break;
      }
      case "nf": {
        noFill = true;
        break;
      }
      case "ns": {
        noStroke = true;
        break;
      }
      case "qx":
      case "qy":
      case "ae":
      case "al": {
        // Drawn straight to end or skipped; nothing to add beyond what's there.
        break;
      }
    }
  }
  draw.flush();

  if (draw.done.length === 0) return undefined;

  const paths: EditorFreeformPath[] = draw.done.map(({ points, closed }) => ({
    points: points.map(map),
    ...(closed ? { closed: true } : {}),
  }));

  const freeform: EditorShapeFreeform = {
    width: Math.max(1, widthPx),
    height: Math.max(1, heightPx),
    paths,
  };

  return { freeform, noFill, noStroke };
}

/** Parse `v:fill` opacity from a shape child element. */
export function parseVmlFillOpacity(shape: XmlElement): number {
  const fill = directVmlChild(shape, "fill");
  if (!fill) return 1;
  const raw = fill.getAttribute("opacity");
  if (!raw) return 1;
  const value = parseVmlFraction(raw);
  return value === undefined ? 1 : value;
}

/** Parse `v:stroke` opacity from a shape child element. */
export function parseVmlStrokeOpacity(shape: XmlElement): number {
  const stroke = directVmlChild(shape, "stroke");
  if (!stroke) return 1;
  const raw = stroke.getAttribute("opacity");
  if (!raw) return 1;
  const value = parseVmlFraction(raw);
  return value === undefined ? 1 : value;
}

function directVmlChild(
  shape: XmlElement,
  localName: string,
): XmlElement | undefined {
  for (let index = 0; index < shape.childNodes.length; index += 1) {
    const node = shape.childNodes[index];
    if (
      node?.nodeType === node.ELEMENT_NODE &&
      (node as XmlElement).namespaceURI === VML_NS &&
      (node as XmlElement).localName === localName
    ) {
      return node as XmlElement;
    }
  }
  return undefined;
}

function parseVmlFraction(raw: string): number | undefined {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.endsWith("f")) {
    const v = Number.parseFloat(trimmed.slice(0, -1));
    if (Number.isFinite(v)) return v / 65536;
  }
  const v = Number.parseFloat(trimmed);
  if (Number.isFinite(v)) return v;
  return undefined;
}
