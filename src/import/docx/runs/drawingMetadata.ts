import type { Element as XmlElement } from "@xmldom/xmldom";
import type {
  EditorDrawingRelativeSize,
  EditorTextWarp,
} from "@/core/model.js";
import {
  getRelationshipMetadata,
  isRelationshipType,
  HYPERLINK_RELATIONSHIP_TYPE,
} from "../relationships.js";
import {
  MAX_TEXT_WARP_ADJUSTMENTS,
  clampTextWarpAdjustmentValue,
  isValidTextWarpAdjustmentName,
  isValidTextWarpPreset,
} from "@/ooxml/word/textWarp.js";

export const WP14_DRAWING_NS =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing";
export const DECORATIVE_EXT_URI = "{C183D7F6-B498-43B3-948B-1728B52AA6E4}";
export const DECORATIVE_NS =
  "http://schemas.microsoft.com/office/drawing/2017/decorative";

/** WordCraft `RelSize::MAX_PCT`: a larger share is read as ten times the base. */
export const MAX_RELATIVE_SIZE_PCT = 1_000_000;
const MAX_DRAWING_LINK_LENGTH = 8 << 10;

type SizeFrom = EditorDrawingRelativeSize["from"];

function children(el: XmlElement): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < el.childNodes.length; i += 1) {
    const node = el.childNodes[i];
    if (node?.nodeType === 1) result.push(node as XmlElement);
  }
  return result;
}

function directChild(
  el: XmlElement | undefined | null,
  localName: string,
  namespaceUri?: string,
): XmlElement | undefined {
  if (!el) return undefined;
  for (const child of children(el)) {
    if (child.localName !== localName && child.nodeName !== localName) continue;
    if (
      namespaceUri !== undefined &&
      child.namespaceURI &&
      child.namespaceURI !== namespaceUri
    )
      continue;
    return child;
  }
  return undefined;
}

function directChildren(
  el: XmlElement | undefined | null,
  localName: string,
  namespaceUri?: string,
): XmlElement[] {
  if (!el) return [];
  return children(el).filter((child) => {
    if (child.localName !== localName && child.nodeName !== localName)
      return false;
    if (
      namespaceUri !== undefined &&
      child.namespaceURI &&
      child.namespaceURI !== namespaceUri
    )
      return false;
    return true;
  });
}

/** WordCraft `is_off_val`: only these explicit values turn a flag off. */
export function isOnOffFalse(value: string | null | undefined): boolean {
  if (value === null || value === undefined) return false;
  const trimmed = value.trim();
  return (
    trimmed === "0" ||
    trimmed === "false" ||
    trimmed === "off" ||
    trimmed === "False" ||
    trimmed === "FALSE"
  );
}

function getRelationshipId(
  el: XmlElement,
  localName: string,
): string | undefined {
  for (let i = 0; i < el.attributes.length; i += 1) {
    const attr = el.attributes[i];
    if (!attr) continue;
    if (attr.localName === localName || attr.name === `r:${localName}`)
      return attr.value;
  }
  return undefined;
}

export function getDrawingFrame(drawing: XmlElement): XmlElement | undefined {
  return (
    directChild(drawing, "inline") ??
    directChild(drawing, "anchor") ??
    undefined
  );
}

function parseDecorative(docPr: XmlElement | undefined): boolean {
  if (!docPr) return false;
  const extLst = directChild(docPr, "extLst");
  for (const ext of directChildren(extLst, "ext")) {
    const uri = ext.getAttribute("uri");
    if (!uri || uri.toUpperCase() !== DECORATIVE_EXT_URI.toUpperCase())
      continue;
    for (const child of children(ext)) {
      if (child.localName !== "decorative" && child.nodeName !== "decorative")
        continue;
      const val = child.getAttribute("val");
      if (val !== null && !isOnOffFalse(val)) return true;
    }
  }
  return false;
}

function parseDrawingDocPrLink(
  docPr: XmlElement | undefined,
  relsMap: Map<string, string>,
): string | undefined {
  if (!docPr) return undefined;
  const click = directChild(docPr, "hlinkClick");
  if (!click) return undefined;
  const relId = getRelationshipId(click, "id");
  if (!relId) return undefined;
  const rel = getRelationshipMetadata(relsMap, relId);
  if (!rel || !rel.external) return undefined;
  if (!isRelationshipType(rel.type, HYPERLINK_RELATIONSHIP_TYPE))
    return undefined;
  const target = rel.target.trim();
  if (
    !target.length ||
    Buffer.byteLength(target, "utf8") > MAX_DRAWING_LINK_LENGTH
  )
    return undefined;
  return target;
}

