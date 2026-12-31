import { type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorBorderStyle } from "@/core/model.js";
import { roundTo } from "@/utils/round.js";
import {
  WORD_NS,
  getAttributeValue,
  getFirstChildByTagNameNS,
} from "./xmlHelpers.js";
import { normalizeImportedHexColor } from "./units.js";

/**
 * Parses a single OOXML border element (`<w:top>`, `<w:left>`, ...) into the
 * editor's `EditorBorderStyle`. Shared by table-cell borders (`w:tcBorders`) and
 * paragraph borders (`w:pBdr`) so both stay in sync.
 *
 * `w:sz` is in eighths of a point; an explicit `nil`/`none` value yields a
 * zero-width "none" border so callers can distinguish "no border" from "absent".
 */
export function parseDocxBorder(
  borderNode: XmlElement | null,
): EditorBorderStyle | undefined {
  if (!borderNode) {
    return undefined;
  }

  const value = getAttributeValue(borderNode, "val");
  if (value === "nil" || value === "none") {
    return { width: 0, type: "none", color: "transparent" };
  }

  const size = Number(getAttributeValue(borderNode, "sz"));
  const width = Number.isFinite(size) && size > 0 ? roundTo(size / 8, 4) : 0.75;
  const color =
    normalizeImportedHexColor(getAttributeValue(borderNode, "color")) ??
    "#000000";
  const normalizedValue = value?.toLowerCase() ?? "single";
  const type =
    normalizedValue.includes("dotted") || normalizedValue.includes("dot")
      ? "dotted"
      : normalizedValue.includes("dash")
        ? "dashed"
        : "solid";

  const sourceStyle =
    normalizedValue === "single" ||
    normalizedValue === "dotted" ||
    normalizedValue === "dashed" ||
    normalizedValue === "nil" ||
    normalizedValue === "none"
      ? undefined
      : (value ?? undefined);
  return {
    width,
    type,
    color,
    ...(sourceStyle ? { sourceStyle } : {}),
  };
}

export interface EditorBoxBorders {
  borderTop?: EditorBorderStyle;
  borderRight?: EditorBorderStyle;
  borderBottom?: EditorBorderStyle;
  borderLeft?: EditorBorderStyle;
  borderStart?: EditorBorderStyle;
  borderEnd?: EditorBorderStyle;
  borderTopLeftToBottomRight?: EditorBorderStyle;
  borderTopRightToBottomLeft?: EditorBorderStyle;
  /** `w:pBdr/w:between`: border between adjacent matching paragraphs. */
  borderBetween?: EditorBorderStyle;
  /** `w:pBdr/w:bar`: vertical bar border at the paragraph's leading edge. */
  borderBar?: EditorBorderStyle;
}

export interface EditorTableBorders extends EditorBoxBorders {
  borderInsideH?: EditorBorderStyle;
  borderInsideV?: EditorBorderStyle;
}

/**
 * Parses the four edges of a border container (`w:tcBorders` for cells or
 * `w:pBdr` for paragraphs) into the editor's four `border*` fields.
 */
export function parseDocxBoxBorders(
  container: XmlElement | null,
): EditorBoxBorders {
  if (!container) {
    return {};
  }

  return {
    borderTop: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "top"),
    ),
    borderRight: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "right"),
    ),
    borderBottom: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "bottom"),
    ),
    borderLeft: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "left"),
    ),
    borderStart: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "start"),
    ),
    borderEnd: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "end"),
    ),
    borderTopLeftToBottomRight: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "tl2br"),
    ),
    borderTopRightToBottomLeft: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "tr2bl"),
    ),
    borderBetween: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "between"),
    ),
    borderBar: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "bar"),
    ),
  };
}

/**
 * Parses `w:tblBorders` (6 edges: top/right/bottom/left + insideH/insideV)
 * into `EditorTableBorders`. Used to propagate table-level border defaults to
 * cells that have no explicit `w:tcBorders` override for that edge.
 */
export function parseDocxTableBorders(
  container: XmlElement | null,
): EditorTableBorders {
  if (!container) {
    return {};
  }

  return {
    ...parseDocxBoxBorders(container),
    borderInsideH: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "insideH"),
    ),
    borderInsideV: parseDocxBorder(
      getFirstChildByTagNameNS(container, WORD_NS, "insideV"),
    ),
  };
}
