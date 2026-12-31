import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorLineDash,
  EditorLineDashStop,
  EditorLineCap,
  EditorLineJoin,
  EditorShapeEffects,
} from "@/core/model.js";
import {
  DRAWINGML_NS,
  findElementDeep,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
} from "./xmlHelpers.js";
import type { ThemeColorMap } from "./themeColors.js";
import { parseShapeEffects } from "./shapeEffects.js";
import { parseOutlineLineStyle } from "./outlineLine.js";
import {
  EMU_PER_PT,
  normalizeHexColor,
  parseOptionalInt,
} from "./runs/units.js";

export interface ThemeColorSpec {
  scheme?: string;
  srgb?: string;
}

export interface ThemeFillStyle {
  kind: "none" | "solid" | "gradient" | "pattern";
  colors: ThemeColorSpec[];
}

export interface ThemeLineStyle {
  widthPt?: number;
  colors: ThemeColorSpec[];
  cap?: EditorLineCap;
  join?: EditorLineJoin;
  miterLimit?: number;
  dash?: EditorLineDash;
  customDash?: EditorLineDashStop[];
}

export interface ThemeEffectStyle {
  effectLst?: XmlElement;
  effects?: EditorShapeEffects;
}

export interface ThemeFormatStyles {
  fills: ThemeFillStyle[];
  lines: ThemeLineStyle[];
  effects: ThemeEffectStyle[];
  bgFills: ThemeFillStyle[];
}

export function readColorSpec(
  container: XmlElement | null,
): ThemeColorSpec | undefined {
  if (!container) return undefined;
  const srgb = findElementDeep(container, "srgbClr");
  if (srgb) {
    const value = normalizeHexColor(srgb.getAttribute("val"));
    if (value) return { srgb: value };
  }
  const scheme = findElementDeep(container, "schemeClr");
  if (scheme) {
    const value = scheme.getAttribute("val");
    if (value) return { scheme: value };
  }
  return undefined;
}

export function resolveThemeColorSpec(
  spec: ThemeColorSpec | undefined,
  colors: ThemeColorMap,
  placeholderColor?: string,
): string | undefined {
  if (!spec) return undefined;
  if (spec.srgb) return spec.srgb;
  if (!spec.scheme) return undefined;
  if (spec.scheme === "phClr") {
    return placeholderColor ? normalizeHexColor(placeholderColor) : undefined;
  }
  const slot =
    (
      { tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" } as Record<
        string,
        string
      >
    )[spec.scheme] ?? spec.scheme;
  return colors[slot as keyof ThemeColorMap];
}

function parseFillStyle(element: XmlElement): ThemeFillStyle | undefined {
  if (element.namespaceURI !== DRAWINGML_NS) return undefined;
  if (element.localName === "noFill") {
    return { kind: "none", colors: [] };
  }
  if (element.localName === "solidFill") {
    const spec = readColorSpec(element);
    return { kind: "solid", colors: spec ? [spec] : [] };
  }
  if (element.localName === "gradFill") {
    const stops = getChildrenByTagNameNS(element, DRAWINGML_NS, "gs");
    const colors = stops
      .map((stop) => readColorSpec(stop))
      .filter((spec): spec is ThemeColorSpec => spec !== undefined);
    return { kind: "gradient", colors };
  }
  if (element.localName === "pattFill") {
    const fg = getFirstChildByTagNameNS(element, DRAWINGML_NS, "fgClr");
    const bg = getFirstChildByTagNameNS(element, DRAWINGML_NS, "bgClr");
    const colors = [readColorSpec(fg), readColorSpec(bg)].filter(
      (spec): spec is ThemeColorSpec => spec !== undefined,
    );
    return { kind: "pattern", colors };
  }
  return undefined;
}

function parseFillList(list: XmlElement | null | undefined): ThemeFillStyle[] {
  if (!list) return [];
  const result: ThemeFillStyle[] = [];
  for (let index = 0; index < list.childNodes.length; index += 1) {
    const node = list.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const fill = parseFillStyle(node as XmlElement);
    if (fill) result.push(fill);
  }
  return result;
}

function parseLineStyle(ln: XmlElement): ThemeLineStyle {
  const style = parseOutlineLineStyle(ln);
  const width = parseOptionalInt(ln.getAttribute("w"));
  const colorSpec = readColorSpec(ln);
  return {
    ...(width !== undefined ? { widthPt: width / EMU_PER_PT } : {}),
    colors: colorSpec ? [colorSpec] : [],
    ...style,
  };
}

function parseLineList(list: XmlElement | null | undefined): ThemeLineStyle[] {
  if (!list) return [];
  return getChildrenByTagNameNS(list, DRAWINGML_NS, "ln").map(parseLineStyle);
}

function parseEffectList(
  list: XmlElement | null | undefined,
  colors: ThemeColorMap,
): ThemeEffectStyle[] {
  if (!list) return [];
  const result: ThemeEffectStyle[] = [];
  for (const style of getChildrenByTagNameNS(
    list,
    DRAWINGML_NS,
    "effectStyle",
  )) {
    const effectLst = getFirstChildByTagNameNS(
      style,
      DRAWINGML_NS,
      "effectLst",
    );
    if (!effectLst) {
      result.push({});
      continue;
    }
    const effects = parseShapeEffects(effectLst, colors, colors.accent1);
    result.push({
      effectLst,
      ...(effects ? { effects } : {}),
    });
  }
  return result;
}

export function extractThemeFormatStyles(
  fmtScheme: XmlElement | null | undefined,
  colors: ThemeColorMap,
): ThemeFormatStyles | undefined {
  if (!fmtScheme) return undefined;
  const fills = parseFillList(
    getFirstChildByTagNameNS(fmtScheme, DRAWINGML_NS, "fillStyleLst"),
  );
  const lines = parseLineList(
    getFirstChildByTagNameNS(fmtScheme, DRAWINGML_NS, "lnStyleLst"),
  );
  const effects = parseEffectList(
    getFirstChildByTagNameNS(fmtScheme, DRAWINGML_NS, "effectStyleLst"),
    colors,
  );
  const bgFills = parseFillList(
    getFirstChildByTagNameNS(fmtScheme, DRAWINGML_NS, "bgFillStyleLst"),
  );
  if (
    fills.length === 0 &&
    lines.length === 0 &&
    effects.length === 0 &&
    bgFills.length === 0
  ) {
    return undefined;
  }
  return { fills, lines, effects, bgFills };
}
