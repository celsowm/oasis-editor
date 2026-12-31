import { type Element as XmlElement, XMLSerializer } from "@xmldom/xmldom";
import type { EditorParagraphStyle, EditorTabStop } from "@/core/model.js";
import { DEFAULT_EDITOR_STYLES } from "@/core/editorState.js";
import { resolveEffectiveParagraphStyle } from "@/core/model.js";
import { roundTo } from "@/utils/round.js";
import {
  WORD_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getAttributeValue,
  parseOnOffProperty,
  parseStyleIdProperty,
  parseTextDirection,
  isWordTrue,
} from "./xmlHelpers.js";
import {
  twipsToPx,
  twipsToPoints,
  DOCX_IMPLICIT_SINGLE_LINE_HEIGHT,
} from "./units.js";
import { parseDocxBoxBorders } from "./borders.js";
import { parseTableConditionalFlags } from "./tableProperties.js";
import {
  stripUndefined,
  emptyOrUndefined,
  parseShading,
} from "./styleUtils.js";
import { type ThemeColorMap } from "./themeColors.js";
import { parseRevisionMetadata } from "./revisionMetadata.js";

export function normalizeImportedParagraphStyle(
  style: EditorParagraphStyle | undefined,
): EditorParagraphStyle | undefined {
  if (!style) {
    return undefined;
  }

  const effective = resolveEffectiveParagraphStyle(
    style,
    DEFAULT_EDITOR_STYLES,
  );
  const defaultEffective = resolveEffectiveParagraphStyle(
    undefined,
    DEFAULT_EDITOR_STYLES,
  );

  const normalized = stripUndefined({
    styleId: style.styleId,
    suppressNumbering: style.suppressNumbering,
    align:
      style.align !== undefined || effective.align !== defaultEffective.align
        ? effective.align
        : undefined,
    // Direct spacing overrides the document's own styles, even when it
    // happens to match the editor's blank-document defaults.
    spacingBefore: style.spacingBefore,
    spacingAfter: style.spacingAfter,
    beforeAutospacing:
      style.beforeAutospacing !== undefined ||
      effective.beforeAutospacing !== defaultEffective.beforeAutospacing
        ? effective.beforeAutospacing
        : undefined,
    afterAutospacing:
      style.afterAutospacing !== undefined ||
      effective.afterAutospacing !== defaultEffective.afterAutospacing
        ? effective.afterAutospacing
        : undefined,
    contextualSpacing:
      style.contextualSpacing !== undefined ||
      effective.contextualSpacing !== defaultEffective.contextualSpacing
        ? effective.contextualSpacing
        : undefined,
    lineHeight: style.lineHeight,
    lineRule: effective.lineRule ?? undefined,
    lineGridPitch: style.lineGridPitch ?? undefined,
    snapToGrid:
      style.snapToGrid !== undefined ||
      effective.snapToGrid !== defaultEffective.snapToGrid
        ? effective.snapToGrid
        : undefined,
    indentChars: style.indentChars,
    indentLeft:
      style.indentLeft !== undefined ||
      effective.indentLeft !== defaultEffective.indentLeft
        ? effective.indentLeft
        : undefined,
    indentRight:
      style.indentRight !== undefined ||
      effective.indentRight !== defaultEffective.indentRight
        ? effective.indentRight
        : undefined,
    indentFirstLine:
      style.indentFirstLine !== undefined ||
      effective.indentFirstLine !== defaultEffective.indentFirstLine
        ? effective.indentFirstLine
        : undefined,
    indentHanging:
      style.indentHanging !== undefined ||
      effective.indentHanging !== defaultEffective.indentHanging
        ? effective.indentHanging
        : undefined,
    mirrorIndents:
      style.mirrorIndents !== undefined ||
      effective.mirrorIndents !== defaultEffective.mirrorIndents
        ? effective.mirrorIndents
        : undefined,
    pageBreakBefore:
      style.pageBreakBefore !== undefined ||
      effective.pageBreakBefore !== defaultEffective.pageBreakBefore
        ? effective.pageBreakBefore
        : undefined,
    keepWithNext:
      style.keepWithNext !== undefined ||
      effective.keepWithNext !== defaultEffective.keepWithNext
        ? effective.keepWithNext
        : undefined,
    keepLinesTogether:
      style.keepLinesTogether !== undefined ||
      effective.keepLinesTogether !== defaultEffective.keepLinesTogether
        ? effective.keepLinesTogether
        : undefined,
    widowControl:
      style.widowControl !== undefined ||
      effective.widowControl !== defaultEffective.widowControl
        ? effective.widowControl
        : undefined,
    shading: style.shading ?? undefined,
    shadingPattern: style.shadingPattern ?? undefined,
    borderTop: style.borderTop ?? undefined,
    borderRight: style.borderRight ?? undefined,
    borderBottom: style.borderBottom ?? undefined,
    borderLeft: style.borderLeft ?? undefined,
    tabs: style.tabs ?? undefined,
    textDirection: style.textDirection ?? undefined,
    outlineLevel: style.outlineLevel ?? undefined,
    suppressLineNumbers:
      style.suppressLineNumbers !== undefined ||
      effective.suppressLineNumbers !== defaultEffective.suppressLineNumbers
        ? effective.suppressLineNumbers
        : undefined,
    suppressAutoHyphens:
      style.suppressAutoHyphens !== undefined ||
      effective.suppressAutoHyphens !== defaultEffective.suppressAutoHyphens
        ? effective.suppressAutoHyphens
        : undefined,
    bidi:
      style.bidi !== undefined || effective.bidi !== defaultEffective.bidi
        ? effective.bidi
        : undefined,
    kinsoku:
      style.kinsoku !== undefined ||
      effective.kinsoku !== defaultEffective.kinsoku
        ? effective.kinsoku
        : undefined,
    wordWrap:
      style.wordWrap !== undefined ||
      effective.wordWrap !== defaultEffective.wordWrap
        ? effective.wordWrap
        : undefined,
    overflowPunct:
      style.overflowPunct !== undefined ||
      effective.overflowPunct !== defaultEffective.overflowPunct
        ? effective.overflowPunct
        : undefined,
    topLinePunct:
      style.topLinePunct !== undefined ||
      effective.topLinePunct !== defaultEffective.topLinePunct
        ? effective.topLinePunct
        : undefined,
    autoSpaceDE:
      style.autoSpaceDE !== undefined ||
      effective.autoSpaceDE !== defaultEffective.autoSpaceDE
        ? effective.autoSpaceDE
        : undefined,
    autoSpaceDN:
      style.autoSpaceDN !== undefined ||
      effective.autoSpaceDN !== defaultEffective.autoSpaceDN
        ? effective.autoSpaceDN
        : undefined,
    adjustRightInd:
      style.adjustRightInd !== undefined ||
      effective.adjustRightInd !== defaultEffective.adjustRightInd
        ? effective.adjustRightInd
        : undefined,
    textAlignment: style.textAlignment ?? undefined,
    textboxTightWrap: style.textboxTightWrap ?? undefined,
    divId: style.divId ?? undefined,
    conditionalStyle: style.conditionalStyle ?? undefined,
    borderBetween: style.borderBetween ?? undefined,
    borderBar: style.borderBar ?? undefined,
    framePrXml: style.framePrXml ?? undefined,
    propertyRevision: style.propertyRevision
      ? {
          ...style.propertyRevision,
          previous:
            normalizeImportedParagraphStyle(style.propertyRevision.previous) ??
            {},
        }
      : undefined,
  });

  return normalized;
}

