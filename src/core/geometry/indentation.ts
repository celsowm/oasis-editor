import type {
  EditorNamedStyle,
  EditorParagraphNode,
  EditorParagraphStyle,
} from "@/core/model.js";
import {
  resolveEffectiveParagraphStyle,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { PX_PER_POINT } from "@/core/units.js";

function resolveIndentation(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
): EditorParagraphStyle {
  const style = resolveEffectiveParagraphStyle(paragraph.style, styles);
  const chars = style.indentChars;
  if (!chars) return style;
  const em =
    resolveEffectiveTextStyleForParagraph(
      undefined,
      paragraph.style?.styleId,
      styles,
    ).fontSize ?? 16;
  const unit = em / 100;
  return {
    ...style,
    indentLeft: chars.left === undefined ? style.indentLeft : chars.left * unit,
    indentRight:
      chars.right === undefined ? style.indentRight : chars.right * unit,
    indentFirstLine:
      chars.firstLine === undefined
        ? style.indentFirstLine
        : chars.firstLine * unit,
    indentHanging:
      chars.hanging === undefined
        ? chars.firstLine === undefined
          ? style.indentHanging
          : 0
        : chars.hanging * unit,
  };
}

/** Effective paragraph style with `w:mirrorIndents` sides swapped on even pages. */
export function resolveParagraphStyleForPage(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  pageIndex: number | undefined,
): EditorParagraphStyle {
  const style = resolveIndentation(paragraph, styles);
  if (
    style.mirrorIndents !== true ||
    pageIndex === undefined ||
    pageIndex % 2 === 0
  ) {
    return style;
  }
  const chars = style.indentChars
    ? {
        ...style.indentChars,
        left: style.indentChars.right,
        right: style.indentChars.left,
      }
    : style.indentChars;
  return {
    ...style,
    indentLeft: style.indentRight,
    indentRight: style.indentLeft,
    ...(chars ? { indentChars: chars } : {}),
  };
}

/** Clone a paragraph with mirrored indents applied for an even page. */
export function mirrorParagraphForPage(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  pageIndex: number | undefined,
): EditorParagraphNode {
  const original = resolveIndentation(paragraph, styles);
  const mirrored = resolveParagraphStyleForPage(paragraph, styles, pageIndex);
  if (
    mirrored.indentLeft === original.indentLeft &&
    mirrored.indentRight === original.indentRight &&
    mirrored.indentChars?.left === original.indentChars?.left &&
    mirrored.indentChars?.right === original.indentChars?.right
  ) {
    return paragraph;
  }
  return {
    ...paragraph,
    style: {
      ...(paragraph.style ?? {}),
      indentLeft: mirrored.indentLeft,
      indentRight: mirrored.indentRight,
      ...(mirrored.indentChars ? { indentChars: mirrored.indentChars } : {}),
    },
  };
}

const DEFAULT_LIST_GUTTER = 24;
// Extra horizontal indent added per nested list level, matching the
// 0.25 inch "Define New Multilevel List" default step Word applies for the
// built-in numbering gallery.
const LIST_LEVEL_INDENT_STEP = 24;

/**
 * Horizontal gutter reserved for a list label. When the paragraph (via its
 * numbering definition or style) already carries an explicit left indent, that
 * indent positions the text and provides the label's hanging room, so the
 * default fallback gutter would double-indent — in that case we add nothing.
 */
function resolveListGutterPx(
  paragraph: EditorParagraphNode,
  paragraphStyle: EditorParagraphStyle,
): number {
  if (!paragraph.list) return 0;
  const level = paragraph.list.level ?? 0;
  if ((paragraphStyle.indentLeft ?? 0) > 0) {
    return 0;
  }
  return DEFAULT_LIST_GUTTER + level * LIST_LEVEL_INDENT_STEP;
}

export function getListIndentPx(paragraph: EditorParagraphNode): number {
  if (!paragraph.list) return 0;
  const level = paragraph.list.level ?? 0;
  return DEFAULT_LIST_GUTTER + level * LIST_LEVEL_INDENT_STEP;
}

/**
 * First-line text start for a list paragraph. The label occupies the hanging
 * area; the text begins at the text indent (`baseInset`) and, when the
 * numbering suffix is a tab (OOXML default), advances to the first explicit tab
 * stop that lies beyond the label's start.
 */
function getListTextFirstLineInset(
  paragraph: EditorParagraphNode,
  paragraphStyle: EditorParagraphStyle,
  baseInset: number,
): number {
  const numberStart = baseInset - Math.abs(paragraphStyle.indentHanging ?? 0);
  const suffix = paragraph.list?.suffix ?? "tab";
  if (suffix !== "tab") {
    return baseInset;
  }
  const nextTabStop = (paragraphStyle.tabs ?? [])
    .filter(
      (tab): boolean =>
        tab.type !== "clear" &&
        tab.type !== "bar" &&
        Number.isFinite(tab.position),
    )
    .map((tab): number => tab.position * PX_PER_POINT)
    .filter((positionPx): boolean => positionPx > numberStart + 0.01)
    .sort((a, b): number => a - b)[0];
  return nextTabStop !== undefined
    ? Math.max(baseInset, nextTabStop)
    : baseInset;
}

/**
 * Inset where a list label (bullet/number) is painted: the start of the hanging
 * area, i.e. the text indent minus the hanging amount. Used by the canvas and
 * PDF painters so the label sits to the left of the (possibly tab-advanced)
 * first-line text.
 */
export function getListLabelInset(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
): number {
  const paragraphStyle = resolveIndentation(paragraph, styles);
  const baseInset =
    (paragraphStyle.indentLeft ?? 0) +
    resolveListGutterPx(paragraph, paragraphStyle);
  return baseInset - Math.abs(paragraphStyle.indentHanging ?? 0);
}

/** Positions a measured list label inside the hanging-indent marker box. */
export function getAlignedListLabelInset(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  textStart: number,
  labelWidth: number,
  suffixGapPx = 0,
): number {
  const start = Math.max(0, getListLabelInset(paragraph, styles));
  const width = Math.max(0, textStart - start);
  const gap = Math.max(0, suffixGapPx);
  const available = Math.max(0, width - gap);
  switch (paragraph.list?.alignment) {
    case "center":
      return start + Math.max(0, (available - labelWidth) / 2);
    case "right":
      return start + Math.max(0, available - labelWidth);
    default:
      return start;
  }
}

/**
 * Horizontal separation reserved between a list label and the paragraph text
 * for the `w:suff` modes that do not use a tab stop. `tab` relies on the tab
 * stop at the text indent; `space` leaves one measured space; `nothing` is
 * flush against the text indent.
 */
export function getListSuffixGapPx(
  paragraph: EditorParagraphNode,
  spaceWidthPx: number,
): number {
  return (paragraph.list?.suffix ?? "tab") === "space"
    ? Math.max(0, spaceWidthPx)
    : 0;
}

export function getCharacterGrid(
  style: EditorParagraphStyle,
  styles: Record<string, EditorNamedStyle> | undefined,
): { pitch: number; em: number } | undefined {
  if (
    style.snapToGrid === false ||
    (style.lineGridType !== "linesAndChars" &&
      style.lineGridType !== "snapToChars")
  )
    return undefined;
  const em = Math.max(
    PX_PER_POINT,
    resolveEffectiveTextStyleForParagraph(undefined, undefined, styles)
      .fontSize ?? 16,
  );
  const pitch = em + ((style.gridCharSpace ?? 0) / 4096) * PX_PER_POINT;
  return {
    pitch: Math.max(PX_PER_POINT, Math.min(1584 * PX_PER_POINT, pitch)),
    em,
  };
}

export function getAvailableWidth(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  contentWidth: number,
  isFirstLine: boolean,
): number {
  const paragraphStyle = resolveIndentation(paragraph, styles);
  const startInset = getLineStartInset(paragraph, styles, isFirstLine);
  const rightInset = paragraphStyle.indentRight ?? 0;
  const width = Math.max(1, contentWidth - rightInset - startInset);
  const pitch = getCharacterGrid(paragraphStyle, styles)?.pitch;
  if (!pitch || paragraphStyle.adjustRightInd === false || width < pitch)
    return width;
  return Math.min(width, Math.floor((width + 0.001) / pitch) * pitch);
}

export function getLineStartInset(
  paragraph: EditorParagraphNode,
  styles: Record<string, EditorNamedStyle> | undefined,
  isFirstLine: boolean,
): number {
  const paragraphStyle = resolveIndentation(paragraph, styles);
  const baseInset =
    (paragraphStyle.indentLeft ?? 0) +
    resolveListGutterPx(paragraph, paragraphStyle);

  if (!isFirstLine) {
    return baseInset;
  }

  // List first lines keep the text at the text indent (the label fills the
  // hanging area); only the suffix tab can push the text further right.
  if (paragraph.list) {
    return getListTextFirstLineInset(paragraph, paragraphStyle, baseInset);
  }

  // Non-list paragraphs: hanging acts as a negative first-line indent.
  const firstLineOffset = paragraphStyle.indentHanging
    ? -Math.abs(paragraphStyle.indentHanging)
    : (paragraphStyle.indentFirstLine ?? 0);
  return baseInset + firstLineOffset;
}
