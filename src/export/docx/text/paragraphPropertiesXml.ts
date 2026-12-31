import { P_PR_CHILD_ORDER } from "@/ooxml/schemaOrder.js";
import { orderedPropertyFragments } from "../propertyFragmentOrder.js";
import type {
  EditorParagraphMark,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorTabStop,
  EditorNamedStyle,
  EditorTableConditionalFlags,
} from "@/core/model.js";
import {
  escapeXml,
  pointsToTwips,
  pxToTwips,
  serializeShading,
  toTwips,
} from "@/export/docx/xmlUtils.js";
import { serializeParagraphBorders } from "@/export/docx/borders.js";
import { materializeParagraphStyle } from "./styleMaterialization.js";
import { TABLE_CONDITIONAL_FLAG_ATTRIBUTES } from "@/core/docxTableMaps.js";
import { serializeRevisionMetadataAttributes } from "./revisionXml.js";
import { serializeRunProperties } from "./runPropertiesXml.js";

function serializeParagraphTabs(
  tabs: EditorTabStop[] | null | undefined,
): string {
  if (!tabs || tabs.length === 0) {
    return "";
  }

  const parts = tabs
    .map((tab): string => {
      const position = pointsToTwips(tab.position);
      if (position === null) {
        return "";
      }
      const attrs = [`w:val="${tab.type}"`, `w:pos="${position}"`];
      if (tab.leader && tab.leader !== "none") {
        attrs.push(`w:leader="${tab.leader}"`);
      } else if (tab.leader === "none") {
        attrs.push('w:leader="none"');
      }
      return `<w:tab ${attrs.join(" ")}/>`;
    })
    .filter(Boolean);

  return parts.length > 0 ? `<w:tabs>${parts.join("")}</w:tabs>` : "";
}

/**
 * Serializes `w:cnfStyle` (conditional style flags) into the 12-bit legacy
 * bitmask form (`w:val`). Flag order matches `TABLE_CONDITIONAL_FLAG_ATTRIBUTES`,
 * the same order used by the import parser. Returns "" when no flags are set.
 */
function serializeConditionalStyle(
  flags: EditorTableConditionalFlags | null | undefined,
): string {
  if (!flags) {
    return "";
  }
  const bits = TABLE_CONDITIONAL_FLAG_ATTRIBUTES.map(([, key]): string =>
    flags[key] ? "1" : "0",
  ).join("");
  return `<w:cnfStyle w:val="${bits}"/>`;
}

/**
 * Serializes the paragraph decoration elements (CJK typography, RTL, legacy and
 * positional flags, plus non-drop-cap `w:framePr`). Explicit overrides can
 * re-enable a property disabled by the paragraph style. The
 * `w:pBdr` `between`/`bar` edges are emitted by `serializeParagraphBorders`.
 *
 * Generated property fragments are ordered by the WML schema before emission.
 */
function serializeParagraphDecorations(
  style: EditorParagraphStyle,
  direct: EditorParagraphStyle = style,
): string[] {
  const parts: string[] = [];
  if (style.framePrXml) {
    parts.push(style.framePrXml);
  }
  if (style.suppressLineNumbers) {
    parts.push("<w:suppressLineNumbers/>");
  }
  if (style.suppressAutoHyphens) {
    parts.push("<w:suppressAutoHyphens/>");
  }
  if (style.bidi) {
    parts.push("<w:bidi/>");
  } else if (direct.bidi === false) {
    parts.push('<w:bidi w:val="0"/>');
  }
  // Emit the default value when it overrides an inherited setting.
  if (style.topLinePunct) {
    parts.push("<w:topLinePunct/>");
  }
  for (const key of [
    "kinsoku",
    "wordWrap",
    "overflowPunct",
    "autoSpaceDE",
    "autoSpaceDN",
    "adjustRightInd",
    "snapToGrid",
  ] as const) {
    if (style[key] === false) parts.push(`<w:${key} w:val="0"/>`);
    else if (direct[key] === true) parts.push(`<w:${key}/>`);
  }
  if (style.textAlignment) {
    parts.push(`<w:textAlignment w:val="${style.textAlignment}"/>`);
  }
  if (style.textboxTightWrap) {
    parts.push(`<w:textboxTightWrap w:val="${style.textboxTightWrap}"/>`);
  }
  if (style.divId != null) {
    parts.push(`<w:divId w:val="${style.divId}"/>`);
  }
  const cnfStyle = serializeConditionalStyle(style.conditionalStyle);
  if (cnfStyle) {
    parts.push(cnfStyle);
  }
  return parts;
}