export function withDocxImplicitSingleLineHeight(
  style: EditorParagraphStyle | undefined,
): EditorParagraphStyle {
  if (style?.lineHeight !== undefined) {
    return style;
  }
  return {
    ...(style ?? {}),
    lineHeight: DOCX_IMPLICIT_SINGLE_LINE_HEIGHT,
  };
}

export interface ParagraphAutospacingFlags {
  before: boolean;
  after: boolean;
}

/**
 * Reads Word's "auto spacing" flags (`w:beforeAutospacing` / `w:afterAutospacing`)
 * from a paragraph's `<w:spacing>` element. When these are set, Word ignores the
 * literal before/after values and treats the margins as automatic HTML-style
 * collapsing margins. The flags are needed so containers (e.g. table cells) can
 * reproduce that collapsing; see `collapseCellAutospacing` in tables.ts.
 */
export function parseAutospacingFlags(
  paragraphProperties: XmlElement | null,
): ParagraphAutospacingFlags {
  const spacing = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "spacing",
  );
  return {
    before: isWordTrue(getAttributeValue(spacing, "beforeAutospacing")),
    after: isWordTrue(getAttributeValue(spacing, "afterAutospacing")),
  };
}

function parseParagraphTabs(paragraphProperties: XmlElement): EditorTabStop[] {
  const tabsElement = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "tabs",
  );
  if (!tabsElement) {
    return [];
  }

  const tabs: EditorTabStop[] = [];
  for (const tabElement of getChildrenByTagNameNS(
    tabsElement,
    WORD_NS,
    "tab",
  )) {
    const position = twipsToPoints(getAttributeValue(tabElement, "pos"));
    if (position === undefined) {
      continue;
    }

    const typeValue = getAttributeValue(tabElement, "val");
    const type =
      typeValue === "center" ||
      typeValue === "right" ||
      typeValue === "decimal" ||
      typeValue === "bar" ||
      typeValue === "clear"
        ? typeValue
        : "left";
    const leaderValue = getAttributeValue(tabElement, "leader");
    const leader =
      leaderValue === "dot" ||
      leaderValue === "hyphen" ||
      leaderValue === "underscore" ||
      leaderValue === "heavy" ||
      leaderValue === "middleDot"
        ? leaderValue
        : leaderValue === "none"
          ? "none"
          : undefined;

    tabs.push({
      position,
      type,
      ...(leader !== undefined ? { leader } : {}),
    });
  }

  return tabs;
}

