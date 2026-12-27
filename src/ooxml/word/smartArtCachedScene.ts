// Read-only projection of an explicitly related persisted DSP drawing.
// MS-ODRAWXML 2.1.3/5.6. Fail closed on unsupported visual features rather
// than dropping shapes, painting invented formatting or changing the source.
import type { Element as XmlElement } from "@xmldom/xmldom";
import type { PresetPathSegment } from "@/layoutProjection/presetGeometry/types.js";
import {
  ellipseSegments,
  polygon,
  rectSegments,
  roundRectSegments,
} from "@/layoutProjection/presetGeometry/primitives.js";
import {
  DIAGRAM_DRAWING_NS as DSP,
  DIAGRAM_NS as DGM,
  DRAWING_NS as A,
} from "./smartArtDiagramData.js";
import {
  composeGroupOrientation,
  orientGroupPath,
  orientGroupTextFrame,
  type GroupOrientation,
} from "./smartArtGroupGeometry.js";
import type { SmartArtBox } from "./smartArtSceneGeometry.js";

export interface CachedSmartArtText {
  paragraphs: {
    text: string;
    align: "l" | "ctr" | "r";
    size: number;
    family: string;
    color: string;
    bold: boolean;
    italic: boolean;
    lineSpacing: number;
    before: number;
    after: number;
  }[];
  box: SmartArtBox;
  rotation?: number;
  anchor: "t" | "ctr" | "b";
  wrap: boolean;
}
export interface CachedSmartArtShape {
  modelId: string;
  logicalId: string;
  path: PresetPathSegment[];
  fill?: string;
  stroke?: string;
  lineWidth: number;
  text?: CachedSmartArtText;
}
export interface CachedSmartArtScene {
  width: number;
  height: number;
  shapes: CachedSmartArtShape[];
}
export interface SmartArtCacheTheme {
  colors: Record<string, string>;
  major?: string;
  minor?: string;
}
const fail = (): never => {
  throw Error("Unsupported SmartArt drawing cache");
};
const children = (el?: XmlElement): XmlElement[] =>
  Array.from(el?.childNodes ?? []).filter(
    (n): n is XmlElement => n.nodeType === 1,
  );
