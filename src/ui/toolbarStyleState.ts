import type {
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorPosition,
  EditorState,
  EditorTabStop,
  EditorTextStyle,
} from "@/core/model.js";
import {
  getParagraphText,
  getParagraphs,
  positionToParagraphOffset,
  resolveEffectiveParagraphStyle,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { clampPosition, normalizeSelection } from "@/core/selection.js";
import type { NormalizedEditorSelection } from "@/core/selection.js";
import type { ValueTextStyleKey } from "@/core/textStyle/textStyleKeys.js";

export type BooleanStyleKey =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "doubleStrike"
  | "superscript"
  | "subscript"
  | "smallCaps"
  | "allCaps"
  | "hidden"
  | "shadow"
  | "emboss"
  | "imprint"
  | "outline"
  | "noProof"
  | "webHidden"
  | "specVanish"
  | "contextualAlternates";

export type ValueStyleKey =
  | "styleId"
  | "fontFamily"
  | "fontSize"
  | "color"
  | "highlight"
  | "shading"
  | "language"
  | "textEffect"
  | "link"
  | "underlineStyle"
  | "underlineColor"
  | "characterScale"
  | "characterSpacing"
  | "baselineShift"
  | "emphasisMark"
  | "kerningThreshold"
  | "ligatures"
  | "numberSpacing"
  | "numberForm"
  | "stylisticSet"
  | "fitText";
export type ParagraphStyleKey =
  | "styleId"
  | "align"
  | "spacingBefore"
  | "spacingAfter"
  | "lineHeight"
  | "indentLeft"
  | "indentRight"
  | "indentFirstLine"
  | "indentHanging"
  | "lineRule"
  | "outlineLevel"
  | "shading"
  | "tabs"
  | "borderTop"
  | "borderRight"
  | "borderBottom"
  | "borderLeft"
  | "pageBreakBefore"
  | "keepWithNext"
  | "keepLinesTogether"
  | "widowControl"
  | "bidi";

export interface ToolbarStyleState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  underlineStyle: string;
  underlineColor: string;
  strike: boolean;
  doubleStrike: boolean;
  superscript: boolean;
  subscript: boolean;
  smallCaps: boolean;
  allCaps: boolean;
  hidden: boolean;
  characterBorder: boolean;
  shadow: boolean;
  emboss: boolean;
  imprint: boolean;
  outline: boolean;
  noProof: boolean;
  webHidden: boolean;
  specVanish: boolean;
  characterScale: string;
  characterSpacing: string;
  baselineShift: string;
  fitText: string;
  emphasisMark: string;
  kerningThreshold: string;
  ligatures: string;
  numberSpacing: string;
  numberForm: string;
  stylisticSet: string;
  contextualAlternates: boolean;
  fontFamily: string;
  fontSize: string;
  /** Effective primary w:lang value; empty when unset or mixed. */
  language: string;
  /** Distinguishes mixed languages from a uniform inherited/default language. */
  languageMixed: boolean;
  color: string;
  highlight: string;
  textShading: string;
  textEffect: string;
  link: string;
  snapToGrid: boolean | undefined;
  styleId: string;
  /** Distinguish a mixed paragraph selection from the implicit Normal style. */
  mixedParagraphStyles?: boolean;
  characterStyleId: string;
  align: string;
  lineHeight: string;
  spacingBefore: string;
  spacingAfter: string;
  indentLeft: string;
  indentRight: string;
  indentFirstLine: string;
  indentHanging: string;
  shading: string;
  borderStyle: string;
  borderWidth: string;
  borderColor: string;
  borderSideTop: boolean;
  borderSideRight: boolean;
  borderSideBottom: boolean;
  borderSideLeft: boolean;
  listKind: string;
  tabs: EditorTabStop[];
  lineRule: string;
  contextualSpacing: boolean;
  outlineLevel: string;
  mirrorIndents: boolean;
  pageBreakBefore: boolean;
  keepWithNext: boolean;
  keepLinesTogether: boolean;
  widowControl: boolean;
  bidi: boolean;
  textDirection: string;
  suppressAutoHyphens: boolean;
  suppressLineNumbers: boolean;
  kinsoku: boolean;
  overflowPunct: boolean;
  wordWrap: boolean;
  autoSpaceDE: boolean;
  autoSpaceDN: boolean;
  adjustRightInd: boolean;
  topLinePunct: boolean;
}