function parseSizeFrom(
  value: string,
  horizontal: boolean,
): SizeFrom | undefined {
  switch (value) {
    case "margin":
      return "margin";
    case "page":
      return "page";
    case "leftMargin":
      return horizontal ? "leftMargin" : undefined;
    case "rightMargin":
      return horizontal ? "rightMargin" : undefined;
    case "topMargin":
      return horizontal ? undefined : "topMargin";
    case "bottomMargin":
      return horizontal ? undefined : "bottomMargin";
    case "insideMargin":
      return "insideMargin";
    case "outsideMargin":
      return "outsideMargin";
    default:
      return undefined;
  }
}

function parseUnsignedInt(text: string | null | undefined): number | undefined {
  if (text === null || text === undefined) return undefined;
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return undefined;
  return Math.min(value, MAX_RELATIVE_SIZE_PCT);
}

function parseRelativeSize(
  frame: XmlElement,
  localName: "sizeRelH" | "sizeRelV",
  horizontal: boolean,
): EditorDrawingRelativeSize | undefined {
  const el = directChildren(frame, localName, WP14_DRAWING_NS).at(-1);
  if (!el) return undefined;
  const from = parseSizeFrom(el.getAttribute("relativeFrom") ?? "", horizontal);
  if (!from) return undefined;
  const pctElement = directChild(
    el,
    horizontal ? "pctWidth" : "pctHeight",
    WP14_DRAWING_NS,
  );
  const pct = parseUnsignedInt(pctElement?.textContent);
  if (pct === undefined) return undefined;
  return { from, pct };
}

export interface ParsedDrawingMetadata {
  hidden?: boolean;
  decorative?: boolean;
  hyperlink?: string;
  relativeWidth?: EditorDrawingRelativeSize;
  relativeHeight?: EditorDrawingRelativeSize;
}

/**
 * Reads the metadata shared by `wp:inline`/`wp:anchor` drawings: `wp:docPr`
 * hidden/decorative/direct hyperlink, and anchored `wp14:sizeRelH/V`.
 */
export function parseDrawingMetadata(
  frame: XmlElement,
  relsMap: Map<string, string>,
): ParsedDrawingMetadata {
  const docPr = directChild(frame, "docPr");
  const hiddenAttr = docPr?.getAttribute("hidden");
  const hidden = hiddenAttr !== null && !isOnOffFalse(hiddenAttr);
  const decorative = parseDecorative(docPr);
  const hyperlink = parseDrawingDocPrLink(docPr, relsMap);
  const result: ParsedDrawingMetadata = {};
  if (hidden) result.hidden = true;
  if (decorative) result.decorative = true;
  if (hyperlink) result.hyperlink = hyperlink;
  if (frame.localName === "anchor") {
    const relativeWidth = parseRelativeSize(frame, "sizeRelH", true);
    const relativeHeight = parseRelativeSize(frame, "sizeRelV", false);
    if (relativeWidth) result.relativeWidth = relativeWidth;
    if (relativeHeight) result.relativeHeight = relativeHeight;
  }
  return result;
}

function parseAdjustmentValue(
  formula: string | null | undefined,
): number | undefined {
  if (formula === null || formula === undefined) return undefined;
  const trimmed = formula.trim();
  if (!trimmed.startsWith("val")) return undefined;
  const rest = trimmed.slice(3).trim();
  if (!/^-?\d+$/.test(rest)) return undefined;
  const value = Number(rest);
  return Number.isFinite(value) ? value : undefined;
}

/** Reads `a:prstTxWarp` from a `wps:bodyPr` element. Unknown presets are dropped. */
export function parseTextWarp(
  bodyPr: XmlElement | undefined,
): EditorTextWarp | undefined {
  if (!bodyPr) return undefined;
  const el = directChild(bodyPr, "prstTxWarp");
  if (!el) return undefined;
  const preset = el.getAttribute("prst");
  if (!preset || !isValidTextWarpPreset(preset)) return undefined;
  const adjustments: Record<string, number> = {};
  let count = 0;
  const avLst = directChild(el, "avLst");
  for (const gd of directChildren(avLst, "gd")) {
    const name = gd.getAttribute("name");
    if (!name || !isValidTextWarpAdjustmentName(name)) continue;
    const value = parseAdjustmentValue(gd.getAttribute("fmla"));
    if (value === undefined) continue;
    const clamped = clampTextWarpAdjustmentValue(value);
    if (Object.prototype.hasOwnProperty.call(adjustments, name)) {
      adjustments[name] = clamped;
    } else if (count < MAX_TEXT_WARP_ADJUSTMENTS) {
      adjustments[name] = clamped;
      count += 1;
    }
  }
  return Object.keys(adjustments).length > 0
    ? { preset, adjustments }
    : { preset };
}
