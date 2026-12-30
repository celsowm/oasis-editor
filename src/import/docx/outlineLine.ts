import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorLineDashStop,
  EditorOutlineLineStyle,
} from "@/core/model.js";
import { parseLineCap, parseLineDash } from "@/core/lineDash.js";
import {
  DRAWINGML_NS,
  getAttributeValue,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
} from "./xmlHelpers.js";

/** OOXML percentage unit: 100000 = 100%. Strict documents may use `300%`. */
function parsePercentUnits(value: string | null): number | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const percent = trimmed.endsWith("%");
  const parsed = Number.parseFloat(percent ? trimmed.slice(0, -1) : trimmed);
  if (!Number.isFinite(parsed)) return undefined;
  const units = percent ? parsed * 1000 : parsed;
  return units >= 0 ? units : undefined;
}

function parseCustomDash(
  custDash: XmlElement | null,
): EditorLineDashStop[] | undefined {
  if (!custDash) return undefined;
  const stops: EditorLineDashStop[] = [];
  for (const ds of getChildrenByTagNameNS(custDash, DRAWINGML_NS, "ds")) {
    const dash = parsePercentUnits(getAttributeValue(ds, "d"));
    const space = parsePercentUnits(getAttributeValue(ds, "sp"));
    if (dash === undefined || space === undefined) continue;
    stops.push({ dash: dash / 100000, space: space / 100000 });
  }
  return stops.length > 0 ? stops : undefined;
}

/**
 * Reads the outline styling carried by a DrawingML `a:ln` element: line cap,
 * join (with miter limit), and preset/custom dash. Colour and width are read by
 * the picture/shape callers because their source properties differ.
 */
export function parseOutlineLineStyle(ln: XmlElement): EditorOutlineLineStyle {
  const style: EditorOutlineLineStyle = {};
  const cap = parseLineCap(ln.getAttribute("cap"));
  if (cap) style.cap = cap;

  const prstDash = getFirstChildByTagNameNS(ln, DRAWINGML_NS, "prstDash");
  const preset = parseLineDash(prstDash?.getAttribute("val"));
  if (preset) style.dash = preset;

  const customDash = parseCustomDash(
    getFirstChildByTagNameNS(ln, DRAWINGML_NS, "custDash"),
  );
  if (customDash) style.customDash = customDash;

  const round = getFirstChildByTagNameNS(ln, DRAWINGML_NS, "round");
  const bevel = getFirstChildByTagNameNS(ln, DRAWINGML_NS, "bevel");
  const miter = getFirstChildByTagNameNS(ln, DRAWINGML_NS, "miter");
  if (round) {
    style.join = "round";
  } else if (bevel) {
    style.join = "bevel";
  } else if (miter) {
    style.join = "miter";
    const limit = parsePercentUnits(miter.getAttribute("lim"));
    if (limit !== undefined) style.miterLimit = limit / 100000;
  }
  return style;
}