function selectionOverlapsRun(
  runStart: number,
  runEnd: number,
  selectionStart: number,
  selectionEnd: number,
): boolean {
  return Math.max(runStart, selectionStart) < Math.min(runEnd, selectionEnd);
}

function getSelectedRunStyles(
  state: EditorState,
  paragraphs: EditorParagraphNode[],
  normalized: NormalizedEditorSelection,
): EditorTextStyle[] {
  const { styles: docStyles } = state.document;
  if (normalized.isCollapsed) {
    const paragraph = paragraphs[normalized.startIndex];
    if (!paragraph) {
      return [];
    }
    const style = getCollapsedRunStyle(
      paragraph,
      clampPosition(state, state.selection.focus),
    );
    return [
      resolveEffectiveTextStyleForParagraph(
        style,
        paragraph.style?.styleId,
        docStyles,
      ),
    ];
  }

  const styles: EditorTextStyle[] = [];

  for (
    let paragraphIndex = normalized.startIndex;
    paragraphIndex <= normalized.endIndex;
    paragraphIndex += 1
  ) {
    const paragraph = paragraphs[paragraphIndex];
    if (!paragraph) {
      continue;
    }

    const selectionStart =
      paragraphIndex === normalized.startIndex
        ? normalized.startParagraphOffset
        : 0;
    const selectionEnd =
      paragraphIndex === normalized.endIndex
        ? normalized.endParagraphOffset
        : getParagraphText(paragraph).length;

    let runStart = 0;
    for (const run of paragraph.runs) {
      const runEnd = runStart + run.text.length;
      if (
        selectionOverlapsRun(runStart, runEnd, selectionStart, selectionEnd)
      ) {
        styles.push(
          resolveEffectiveTextStyleForParagraph(
            run.styles,
            paragraph.style?.styleId,
            docStyles,
          ),
        );
      }
      runStart = runEnd;
    }
  }

  return styles;
}

function getCollapsedRunStyle(
  paragraph: EditorParagraphNode,
  position: EditorPosition,
): EditorTextStyle | undefined {
  const paragraphOffset = positionToParagraphOffset(paragraph, position);
  let consumed = 0;

  for (let index = 0; index < paragraph.runs.length; index += 1) {
    const run = paragraph.runs[index]!;
    const endOffset = consumed + run.text.length;

    if (paragraphOffset < endOffset) {
      return run.styles ?? undefined;
    }

    if (paragraphOffset === endOffset) {
      if (run.styles) {
        return run.styles;
      }

      const nextRun = paragraph.runs[index + 1];
      return nextRun?.styles ?? undefined;
    }

    consumed = endOffset;
  }

  return paragraph.runs[paragraph.runs.length - 1]?.styles ?? undefined;
}

/** Direct run style at a collapsed caret, used by pending typing-style edits. */
export function getCollapsedDirectTextStyle(
  state: EditorState,
): EditorTextStyle | undefined {
  const paragraphs = getParagraphs(state);
  const normalized = normalizeSelection(state, paragraphs);
  if (!normalized.isCollapsed) return undefined;
  const paragraph = paragraphs[normalized.startIndex];
  return paragraph
    ? getCollapsedRunStyle(
        paragraph,
        clampPosition(state, state.selection.focus),
      )
    : undefined;
}

function areAllBooleanStylesEnabled(
  styles: EditorTextStyle[],
  key: BooleanStyleKey,
): boolean {
  return (
    styles.length > 0 && styles.every((style): boolean => Boolean(style[key]))
  );
}

/**
 * Resolve a run-level boolean style to its uniform value, preserving an
 * explicit `false` (used by default-on flags like `w:snapToGrid`, where the
 * absence of the key means "on"). Returns `undefined` when the runs are empty,
 * not uniform, or all unset.
 */