function child(
  el: XmlElement | undefined,
  ns: string,
  name: string,
): XmlElement | undefined {
  const matches = children(el).filter(
    (x) => x.namespaceURI === ns && x.localName === name,
  );
  if (matches.length > 1) fail();
  return matches[0];
}
function requireChild(
  el: XmlElement | undefined,
  ns: string,
  name: string,
): XmlElement {
  return child(el, ns, name) ?? fail();
}
function only(el: XmlElement, ns: string, names: string[]): void {
  if (
    children(el).some(
      (x) => x.namespaceURI !== ns || !names.includes(x.localName ?? ""),
    )
  )
    fail();
}
function attr(el: XmlElement | undefined, name: string): string | undefined {
  return el?.getAttribute(name) ?? undefined;
}
function integer(
  el: XmlElement | undefined,
  name: string,
  fallback?: number,
): number {
  const raw = attr(el, name);
  if (raw === undefined || raw === "") return fallback ?? fail();
  if (!/^-?\d+$/.test(raw)) fail();
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || Math.abs(n) > 1_000_000_000) fail();
  return n;
}
function bool(el: XmlElement | undefined, name: string): boolean {
  const value = attr(el, name);
  if (!value || value === "0" || value === "false") return false;
  if (value === "1" || value === "true") return true;
  return fail();
}
function hex(raw?: string): string {
  const s = raw?.replace(/^#/, "");
  if (!s || !/^[0-9a-f]{6}$/i.test(s)) return fail();
  return "#" + s.toUpperCase();
}
const DEFAULT_SCHEME: Record<string, string> = {
  tx1: "dk1",
  tx2: "dk2",
  bg1: "lt1",
  bg2: "lt2",
};
function color(parent: XmlElement, theme: SmartArtCacheTheme): string {
  const colors = children(parent);
  if (colors.length !== 1) return fail();
  const el = colors[0]!;
  if (el.namespaceURI !== A) return fail();
  let value: string;
  if (el.localName === "srgbClr") value = hex(attr(el, "val"));
  else if (el.localName === "schemeClr") {
    const token = attr(el, "val") ?? fail();
    value = hex(
      theme.colors[token] ?? theme.colors[DEFAULT_SCHEME[token] ?? token],
    );
  } else if (el.localName === "sysClr") value = hex(attr(el, "lastClr"));
  else return fail();
  // DrawingML tint/shade operate in linear-light sRGB. Neutral offsets are
  // commonly emitted by Word; non-neutral effect/opacity transforms are not
  // approximated by this intentionally bounded scene projector.
  const linear = (x: number): number =>
    x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  const srgb = (x: number): number =>
    x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
  let channels = [1, 3, 5].map((i) =>
    linear(parseInt(value.slice(i, i + 2), 16) / 255),
  );
  for (const transform of children(el)) {
    if (transform.namespaceURI !== A) fail();
    const n = integer(transform, "val");
    if (transform.localName === "tint" || transform.localName === "shade") {
      if (n < 0 || n > 100000) fail();
      channels = channels.map(
        (c) =>
          (c * n) / 100000 +
          (transform.localName === "tint" ? 1 - n / 100000 : 0),
      );
    } else if (
      ["hueOff", "satOff", "lumOff", "alphaOff"].includes(
        transform.localName ?? "",
      ) &&
      n === 0
    ) {
      continue;
    } else if (
      ["alpha", "alphaMod", "satMod", "lumMod"].includes(
        transform.localName ?? "",
      ) &&
      n === 100000
    ) {
      continue;
    } else fail();
  }
  return (
    "#" +
    channels
      .map((c) =>
        Math.round(Math.max(0, Math.min(1, srgb(c))) * 255)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
      .toUpperCase()
  );
}
function explicitPaint(
  el: XmlElement,
  theme: SmartArtCacheTheme,
): string | undefined {
  const fill = child(el, A, "solidFill");
  const none = child(el, A, "noFill");
  if (fill && !none) return color(fill, theme);
  if (none && !fill) return undefined;
  return fail();
}

interface Transform {
  orientation?: GroupOrientation;
  sx: number;
  sy: number;
  x: number;
  y: number;
}
function noRotation(xfrm: XmlElement): void {
  if (
    integer(xfrm, "rot", 0) !== 0 ||
    bool(xfrm, "flipH") ||
    bool(xfrm, "flipV")
  )
    fail();
}
function shapeBox(xfrm: XmlElement, t: Transform): SmartArtBox {
  noRotation(xfrm);
  only(xfrm, A, ["off", "ext"]);
  const off = requireChild(xfrm, A, "off"),
    ext = requireChild(xfrm, A, "ext");
  const x = integer(off, "x"),
    y = integer(off, "y"),
    w = integer(ext, "cx"),
    h = integer(ext, "cy");
  if (w <= 0 || h <= 0) return fail();
  const box = {
    x: (x - t.x) * t.sx,
    y: (y - t.y) * t.sy,
    width: w * t.sx,
    height: h * t.sy,
  };
  if (
    Object.values(box).some((v) => !Number.isFinite(v) || Math.abs(v) > 100_000)
  )
    return fail();
  return box;
}
function rootTransform(
  group: XmlElement,
  width: number,
  height: number,
  nominalWidth?: number,
  nominalHeight?: number,
): Transform {
  only(group, A, ["xfrm"]);
  if (attr(group, "bwMode") && attr(group, "bwMode") !== "auto") return fail();
  const xfrm = child(group, A, "xfrm");
  if (!xfrm)
    return {
      sx: nominalWidth && nominalWidth > 0 ? width / nominalWidth : 1 / 9525,
      sy:
        nominalHeight && nominalHeight > 0 ? height / nominalHeight : 1 / 9525,
      x: 0,
      y: 0,
    };
  noRotation(xfrm);
  only(xfrm, A, ["off", "ext", "chOff", "chExt"]);
  const off = requireChild(xfrm, A, "off"),
    ext = requireChild(xfrm, A, "ext");
  if (
    integer(off, "x") !== 0 ||
    integer(off, "y") !== 0 ||
    integer(ext, "cx") <= 0 ||
    integer(ext, "cy") <= 0
  )
    return fail();
  const chOff = requireChild(xfrm, A, "chOff"),
    chExt = requireChild(xfrm, A, "chExt");
  const w = integer(chExt, "cx"),
    h = integer(chExt, "cy");
  if (w <= 0 || h <= 0) return fail();
  return {
    sx: width / w,
    sy: height / h,
    x: integer(chOff, "x"),
    y: integer(chOff, "y"),
  };
}

/** Group extents map the child frame into the parent before flipping and
 * rotating about the group's center. Keep the source paint order intact. */
function nestedGroupTransform(group: XmlElement, parent: Transform): Transform {
  only(group, A, ["xfrm"]);
  if (attr(group, "bwMode") && attr(group, "bwMode") !== "auto") return fail();
  const xfrm = requireChild(group, A, "xfrm");
  only(xfrm, A, ["off", "ext", "chOff", "chExt"]);
  const off = requireChild(xfrm, A, "off"),
    ext = requireChild(xfrm, A, "ext"),
    chOff = requireChild(xfrm, A, "chOff"),
    chExt = requireChild(xfrm, A, "chExt");
  const w = integer(ext, "cx"),
    h = integer(ext, "cy"),
    childW = integer(chExt, "cx"),
    childH = integer(chExt, "cy");
  if (w <= 0 || h <= 0 || childW <= 0 || childH <= 0) return fail();
  const scaleX = w / childW,
    scaleY = h / childH;
  const sx = parent.sx * scaleX,
    sy = parent.sy * scaleY;
  const translatedX = (integer(off, "x") - parent.x) * parent.sx;
  const translatedY = (integer(off, "y") - parent.y) * parent.sy;
  if (
    [translatedX, translatedY, w * parent.sx, h * parent.sy].some(
      (v) => !Number.isFinite(v) || Math.abs(v) > 100_000,
    ) ||
    [sx, sy].some((v) => !Number.isFinite(v) || v < 1e-12 || v > 100_000)
  )
    return fail();
  const x = integer(chOff, "x") - translatedX / sx,
    y = integer(chOff, "y") - translatedY / sy;
  if (![x, y].every(Number.isFinite)) return fail();
  const orientation = composeGroupOrientation(
    parent.orientation,
    {
      x: translatedX,
      y: translatedY,
      width: w * parent.sx,
      height: h * parent.sy,
    },
    parent.sx,
    parent.sy,
    integer(xfrm, "rot", 0) / 60_000,
    bool(xfrm, "flipH"),
    bool(xfrm, "flipV"),
  );
  return { sx, sy, x, y, orientation };
}

interface CachedShapeElement {
  shape: XmlElement;
  transform: Transform;
}

/** Flatten only visual leaf shapes, preserving the native depth-first paint
 * order. A single unsupported group rejects the complete cached scene. */
function groupLeaves(
  tree: XmlElement,
  transform: Transform,
): CachedShapeElement[] {
  const result: CachedShapeElement[] = [];
  let groupCount = 0;
  const walk = (group: XmlElement, t: Transform, depth: number): void => {
    if (depth > 16 || ++groupCount > 256) fail();
    only(group, DSP, ["nvGrpSpPr", "grpSpPr", "sp", "grpSp"]);
    const nonVisual = requireChild(group, DSP, "nvGrpSpPr");
    only(nonVisual, DSP, ["cNvPr", "cNvGrpSpPr"]);
    if (bool(requireChild(nonVisual, DSP, "cNvPr"), "hidden")) fail();
    requireChild(nonVisual, DSP, "cNvGrpSpPr");
    requireChild(group, DSP, "grpSpPr");
    for (const item of children(group)) {
      if (item.localName === "sp") {
        if (result.length >= 2000) fail();
        result.push({ shape: item, transform: t });
      } else if (item.localName === "grpSp") {
        walk(
          item,
          nestedGroupTransform(requireChild(item, DSP, "grpSpPr"), t),
          depth + 1,
        );
      }
    }
  };
  walk(tree, transform, 0);
  return result;
}

function presetPath(geom: XmlElement, b: SmartArtBox): PresetPathSegment[] {
  only(geom, A, ["avLst"]);
  if (children(child(geom, A, "avLst")).length) return fail();
  const { x, y, width: w, height: h } = b;
  switch (attr(geom, "prst")) {
    case "rect":
      return rectSegments(x, y, w, h);
    case "roundRect":
      return roundRectSegments(x, y, w, h, Math.min(w, h) / 6);
    case "ellipse":
      return ellipseSegments(x + w / 2, y + h / 2, w / 2, h / 2);
    case "rightArrow": {
      const head = Math.min(w, h) / 2,
        pivot = x + w - head;
      return polygon([
        [x, y + h / 4],
        [pivot, y + h / 4],
        [pivot, y],
        [x + w, y + h / 2],
        [pivot, y + h],
        [pivot, y + (h * 3) / 4],
        [x, y + (h * 3) / 4],
      ]);
    }
    default:
      return fail();
  }
}
function customPath(
  geom: XmlElement,
  b: SmartArtBox,
): {
  path: PresetPathSegment[];
  suppressFill: boolean;
  suppressStroke: boolean;
} {
  only(geom, A, ["avLst", "gdLst", "ahLst", "cxnLst", "rect", "pathLst"]);
  // Numeric paths only: generated caches use no guides/adjustments/handles.
  for (const name of ["avLst", "gdLst", "ahLst", "cxnLst"])
    if (children(child(geom, A, name)).length) fail();
  const list = requireChild(geom, A, "pathLst");
  only(list, A, ["path"]);
  if (children(list).length !== 1) return fail();
  const p = requireChild(list, A, "path");
  const w = integer(p, "w"),
    h = integer(p, "h");
  if (w <= 0 || h <= 0) return fail();
  const fill = attr(p, "fill") || "norm";
  if (fill !== "norm" && fill !== "none") return fail();
  const commands = children(p);
  if (
    !commands.length ||
    commands.length > 2000 ||
    commands[0]?.localName !== "moveTo"
  )
    return fail();
  const path: PresetPathSegment[] = [];
  function point(pt: XmlElement): { x: number; y: number } {
    if (pt.namespaceURI !== A || pt.localName !== "pt") return fail();
    const x = integer(pt, "x"),
      y = integer(pt, "y");
    if (Math.abs(x) > w * 8 || Math.abs(y) > h * 8) return fail();
    return { x: b.x + (x / w) * b.width, y: b.y + (y / h) * b.height };
  }
  for (const command of commands) {
    if (command.namespaceURI !== A) fail();
    const pts = children(command);
    if (
      (command.localName === "moveTo" || command.localName === "lnTo") &&
      pts.length === 1
    )
      path.push({
        type: command.localName === "moveTo" ? "move" : "line",
        ...point(pts[0]!),
      });
    else if (command.localName === "cubicBezTo" && pts.length === 3) {
      const a = point(pts[0]!),
        b = point(pts[1]!);
      path.push({
        type: "cubic",
        x1: a.x,
        y1: a.y,
        x2: b.x,
        y2: b.y,
        ...point(pts[2]!),
      });
    } else if (command.localName === "close" && !pts.length)
      path.push({ type: "close" });
    else return fail();
  }
  return {
    path,
    suppressFill: fill === "none",
    suppressStroke: attr(p, "stroke") === "0" || attr(p, "stroke") === "false",
  };
}

function textBody(
  shape: XmlElement,
  box: SmartArtBox,
  t: Transform,
  theme: SmartArtCacheTheme,
): CachedSmartArtText | undefined {
  const body = child(shape, DSP, "txBody");
  if (!body) return undefined;
  only(body, A, ["bodyPr", "lstStyle", "p"]);
  const bodyPr = requireChild(body, A, "bodyPr");
  if (
    children(child(body, A, "lstStyle")).length ||
    !["", "horz"].includes(attr(bodyPr, "vert") ?? "") ||
    integer(bodyPr, "rot", 0) !== 0 ||
    integer(bodyPr, "numCol", 1) !== 1 ||
    bool(bodyPr, "rtlCol") ||
    bool(bodyPr, "anchorCtr")
  )
    return fail();
  only(bodyPr, A, ["noAutofit"]);
  const anchor = attr(bodyPr, "anchor") || "t";
  if (anchor !== "t" && anchor !== "ctr" && anchor !== "b") return fail();
  const wrap = attr(bodyPr, "wrap") || "square";
  if (wrap !== "square" && wrap !== "none") return fail();
  const tx = child(shape, DSP, "txXfrm");
  const frame = tx ? shapeBox(tx, t) : box;
  const left = integer(bodyPr, "lIns", 91440) * t.sx,
    right = integer(bodyPr, "rIns", 91440) * t.sx;
  const top = integer(bodyPr, "tIns", 45720) * t.sy,
    bottom = integer(bodyPr, "bIns", 45720) * t.sy;
  if (
    [left, right, top, bottom].some(
      (x) => !Number.isFinite(x) || x < 0 || x > 100_000,
    )
  )
    return fail();
  const textBox = {
    x: frame.x + left,
    y: frame.y + top,
    width: Math.max(0, frame.width - left - right),
    height: Math.max(0, frame.height - top - bottom),
  };
  const frameTransform = t.orientation
    ? orientGroupTextFrame(textBox, t.orientation)
    : undefined;
  const fontRef = child(child(shape, DSP, "style"), A, "fontRef");
  const fontIndex = attr(fontRef, "idx");
  const familyDefault =
    fontIndex === "major"
      ? theme.major
      : fontIndex === "minor"
        ? theme.minor
        : undefined;
  const colorDefault =
    fontRef && children(fontRef).length ? color(fontRef, theme) : undefined;
  const paragraphs: CachedSmartArtText["paragraphs"] = [];
  let length = 0;
  for (const p of children(body).filter((x) => x.localName === "p")) {
    only(p, A, ["pPr", "r", "endParaRPr"]);
    const prop = child(p, A, "pPr");
    if (prop) {
      only(prop, A, ["lnSpc", "spcBef", "spcAft"]);
      if (
        bool(prop, "rtl") ||
        integer(prop, "marL", 0) !== 0 ||
        integer(prop, "marR", 0) !== 0 ||
        integer(prop, "indent", 0) !== 0
      )
        return fail();
    }
    const align = attr(prop, "algn") || "l";
    if (align !== "l" && align !== "ctr" && align !== "r") return fail();
    function percent(name: string, fallback: number): number {
      if (!child(prop, A, name)) return fallback;
      const e = requireChild(requireChild(prop, A, name), A, "spcPct"),
        n = integer(e, "val");
      if (n < 0 || n > 300000) return fail();
      return n / 100000;
    }
    const lineSpacing = percent("lnSpc", 1),
      before = percent("spcBef", 0),
      after = percent("spcAft", 0);
    let style:
      Omit<CachedSmartArtText["paragraphs"][number], "text"> | undefined;
    let text = "";
    for (const run of children(p).filter((x) => x.localName === "r")) {
      only(run, A, ["rPr", "t"]);
      const rPr = requireChild(run, A, "rPr");
      only(rPr, A, ["solidFill", "latin"]);
      if (
        integer(rPr, "baseline", 0) !== 0 ||
        integer(rPr, "spc", 0) !== 0 ||
        (attr(rPr, "u") && attr(rPr, "u") !== "none") ||
        (attr(rPr, "strike") && attr(rPr, "strike") !== "noStrike")
      )
        return fail();
      const size =
        (integer(rPr, "sz") / 75) *
        t.sy *
        9525 *
        (frameTransform?.fontScale ?? 1);
      if (size < 1 || size > 500) return fail();
      const family = attr(child(rPr, A, "latin"), "typeface") || familyDefault;
      const fill = child(rPr, A, "solidFill");
      if (!family || family.length > 100 || (!fill && !colorDefault))
        return fail();
      const next: Omit<CachedSmartArtText["paragraphs"][number], "text"> = {
        align,
        size,
        family,
        color: fill ? color(fill, theme) : colorDefault!,
        bold: bool(rPr, "b"),
        italic: bool(rPr, "i"),
        lineSpacing,
        before,
        after,
      };
      if (style && JSON.stringify(next) !== JSON.stringify(style))
        return fail();
      style = next;
      text += requireChild(run, A, "t").textContent ?? "";
    }
    length += text.length;
    if (length > 20_000 || paragraphs.length > 200) return fail();
    if (style) paragraphs.push({ text, ...style });
    else if (children(p).some((x) => x.localName === "r")) fail();
  }
  return {
    paragraphs,
    box: frameTransform?.box ?? textBox,
    ...(frameTransform?.rotation ? { rotation: frameTransform.rotation } : {}),
    anchor,
    wrap: wrap === "square",
  };
}

export function projectSmartArtCachedScene(
  drawing: XmlElement,
  data: XmlElement,
  width: number,
  height: number,
  theme: SmartArtCacheTheme,
  nominalWidth?: number,
  nominalHeight?: number,
): CachedSmartArtScene | undefined {
  try {
    if (
      drawing.namespaceURI !== DSP ||
      drawing.localName !== "drawing" ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width <= 0 ||
      height <= 0 ||
      width > 100_000 ||
      height > 100_000
    )
      return undefined;
    only(drawing, DSP, ["spTree"]);
    const tree = requireChild(drawing, DSP, "spTree");
    const root = rootTransform(
      requireChild(tree, DSP, "grpSpPr"),
      width,
      height,
      nominalWidth,
      nominalHeight,
    );
    const shapeElements = groupLeaves(tree, root);
    if (!shapeElements.length) return undefined;
    const points = children(requireChild(data, DGM, "ptLst"));
    if (points.length > 10_000) return undefined;
    const ids = new Map<string, XmlElement>();
    for (const point of points) {
      const id = attr(point, "modelId");
      if (
        point.namespaceURI !== DGM ||
        point.localName !== "pt" ||
        !id ||
        ids.has(id)
      )
        return undefined;
      ids.set(id, point);
    }
    const seen = new Set<string>();
    const shapes: CachedSmartArtShape[] = [];
    for (const { shape: shp, transform: t } of shapeElements) {
      only(shp, DSP, ["nvSpPr", "spPr", "style", "txBody", "txXfrm"]);
      const nonVisual = requireChild(shp, DSP, "nvSpPr");
      if (bool(requireChild(nonVisual, DSP, "cNvPr"), "hidden"))
        return undefined;
      const modelId = attr(shp, "modelId") ?? fail();
      const point = ids.get(modelId);
      const logicalId = attr(child(point, DGM, "prSet"), "presAssocID");
      if (
        !point ||
        attr(point, "type") !== "pres" ||
        !logicalId ||
        !ids.has(logicalId) ||
        attr(ids.get(logicalId), "type") === "pres" ||
        seen.has(modelId)
      )
        return undefined;
      seen.add(modelId);
      const props = requireChild(shp, DSP, "spPr");
      if (attr(props, "bwMode") && attr(props, "bwMode") !== "auto")
        return undefined;
      only(props, A, [
        "xfrm",
        "prstGeom",
        "custGeom",
        "solidFill",
        "noFill",
        "ln",
        "effectLst",
      ]);
      if (children(child(props, A, "effectLst")).length) return undefined;
      const effects = child(child(shp, DSP, "style"), A, "effectRef");
      if (effects && integer(effects, "idx", 0) !== 0) return undefined;
      const b = shapeBox(requireChild(props, A, "xfrm"), t);
      const preset = child(props, A, "prstGeom"),
        custom = child(props, A, "custGeom");
      if (Boolean(preset) === Boolean(custom)) return undefined;
      const pathInfo = preset
        ? {
            path: presetPath(preset, b),
            suppressFill: false,
            suppressStroke: false,
          }
        : customPath(custom!, b);
      const fill = explicitPaint(props, theme);
      const ln = requireChild(props, A, "ln");
      only(ln, A, ["solidFill", "noFill", "prstDash"]);
      if (
        !["", "flat"].includes(attr(ln, "cap") ?? "") ||
        !["", "sng"].includes(attr(ln, "cmpd") ?? "") ||
        !["", "ctr"].includes(attr(ln, "algn") ?? "")
      )
        return undefined;
      if (
        child(ln, A, "prstDash") &&
        attr(child(ln, A, "prstDash"), "val") !== "solid"
      )
        return undefined;
      const stroke = explicitPaint(ln, theme),
        lineWidth = integer(ln, "w", 12700) * Math.min(t.sx, t.sy);
      if (lineWidth < 0 || lineWidth > 1000) return undefined;
      const text = textBody(shp, b, t, theme);
      shapes.push({
        modelId,
        logicalId,
        path: orientGroupPath(pathInfo.path, t.orientation),
        fill: pathInfo.suppressFill ? undefined : fill,
        stroke: pathInfo.suppressStroke ? undefined : stroke,
        lineWidth,
        text,
      });
    }
    return shapes.some(
      (shape) =>
        shape.fill ||
        (shape.stroke && shape.lineWidth > 0) ||
        shape.text?.paragraphs.some((p) => p.text),
    )
      ? { width, height, shapes }
      : undefined;
  } catch {
    return undefined;
  }
}

export function projectSmartArtCacheTheme(
  root: XmlElement | undefined,
): SmartArtCacheTheme {
  const theme: SmartArtCacheTheme = { colors: {} };
  if (!root || root.namespaceURI !== A || root.localName !== "theme")
    return theme;
  const elements = child(root, A, "themeElements");
  const scheme = child(elements, A, "clrScheme");
  for (const slot of children(scheme)) {
    if (slot.namespaceURI !== A) continue;
    const entry = children(slot)[0];
    if (entry?.namespaceURI !== A) continue;
    const val =
      entry.localName === "srgbClr"
        ? attr(entry, "val")
        : entry.localName === "sysClr"
          ? attr(entry, "lastClr")
          : undefined;
    if (slot.localName && val && /^[0-9A-F]{6}$/i.test(val))
      theme.colors[slot.localName] = "#" + val.toUpperCase();
  }
  const fonts = child(elements, A, "fontScheme");
  theme.major = attr(
    child(child(fonts, A, "majorFont"), A, "latin"),
    "typeface",
  );
  theme.minor = attr(
    child(child(fonts, A, "minorFont"), A, "latin"),
    "typeface",
  );
  return theme;
}