function serializeParagraphPropertyRevision(
  revision: NonNullable<EditorParagraphStyle["propertyRevision"]>,
): string {
  const {
    propertyRevision: _nestedRevision,
    styleId,
    ...previous
  } = revision.previous;
  const serialized = serializeParagraphStyleXml(previous);
  const inner = serialized
    ? serialized.slice("<w:pPr>".length, -"</w:pPr>".length)
    : "";
  const styleXml = styleId ? `<w:pStyle w:val="${escapeXml(styleId)}"/>` : "";
  return (
    `<w:pPrChange ${serializeRevisionMetadataAttributes(revision)}>` +
    `<w:pPr>${styleXml}${inner}</w:pPr></w:pPrChange>`
  );
}

/**
 * OOXML `ST_Jc` has no `justify` member: full justification is spelled `both`.
 * The model uses `justify`, so normalize on the way out.
 */
function toDocxJustification(align: EditorParagraphStyle["align"]): string {
  return align === "justify" ? "both" : String(align);
}

function serializeIndent(style: EditorParagraphStyle): string {
  const attrs: string[] = [];
  for (const key of ["left", "right", "firstLine", "hanging"] as const) {
    const chars = style.indentChars?.[key];
    if (chars !== undefined) {
      attrs.push(`w:${key}Chars="${chars}"`);
      continue;
    }
    const value =
      key === "left"
        ? style.indentLeft
        : key === "right"
          ? style.indentRight
          : key === "firstLine"
            ? style.indentFirstLine
            : style.indentHanging;
    const twips = toTwips(value);
    if (twips !== null) attrs.push(`w:${key}="${twips}"`);
  }
  return attrs.length ? `<w:ind ${attrs.join(" ")}/>` : "";
}

/** Serializes paragraph properties for a style definition or a revision. */
export function serializeParagraphStyleXml(
  style: EditorParagraphStyle,
  numPrXml?: string,
): string {
  const parts: string[] = [];
  if (numPrXml) parts.push(numPrXml);
  else if (style.suppressNumbering)
    parts.push('<w:numPr><w:numId w:val="0"/></w:numPr>');

  if (style.align) {
    parts.push(`<w:jc w:val="${toDocxJustification(style.align)}"/>`);
  }

  if (
    style.spacingBefore !== undefined ||
    style.spacingAfter !== undefined ||
    style.beforeAutospacing !== undefined ||
    style.afterAutospacing !== undefined ||
    style.lineHeight !== undefined
  ) {
    const attrs: string[] = [];
    const before = toTwips(style.spacingBefore);
    const after = toTwips(style.spacingAfter);
    if (style.beforeAutospacing !== undefined) {
      attrs.push(
        `w:beforeAutospacing="${style.beforeAutospacing ? "1" : "0"}"`,
      );
    }
    if (style.afterAutospacing !== undefined) {
      attrs.push(`w:afterAutospacing="${style.afterAutospacing ? "1" : "0"}"`);
    }
    const hasLineHeight =
      style.lineHeight !== undefined &&
      style.lineHeight !== null &&
      Number.isFinite(style.lineHeight);
    const isAbsoluteRule =
      style.lineRule === "exact" || style.lineRule === "atLeast";
    const line = hasLineHeight
      ? isAbsoluteRule
        ? pxToTwips(style.lineHeight as number, 0)
        : Math.round((style.lineHeight as number) * 240)
      : null;
    if (before !== null) attrs.push(`w:before="${before}"`);
    if (after !== null) attrs.push(`w:after="${after}"`);
    if (line !== null) attrs.push(`w:line="${line}"`);
    if (line !== null && isAbsoluteRule) {
      attrs.push(`w:lineRule="${style.lineRule}"`);
    }
    if (attrs.length > 0) parts.push(`<w:spacing ${attrs.join(" ")}/>`);
  }

  const indent = serializeIndent(style);
  if (indent) parts.push(indent);

  const tabs = serializeParagraphTabs(style.tabs);
  if (tabs) {
    parts.push(tabs);
  }

  if (style.pageBreakBefore) parts.push("<w:pageBreakBefore/>");
  if (style.keepWithNext) parts.push("<w:keepNext/>");
  if (style.keepLinesTogether) parts.push("<w:keepLines/>");
  if (style.widowControl === false) parts.push('<w:widowControl w:val="0"/>');
  if (style.contextualSpacing) parts.push("<w:contextualSpacing/>");
  else if (style.contextualSpacing === false)
    parts.push('<w:contextualSpacing w:val="0"/>');
  if (style.mirrorIndents) parts.push("<w:mirrorIndents/>");

  const paragraphBorders = serializeParagraphBorders(style);
  if (paragraphBorders) {
    parts.push(paragraphBorders);
  }
  if (style.shading || style.shadingPattern) {
    parts.push(
      serializeShading(style.shading ?? undefined, style.shadingPattern),
    );
  }
  if (style.textDirection) {
    parts.push(`<w:textDirection w:val="${style.textDirection}"/>`);
  }
  if (style.outlineLevel != null) {
    parts.push(`<w:outlineLvl w:val="${style.outlineLevel}"/>`);
  }

  parts.push(...serializeParagraphDecorations(style));

  if (style.propertyRevision) {
    parts.push(serializeParagraphPropertyRevision(style.propertyRevision));
  }

  return parts.length > 0
    ? `<w:pPr>${orderedPropertyFragments(parts, P_PR_CHILD_ORDER)}</w:pPr>`
    : "";
}