function resolveUniformRunBoolean(
  styles: EditorTextStyle[],
  key: ValueTextStyleKey,
): boolean | undefined {
  if (styles.length === 0) {
    return undefined;
  }
  const first = styles[0]?.[key];
  if (typeof first !== "boolean") {
    return undefined;
  }
  return styles.every((style): boolean => style[key] === first)
    ? first
    : undefined;
}

function resolveUniformStyleValue<K extends ValueStyleKey>(
  styles: EditorTextStyle[],
  key: K,
): string {
  if (styles.length === 0) {
    return "";
  }

  const first = styles[0]?.[key];
  if (first === undefined || first === null || first === "") {
    return "";
  }

  const serialized = String(first);
  return styles.every(
    (style): boolean => String(style[key] ?? "") === serialized,
  )
    ? serialized
    : "";
}

function getSelectedParagraphStyles(
  state: EditorState,
  paragraphs: EditorParagraphNode[],
  normalized: NormalizedEditorSelection,
): EditorParagraphStyle[] {
  const { styles: docStyles } = state.document;
  return paragraphs
    .slice(normalized.startIndex, normalized.endIndex + 1)
    .map((paragraph): Required<EditorParagraphStyle> =>
      resolveEffectiveParagraphStyle(paragraph.style, docStyles),
    );
}

function resolveUniformParagraphStyleValue<
  K extends keyof EditorParagraphStyle,
>(styles: EditorParagraphStyle[], key: K): string {
  if (styles.length === 0) {
    return "";
  }

  const first = styles[0]?.[key];
  if (first === undefined || first === null) {
    return "";
  }

  const serialized = String(first);
  return styles.every(
    (style): boolean => String(style[key] ?? "") === serialized,
  )
    ? serialized
    : "";
}

function resolveUniformParagraphFlag(
  styles: EditorParagraphStyle[],
  key:
    | "pageBreakBefore"
    | "keepWithNext"
    | "keepLinesTogether"
    | "widowControl"
    | "contextualSpacing"
    | "mirrorIndents"
    | "bidi"
    | "suppressAutoHyphens"
    | "suppressLineNumbers"
    | "kinsoku"
    | "overflowPunct"
    | "wordWrap"
    | "autoSpaceDE"
    | "autoSpaceDN"
    | "adjustRightInd"
    | "topLinePunct",
): boolean {
  return (
    styles.length > 0 && styles.every((style): boolean => style[key] === true)
  );
}

const BORDER_EDGE_KEYS = [
  "borderTop",
  "borderRight",
  "borderBottom",
  "borderLeft",
] as const;

type BorderEdgeKey = (typeof BORDER_EDGE_KEYS)[number];

interface ResolvedBoxBorder {
  /** Shared style/width/color of the present edges, or null when none/mixed. */
  shared: EditorParagraphStyle["borderTop"];
  /** Which edges carry a visible border across the whole selection. */
  sides: Record<BorderEdgeKey, boolean>;
}

function isVisibleBorder(border: EditorParagraphStyle["borderTop"]): boolean {
  return !!border && border.type !== "none" && border.width > 0;
}

/**
 * Surfaces paragraph borders for the dialog's "shared style + side toggles"
 * model: a side is on only when every selected paragraph has a visible border
 * there, and `shared` carries the common style/width/color of the present edges
 * (null when nothing is present or the present edges disagree).
 */
function resolveBoxBorder(styles: EditorParagraphStyle[]): ResolvedBoxBorder {
  const sides = {
    borderTop: false,
    borderRight: false,
    borderBottom: false,
    borderLeft: false,
  } as Record<BorderEdgeKey, boolean>;

  if (styles.length === 0) {
    return { shared: null, sides };
  }

  for (const key of BORDER_EDGE_KEYS) {
    sides[key] = styles.every((style): boolean => isVisibleBorder(style[key]));
  }

  const present: EditorParagraphStyle["borderTop"][] = [];
  for (const style of styles) {
    for (const key of BORDER_EDGE_KEYS) {
      if (isVisibleBorder(style[key])) {
        present.push(style[key]);
      }
    }
  }
  if (present.length === 0) {
    return { shared: null, sides };
  }
  const reference = JSON.stringify(present[0]);
  const uniform = present.every(
    (border): boolean => JSON.stringify(border) === reference,
  );
  return { shared: uniform ? (present[0] ?? null) : null, sides };
}

