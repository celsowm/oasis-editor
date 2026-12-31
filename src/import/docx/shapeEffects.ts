import type { Element as XmlElement } from "@xmldom/xmldom";
import type { EditorShapeEffects } from "@/core/model.js";
import type { ThemeColorMap } from "./themeColors.js";
import { DRAWINGML_NS, findElementDeep } from "./xmlHelpers.js";
import { normalizeHexColor } from "./runs/units.js";
import { parseOptionalInt } from "./runs/units.js";
import { EMU_PER_PT, OOXML_ROTATION_UNITS } from "./runs/units.js";

export function parseShapeEffectColor(
  container: XmlElement,
  colors?: ThemeColorMap,
  placeholderColor?: string,
): { color: string; alpha?: number } | undefined {
  const srgb = findElementDeep(container, "srgbClr");
  let color: string | null | undefined;
  let colorElement: XmlElement | undefined;
  if (srgb) {
    color = normalizeHexColor(srgb.getAttribute("val"));
    colorElement = srgb;
  } else {
    const scheme = findElementDeep(container, "schemeClr");
    if (scheme) {
      const token = scheme.getAttribute("val") ?? "";
      const slot =
        (
          { tx1: "dk1", bg1: "lt1", tx2: "dk2", bg2: "lt2" } as Record<
            string,
            string
          >
        )[token] ?? token;
      color =
        token === "phClr" && placeholderColor
          ? normalizeHexColor(placeholderColor)
          : colors?.[slot as keyof ThemeColorMap];
      colorElement = scheme;
    }
  }
  if (!color) return undefined;
  let alpha: number | undefined;
  if (colorElement) {
    for (let i = 0; i < colorElement.childNodes.length; i += 1) {
      const node = colorElement.childNodes[i];
      if (node?.nodeType !== node.ELEMENT_NODE) continue;
      const child = node as XmlElement;
      if (child.namespaceURI === DRAWINGML_NS && child.localName === "alpha") {
        const raw = Number(child.getAttribute("val"));
        if (Number.isFinite(raw)) {
          alpha = Math.max(0, Math.min(1, raw / 100000));
        }
      }
    }
  }
  return { color, ...(alpha !== undefined ? { alpha } : {}) };
}

export function parseShapeEffects(
  effectLst: XmlElement,
  colors?: ThemeColorMap,
  placeholderColor?: string,
): EditorShapeEffects | undefined {
  const effects: EditorShapeEffects = {};
  for (let i = 0; i < effectLst.childNodes.length; i += 1) {
    const node = effectLst.childNodes[i];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const el = node as XmlElement;
    if (el.namespaceURI !== DRAWINGML_NS) continue;
    if (el.localName === "outerShdw") {
      const color = parseShapeEffectColor(el, colors, placeholderColor);
      if (!color) continue;
      const blur = parseOptionalInt(el.getAttribute("blurRad"));
      const dist = parseOptionalInt(el.getAttribute("dist"));
      const dir = parseOptionalInt(el.getAttribute("dir"));
      effects.outerShadow = {
        ...color,
        blurPt: blur !== undefined ? blur / EMU_PER_PT : 0,
        distPt: dist !== undefined ? dist / EMU_PER_PT : 0,
        dirDeg: dir !== undefined ? dir / OOXML_ROTATION_UNITS : 0,
      };
    } else if (el.localName === "glow") {
      const color = parseShapeEffectColor(el, colors, placeholderColor);
      if (!color) continue;
      const rad = parseOptionalInt(el.getAttribute("rad"));
      effects.glow = {
        ...color,
        radiusPt: rad !== undefined ? rad / EMU_PER_PT : 0,
      };
    } else if (el.localName === "softEdge") {
      const rad = parseOptionalInt(el.getAttribute("rad"));
      if (rad !== undefined) effects.softEdge = { radiusPt: rad / EMU_PER_PT };
    }
  }
  return Object.keys(effects).length > 0 ? effects : undefined;
}