export function parseParagraphStyle(
  paragraphProperties: XmlElement | null,
  colors?: ThemeColorMap,
): EditorParagraphStyle | undefined {
  if (!paragraphProperties) {
    return undefined;
  }

  const style: EditorParagraphStyle = {};
  const numPr = getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "numPr");
  if (
    getAttributeValue(
      getFirstChildByTagNameNS(numPr, WORD_NS, "numId"),
      "val",
    ) === "0"
  ) {
    style.suppressNumbering = true;
  }
  const styleId = parseStyleIdProperty(paragraphProperties, "pStyle");
  if (styleId) {
    style.styleId = styleId;
  }
  const justification = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "jc",
  );
  const justificationValue = getAttributeValue(justification, "val");
  if (
    justificationValue === "left" ||
    justificationValue === "start" ||
    justificationValue === "center" ||
    justificationValue === "right" ||
    justificationValue === "end" ||
    justificationValue === "justify" ||
    justificationValue === "distribute" ||
    justificationValue === "thaiDistribute"
  ) {
    style.align = justificationValue;
  } else if (justificationValue === "both") {
    style.align = "justify";
  }

  const spacing = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "spacing",
  );
  const before = getAttributeValue(spacing, "before");
  const after = getAttributeValue(spacing, "after");
  const beforeAutospacing = getAttributeValue(spacing, "beforeAutospacing");
  const afterAutospacing = getAttributeValue(spacing, "afterAutospacing");
  const line = getAttributeValue(spacing, "line");
  const lineRule = getAttributeValue(spacing, "lineRule");
  if (beforeAutospacing !== null) {
    style.beforeAutospacing = isWordTrue(beforeAutospacing);
  }
  if (afterAutospacing !== null) {
    style.afterAutospacing = isWordTrue(afterAutospacing);
  }
  if (before) {
    style.spacingBefore = twipsToPx(before, 0);
  }
  if (after) {
    style.spacingAfter = twipsToPx(after, 0);
  }
  if (line) {
    if (lineRule === "exact" || lineRule === "atLeast") {
      // For exact/atLeast, w:line is an absolute height in twips; store it as
      // px (keeping sub-px precision) and remember the rule so layout treats it
      // as an absolute height instead of a multiplier.
      style.lineHeight = roundTo((Number(line) / 1440) * 96, 4);
      style.lineRule = lineRule;
    } else {
      // auto (default): w:line is in 240ths of a line, i.e. a multiplier.
      style.lineHeight = Number(line) / 240;
    }
  }
  const contextualSpacing = parseOnOffProperty(
    paragraphProperties,
    "contextualSpacing",
  );
  if (contextualSpacing !== undefined) {
    style.contextualSpacing = contextualSpacing;
  }

  const snapToGrid = parseOnOffProperty(paragraphProperties, "snapToGrid");
  if (snapToGrid !== undefined) {
    style.snapToGrid = snapToGrid;
  }

  const indent = getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "ind");
  // OOXML supports both physical (left/right) and logical (start/end) indents.
  // Prefer start/end when present to preserve modern bidi-aware documents.
  const left =
    getAttributeValue(indent, "start") ?? getAttributeValue(indent, "left");
  const right =
    getAttributeValue(indent, "end") ?? getAttributeValue(indent, "right");
  const chars: NonNullable<EditorParagraphStyle["indentChars"]> = {};
  for (const key of ["left", "right", "firstLine", "hanging"] as const) {
    const raw = getAttributeValue(indent, key + "Chars");
    if (raw && /^-?\d+$/.test(raw) && Number.isSafeInteger(Number(raw)))
      chars[key] = Number(raw);
  }
  if (chars.hanging !== undefined) delete chars.firstLine;
  if (Object.keys(chars).length) style.indentChars = chars;
  const firstLine = getAttributeValue(indent, "firstLine");
  const hanging = getAttributeValue(indent, "hanging");
  if (left) {
    style.indentLeft = twipsToPx(left, 0);
  }
  if (right) {
    style.indentRight = twipsToPx(right, 0);
  }
  if (hanging) {
    style.indentHanging = twipsToPx(hanging, 0);
    // When both are present, keep a deterministic behavior and let hanging win.
    style.indentFirstLine = undefined;
  } else if (firstLine) {
    style.indentFirstLine = twipsToPx(firstLine, 0);
  }

  const tabs = parseParagraphTabs(paragraphProperties);
  if (tabs.length > 0) {
    style.tabs = tabs;
  }

  const pageBreakBefore = parseOnOffProperty(
    paragraphProperties,
    "pageBreakBefore",
  );
  if (pageBreakBefore !== undefined) {
    style.pageBreakBefore = pageBreakBefore;
  }
  const keepNext = parseOnOffProperty(paragraphProperties, "keepNext");
  if (keepNext !== undefined) {
    style.keepWithNext = keepNext;
  }
  const keepLines = parseOnOffProperty(paragraphProperties, "keepLines");
  if (keepLines !== undefined) {
    style.keepLinesTogether = keepLines;
  }
  const widowControl = parseOnOffProperty(paragraphProperties, "widowControl");
  if (widowControl !== undefined) {
    style.widowControl = widowControl;
  }
  const mirrorIndents = parseOnOffProperty(
    paragraphProperties,
    "mirrorIndents",
  );
  if (mirrorIndents !== undefined) {
    style.mirrorIndents = mirrorIndents;
  }

  const paragraphBorders = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "pBdr",
  );
  if (paragraphBorders) {
    const {
      borderTop,
      borderRight,
      borderBottom,
      borderLeft,
      borderBetween,
      borderBar,
    } = parseDocxBoxBorders(paragraphBorders);
    if (borderTop) style.borderTop = borderTop;
    if (borderRight) style.borderRight = borderRight;
    if (borderBottom) style.borderBottom = borderBottom;
    if (borderLeft) style.borderLeft = borderLeft;
    if (borderBetween) style.borderBetween = borderBetween;
    if (borderBar) style.borderBar = borderBar;
  }

  const shading = getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "shd");
  const parsedShading = parseShading(shading, colors);
  if (parsedShading?.fill) {
    style.shading = parsedShading.fill;
  }
  if (parsedShading?.pattern) {
    style.shadingPattern = parsedShading.pattern;
  }

  const textDirection = parseTextDirection(
    getAttributeValue(
      getFirstChildByTagNameNS(paragraphProperties, WORD_NS, "textDirection"),
      "val",
    ),
  );
  if (textDirection) {
    style.textDirection = textDirection;
  }

  const outlineLvlEl = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "outlineLvl",
  );
  const outlineLvlVal = getAttributeValue(outlineLvlEl, "val");
  // getAttributeValue returns null when the element is absent. In that
  // case the level must inherit; Number(null) would create a false Heading 1.
  if (outlineLvlVal != null && /^[0-9]$/.test(outlineLvlVal.trim())) {
    const level = Number(outlineLvlVal);
    if (Number.isInteger(level) && level >= 0 && level <= 9) {
      style.outlineLevel = level;
    }
  }

  // ---- Paragraph decorations (CJK typography, RTL, legacy/positional) ----
  // parseOnOffProperty honors explicit
  // `w:val="0"`. Default-on flags (kinsoku/wordWrap/overflowPunct/autoSpace*/
  // adjustRightInd) are still captured so an explicit "off" round-trips.
  const suppressLineNumbers = parseOnOffProperty(
    paragraphProperties,
    "suppressLineNumbers",
  );
  if (suppressLineNumbers !== undefined) {
    style.suppressLineNumbers = suppressLineNumbers;
  }
  const suppressAutoHyphens = parseOnOffProperty(
    paragraphProperties,
    "suppressAutoHyphens",
  );
  if (suppressAutoHyphens !== undefined) {
    style.suppressAutoHyphens = suppressAutoHyphens;
  }
  const bidi = parseOnOffProperty(paragraphProperties, "bidi");
  if (bidi !== undefined) {
    style.bidi = bidi;
  }
  const kinsoku = parseOnOffProperty(paragraphProperties, "kinsoku");
  if (kinsoku !== undefined) {
    style.kinsoku = kinsoku;
  }
  const wordWrap = parseOnOffProperty(paragraphProperties, "wordWrap");
  if (wordWrap !== undefined) {
    style.wordWrap = wordWrap;
  }
  const overflowPunct = parseOnOffProperty(
    paragraphProperties,
    "overflowPunct",
  );
  if (overflowPunct !== undefined) {
    style.overflowPunct = overflowPunct;
  }
  const topLinePunct = parseOnOffProperty(paragraphProperties, "topLinePunct");
  if (topLinePunct !== undefined) {
    style.topLinePunct = topLinePunct;
  }
  const autoSpaceDE = parseOnOffProperty(paragraphProperties, "autoSpaceDE");
  if (autoSpaceDE !== undefined) {
    style.autoSpaceDE = autoSpaceDE;
  }
  const autoSpaceDN = parseOnOffProperty(paragraphProperties, "autoSpaceDN");
  if (autoSpaceDN !== undefined) {
    style.autoSpaceDN = autoSpaceDN;
  }
  const adjustRightInd = parseOnOffProperty(
    paragraphProperties,
    "adjustRightInd",
  );
  if (adjustRightInd !== undefined) {
    style.adjustRightInd = adjustRightInd;
  }

  const textAlignmentEl = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "textAlignment",
  );
  const textAlignmentVal = getAttributeValue(textAlignmentEl, "val");
  if (
    textAlignmentVal === "auto" ||
    textAlignmentVal === "top" ||
    textAlignmentVal === "center" ||
    textAlignmentVal === "baseline" ||
    textAlignmentVal === "bottom"
  ) {
    style.textAlignment = textAlignmentVal;
  }

  const textboxTightWrapEl = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "textboxTightWrap",
  );
  const textboxTightWrapVal = getAttributeValue(textboxTightWrapEl, "val");
  if (
    textboxTightWrapVal === "none" ||
    textboxTightWrapVal === "allLines" ||
    textboxTightWrapVal === "firstLineOnly" ||
    textboxTightWrapVal === "firstLastLine"
  ) {
    style.textboxTightWrap = textboxTightWrapVal;
  }

  const divIdEl = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "divId",
  );
  const divIdVal = getAttributeValue(divIdEl, "val");
  if (divIdVal !== null) {
    const divId = Number(divIdVal);
    if (Number.isFinite(divId) && divId >= 0) {
      style.divId = Math.floor(divId);
    }
  }

  const conditionalStyle = parseTableConditionalFlags(paragraphProperties);
  if (conditionalStyle) {
    style.conditionalStyle = conditionalStyle;
  }

  // A non-drop-cap `w:framePr` (a positioned text frame) is not rendered; the
  // verbatim XML is preserved so it round-trips losslessly. Drop-cap frames are
  // owned by `parseDropCapFrame` (which discards the whole paragraph), so they
  // must not be captured here — only frames without an active `dropCap`.
  const framePrEl = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "framePr",
  );
  if (framePrEl) {
    const frameDropCap = getAttributeValue(framePrEl, "dropCap");
    if (!frameDropCap || frameDropCap === "none") {
      style.framePrXml = new XMLSerializer().serializeToString(framePrEl);
    }
  }

  const propertyChange = getFirstChildByTagNameNS(
    paragraphProperties,
    WORD_NS,
    "pPrChange",
  );
  const revisionMetadata = parseRevisionMetadata(propertyChange);
  const previousProperties = getFirstChildByTagNameNS(
    propertyChange,
    WORD_NS,
    "pPr",
  );
  if (revisionMetadata && previousProperties) {
    style.propertyRevision = {
      ...revisionMetadata,
      type: "property",
      previous: parseParagraphStyle(previousProperties, colors) ?? {},
    };
  }

  return emptyOrUndefined(style);
}