function serializeParagraphMark(mark: EditorParagraphMark): string {
  const parts: string[] = [];
  if (mark.revision) {
    const tag =
      mark.revision.move === "from"
        ? "moveFrom"
        : mark.revision.move === "to"
          ? "moveTo"
          : mark.revision.type === "delete"
            ? "del"
            : "ins";
    parts.push(
      `<w:${tag} ${serializeRevisionMetadataAttributes(mark.revision)}/>`,
    );
  }
  const styleXml = serializeRunProperties(mark.style);
  if (styleXml) {
    parts.push(styleXml.slice("<w:rPr>".length, -"</w:rPr>".length));
  }
  return parts.length > 0 ? `<w:rPr>${parts.join("")}</w:rPr>` : "";
}

export function serializeParagraphProperties(
  paragraph: EditorParagraphNode,
  numberingInfo: Map<string, { numId: number; level: number }>,
  styles?: Record<string, EditorNamedStyle>,
  overrides?: { align?: EditorParagraphStyle["align"] },
  inTable = false,
): string {
  const parts: string[] = [];
  const style = materializeParagraphStyle(paragraph, styles);
  // A cell's table style may override document defaults. Emitting those
  // defaults as direct formatting would change the cascade on the next import.
  if (inTable) {
    style.lineHeight = paragraph.style?.lineHeight;
    style.lineRule = paragraph.style?.lineRule;
    style.spacingBefore = paragraph.style?.spacingBefore;
    style.spacingAfter = paragraph.style?.spacingAfter;
    style.beforeAutospacing = paragraph.style?.beforeAutospacing;
    style.afterAutospacing = paragraph.style?.afterAutospacing;
  }
  const align = paragraph.style?.align ?? overrides?.align ?? style.align;

  if (paragraph.style?.styleId) {
    parts.push(`<w:pStyle w:val="${escapeXml(paragraph.style.styleId)}"/>`);
  }

  if (align) {
    parts.push(`<w:jc w:val="${toDocxJustification(align)}"/>`);
  }

  if (
    style.spacingBefore !== undefined ||
    style.spacingAfter !== undefined ||
    style.beforeAutospacing !== undefined ||
    style.afterAutospacing !== undefined ||
    style.lineHeight !== undefined
  ) {
    const attrs: string[] = [];
    const before = toTwips(style.spacingBefore);
    const after = toTwips(style.spacingAfter);
    if (style.beforeAutospacing !== undefined) {
      attrs.push(
        `w:beforeAutospacing="${style.beforeAutospacing ? "1" : "0"}"`,
      );
    }
    if (style.afterAutospacing !== undefined) {
      attrs.push(`w:afterAutospacing="${style.afterAutospacing ? "1" : "0"}"`);
    }
    const hasLineHeight =
      style.lineHeight !== undefined &&
      style.lineHeight !== null &&
      Number.isFinite(style.lineHeight);
    const isAbsoluteRule =
      style.lineRule === "exact" || style.lineRule === "atLeast";
    // For exact/atLeast, lineHeight is an absolute px height → emit twips with
    // the rule. Otherwise lineHeight is a multiplier → 240ths of a line (auto).
    const line = hasLineHeight
      ? isAbsoluteRule
        ? pxToTwips(style.lineHeight as number, 0)
        : Math.round((style.lineHeight as number) * 240)
      : null;
    if (before !== null) attrs.push(`w:before="${before}"`);
    if (after !== null) attrs.push(`w:after="${after}"`);
    if (line !== null) attrs.push(`w:line="${line}"`);
    if (line !== null && isAbsoluteRule) {
      attrs.push(`w:lineRule="${style.lineRule}"`);
    }
    if (attrs.length > 0) parts.push(`<w:spacing ${attrs.join(" ")}/>`);
  }

  const indent = serializeIndent(style);
  if (indent) parts.push(indent);

  const tabs = serializeParagraphTabs(style.tabs);
  if (tabs) {
    parts.push(tabs);
  }

  if (style.pageBreakBefore) parts.push("<w:pageBreakBefore/>");
  if (style.keepWithNext) parts.push("<w:keepNext/>");
  if (style.keepLinesTogether) parts.push("<w:keepLines/>");
  if (style.widowControl === false) parts.push('<w:widowControl w:val="0"/>');
  if (style.contextualSpacing) parts.push("<w:contextualSpacing/>");
  else if (paragraph.style?.contextualSpacing === false)
    parts.push('<w:contextualSpacing w:val="0"/>');
  if (style.mirrorIndents) parts.push("<w:mirrorIndents/>");

  const paragraphBorders = serializeParagraphBorders(style);
  if (paragraphBorders) {
    parts.push(paragraphBorders);
  }
  if (style.shading || style.shadingPattern) {
    parts.push(
      serializeShading(style.shading ?? undefined, style.shadingPattern),
    );
  }
  if (style.textDirection) {
    parts.push(`<w:textDirection w:val="${style.textDirection}"/>`);
  }
  if (style.outlineLevel != null) {
    parts.push(`<w:outlineLvl w:val="${style.outlineLevel}"/>`);
  }

  parts.push(...serializeParagraphDecorations(style, paragraph.style ?? {}));

  const numbering = numberingInfo.get(paragraph.id);
  const numberingChange = paragraph.numberingRevision
    ? `<w:numberingChange ${serializeRevisionMetadataAttributes(
        paragraph.numberingRevision,
      )}${
        paragraph.numberingRevision.original !== undefined
          ? ` w:original="${escapeXml(paragraph.numberingRevision.original)}"`
          : ""
      }/>`
    : "";
  if (numbering || numberingChange || style.suppressNumbering) {
    const currentNumbering = numbering
      ? `<w:ilvl w:val="${numbering.level}"/><w:numId w:val="${numbering.numId}"/>`
      : style.suppressNumbering
        ? '<w:numId w:val="0"/>'
        : "";
    parts.push(`<w:numPr>${currentNumbering}${numberingChange}</w:numPr>`);
  }

  if (paragraph.mark) {
    const markXml = serializeParagraphMark(paragraph.mark);
    if (markXml) parts.push(markXml);
  }

  if (paragraph.style?.propertyRevision) {
    parts.push(
      serializeParagraphPropertyRevision(paragraph.style.propertyRevision),
    );
  }

  return parts.length > 0
    ? `<w:pPr>${orderedPropertyFragments(parts, P_PR_CHILD_ORDER)}</w:pPr>`
    : "";
}