function resolveUniformListKind(
  paragraphs: ReturnType<typeof getParagraphs>,
): string {
  if (paragraphs.length === 0) {
    return "";
  }

  const firstKind = paragraphs[0]?.list?.kind;
  if (!firstKind) {
    return "";
  }

  return paragraphs.every(
    (paragraph): boolean => paragraph.list?.kind === firstKind,
  )
    ? firstKind
    : "";
}

export function getToolbarStyleState(state: EditorState): ToolbarStyleState {
  const paragraphs = getParagraphs(state);
  const normalized = normalizeSelection(state, paragraphs);
  const styles = getSelectedRunStyles(state, paragraphs, normalized);
  const paragraphStyles = getSelectedParagraphStyles(
    state,
    paragraphs,
    normalized,
  );
  const selectedParagraphs = paragraphs.slice(
    normalized.startIndex,
    normalized.endIndex + 1,
  );
  const boxBorder = resolveBoxBorder(paragraphStyles);
  const languages = styles.map((style) => style.language?.value ?? "");
  const firstLanguage = languages[0] ?? "";
  const languageMixed = new Set(languages).size > 1;

  return {
    bold: areAllBooleanStylesEnabled(styles, "bold"),
    italic: areAllBooleanStylesEnabled(styles, "italic"),
    underline: areAllBooleanStylesEnabled(styles, "underline"),
    underlineStyle: resolveUniformStyleValue(styles, "underlineStyle"),
    underlineColor: resolveUniformStyleValue(styles, "underlineColor"),
    strike: areAllBooleanStylesEnabled(styles, "strike"),
    doubleStrike: areAllBooleanStylesEnabled(styles, "doubleStrike"),
    superscript: areAllBooleanStylesEnabled(styles, "superscript"),
    subscript: areAllBooleanStylesEnabled(styles, "subscript"),
    smallCaps: areAllBooleanStylesEnabled(styles, "smallCaps"),
    allCaps: areAllBooleanStylesEnabled(styles, "allCaps"),
    hidden: areAllBooleanStylesEnabled(styles, "hidden"),
    characterBorder:
      styles.length > 0 && styles.every((s) => Boolean(s.textBorder)),
    shadow: areAllBooleanStylesEnabled(styles, "shadow"),
    emboss: areAllBooleanStylesEnabled(styles, "emboss"),
    imprint: areAllBooleanStylesEnabled(styles, "imprint"),
    outline: areAllBooleanStylesEnabled(styles, "outline"),
    noProof: areAllBooleanStylesEnabled(styles, "noProof"),
    webHidden: areAllBooleanStylesEnabled(styles, "webHidden"),
    specVanish: areAllBooleanStylesEnabled(styles, "specVanish"),
    characterScale: resolveUniformStyleValue(styles, "characterScale"),
    characterSpacing: resolveUniformStyleValue(styles, "characterSpacing"),
    baselineShift: resolveUniformStyleValue(styles, "baselineShift"),
    fitText: resolveUniformStyleValue(styles, "fitText"),
    emphasisMark: resolveUniformStyleValue(styles, "emphasisMark"),
    kerningThreshold: resolveUniformStyleValue(styles, "kerningThreshold"),
    ligatures: resolveUniformStyleValue(styles, "ligatures"),
    numberSpacing: resolveUniformStyleValue(styles, "numberSpacing"),
    numberForm: resolveUniformStyleValue(styles, "numberForm"),
    stylisticSet: resolveUniformStyleValue(styles, "stylisticSet"),
    contextualAlternates: areAllBooleanStylesEnabled(
      styles,
      "contextualAlternates",
    ),
    fontFamily: resolveUniformStyleValue(styles, "fontFamily"),
    fontSize: resolveUniformStyleValue(styles, "fontSize"),
    language: languageMixed ? "" : firstLanguage,
    languageMixed,
    color: resolveUniformStyleValue(styles, "color"),
    highlight: resolveUniformStyleValue(styles, "highlight"),
    textShading: resolveUniformStyleValue(styles, "shading"),
    textEffect: resolveUniformStyleValue(styles, "textEffect"),
    link: resolveUniformStyleValue(styles, "link"),
    snapToGrid: resolveUniformRunBoolean(styles, "snapToGrid"),
    styleId: resolveUniformParagraphStyleValue(paragraphStyles, "styleId"),
    mixedParagraphStyles:
      new Set(paragraphStyles.map((item) => item.styleId ?? "")).size > 1,
    characterStyleId: resolveUniformStyleValue(styles, "styleId"),
    align: resolveUniformParagraphStyleValue(paragraphStyles, "align"),
    lineHeight: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "lineHeight",
    ),
    spacingBefore: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "spacingBefore",
    ),
    spacingAfter: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "spacingAfter",
    ),
    indentLeft: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "indentLeft",
    ),
    indentRight: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "indentRight",
    ),
    indentFirstLine: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "indentFirstLine",
    ),
    indentHanging: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "indentHanging",
    ),
    shading: resolveUniformParagraphStyleValue(paragraphStyles, "shading"),
    borderStyle: boxBorder.shared ? boxBorder.shared.type : "",
    borderWidth: boxBorder.shared ? String(boxBorder.shared.width) : "",
    borderColor: boxBorder.shared ? boxBorder.shared.color : "",
    borderSideTop: boxBorder.sides.borderTop,
    borderSideRight: boxBorder.sides.borderRight,
    borderSideBottom: boxBorder.sides.borderBottom,
    borderSideLeft: boxBorder.sides.borderLeft,
    listKind: resolveUniformListKind(selectedParagraphs),
    tabs: paragraphStyles[0]?.tabs ?? [],
    lineRule: resolveUniformParagraphStyleValue(paragraphStyles, "lineRule"),
    contextualSpacing: resolveUniformParagraphFlag(
      paragraphStyles,
      "contextualSpacing",
    ),
    outlineLevel: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "outlineLevel",
    ),
    mirrorIndents: resolveUniformParagraphFlag(
      paragraphStyles,
      "mirrorIndents",
    ),
    pageBreakBefore: resolveUniformParagraphFlag(
      paragraphStyles,
      "pageBreakBefore",
    ),
    keepWithNext: resolveUniformParagraphFlag(paragraphStyles, "keepWithNext"),
    keepLinesTogether: resolveUniformParagraphFlag(
      paragraphStyles,
      "keepLinesTogether",
    ),
    widowControl: resolveUniformParagraphFlag(paragraphStyles, "widowControl"),
    bidi: resolveUniformParagraphFlag(paragraphStyles, "bidi"),
    textDirection: resolveUniformParagraphStyleValue(
      paragraphStyles,
      "textDirection",
    ),
    suppressAutoHyphens: resolveUniformParagraphFlag(
      paragraphStyles,
      "suppressAutoHyphens",
    ),
    suppressLineNumbers: resolveUniformParagraphFlag(
      paragraphStyles,
      "suppressLineNumbers",
    ),
    kinsoku: resolveUniformParagraphFlag(paragraphStyles, "kinsoku"),
    overflowPunct: resolveUniformParagraphFlag(
      paragraphStyles,
      "overflowPunct",
    ),
    wordWrap: resolveUniformParagraphFlag(paragraphStyles, "wordWrap"),
    autoSpaceDE: resolveUniformParagraphFlag(paragraphStyles, "autoSpaceDE"),
    autoSpaceDN: resolveUniformParagraphFlag(paragraphStyles, "autoSpaceDN"),
    adjustRightInd: resolveUniformParagraphFlag(
      paragraphStyles,
      "adjustRightInd",
    ),
    topLinePunct: resolveUniformParagraphFlag(paragraphStyles, "topLinePunct"),
  };
}
