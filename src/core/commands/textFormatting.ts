import { fieldInlineSelectionProtected } from "@/core/document/fieldMutation.js";
import {
  isDocumentTextLocked,
  isFormattingRestricted,
} from "@/core/document/documentProtection.js";
import { applyCoreContentControlEdit } from "@/core/document/contentControlTransactions.js";
import type {
  EditorBorderStyle,
  EditorState,
  EditorTextStyle,
  EditorParagraphNode,
  EditorTextRun,
  EditorUnderlineStyle,
} from "@/core/model.js";
import {
  getParagraphLength,
  getParagraphs,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { PT_PER_PX, DEFAULT_FONT_SIZE_PX } from "@/core/units.js";
import { normalizeSelection } from "@/core/selection.js";
import type {
  ToggleableTextStyleKey,
  ValueTextStyleKey,
} from "@/core/textStyle/textStyleKeys.js";
import {
  setBooleanStyle,
  setValueStyle,
} from "@/core/textStyle/textStyleMutations.js";
import { sliceRuns } from "@/core/document/paragraphRuns.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  mapRunsInStoryRange,
  preserveSelectionByParagraphOffsets,
} from "@/core/selection/rangeEditing.js";

/** Keep a direct off override only when clearing it would reveal an inherited on value. */
function setResolvedBooleanStyle(
  state: EditorState,
  paragraph: EditorParagraphNode,
  style: EditorTextStyle | undefined,
  key: ToggleableTextStyleKey,
  enabled: boolean,
): EditorTextStyle | undefined {
  let next = setBooleanStyle(style, key, enabled);
  const effective = resolveEffectiveTextStyleForParagraph(
    next,
    paragraph.style?.styleId,
    state.document.styles,
  );
  if (!enabled && effective[key]) next = { ...next, [key]: false };
  if (enabled && (key === "superscript" || key === "subscript")) {
    const opposite = key === "superscript" ? "subscript" : "superscript";
    next = setResolvedBooleanStyle(state, paragraph, next, opposite, false);
  }
  return next;
}

export function toggleTextStyle(
  state: EditorState,
  key: ToggleableTextStyleKey,
): EditorState {
  return applyCoreContentControlEdit(state, toggleTextStyleImpl(state, key));
}

function toggleTextStyleImpl(
  state: EditorState,
  key: ToggleableTextStyleKey,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed || fieldInlineSelectionProtected(state)) {
    return state;
  }
  if (isFormattingRestricted(state)) return state;

  const paragraphs = getParagraphs(state);
  const touchedParagraphs = paragraphs.slice(
    normalized.startIndex,
    normalized.endIndex + 1,
  );

  const touchedRuns = touchedParagraphs
    .flatMap((paragraph, relativeIndex): EditorTextRun[] => {
      const paragraphIndex = normalized.startIndex + relativeIndex;
      const startOffset =
        paragraphIndex === normalized.startIndex
          ? normalized.startParagraphOffset
          : 0;
      const endOffset =
        paragraphIndex === normalized.endIndex
          ? normalized.endParagraphOffset
          : getParagraphLength(paragraph);
      return sliceRuns(paragraph, startOffset, endOffset).map((run) => ({
        ...run,
        styles: resolveEffectiveTextStyleForParagraph(
          run.styles,
          paragraph.style?.styleId,
          state.document.styles,
        ),
      }));
    })
    .filter((run): boolean => run.text.length > 0);

  if (touchedRuns.length === 0) {
    return state;
  }

  const shouldEnable = !touchedRuns.every((run): boolean =>
    Boolean(run.styles?.[key]),
  );
  const nextParagraphs = paragraphs.map(
    (paragraph, paragraphIndex): EditorParagraphNode => {
      if (
        paragraphIndex < normalized.startIndex ||
        paragraphIndex > normalized.endIndex
      ) {
        return paragraph;
      }

      const startOffset =
        paragraphIndex === normalized.startIndex
          ? normalized.startParagraphOffset
          : 0;
      const endOffset =
        paragraphIndex === normalized.endIndex
          ? normalized.endParagraphOffset
          : getParagraphLength(paragraph);

      return mapRunsInStoryRange(
        state,
        paragraph,
        startOffset,
        endOffset,
        (run) => ({
          ...run,
          styles: setResolvedBooleanStyle(
            state,
            paragraph,
            run.styles,
            key,
            shouldEnable,
          ),
        }),
      );
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(nextParagraphs, normalized),
  );
}

/**
 * Remove direct (local) text formatting from the selected runs, preserving the
 * text content, revisions, and links.
 */
export function clearSelectedTextFormatting(state: EditorState): EditorState {
  return applyCoreContentControlEdit(
    state,
    clearSelectedTextFormattingImpl(state),
  );
}

function clearSelectedTextFormattingImpl(state: EditorState): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed || fieldInlineSelectionProtected(state)) {
    return state;
  }
  if (isFormattingRestricted(state)) return state;

  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (paragraph, paragraphIndex): EditorParagraphNode => {
      if (
        paragraphIndex < normalized.startIndex ||
        paragraphIndex > normalized.endIndex
      ) {
        return paragraph;
      }

      const startOffset =
        paragraphIndex === normalized.startIndex
          ? normalized.startParagraphOffset
          : 0;
      const endOffset =
        paragraphIndex === normalized.endIndex
          ? normalized.endParagraphOffset
          : getParagraphLength(paragraph);

      return mapRunsInStoryRange(
        state,
        paragraph,
        startOffset,
        endOffset,
        (run) => {
          const link = run.styles?.link;
          const styles: EditorTextStyle =
            link != null && link !== "" ? { link } : {};
          return { ...run, styles };
        },
      );
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(nextParagraphs, normalized),
  );
}

/** Apply or remove underline and its variant in one selection mutation. */
export function applyUnderlineStyle(
  state: EditorState,
  style: EditorUnderlineStyle | null,
): EditorState {
  return applyCoreContentControlEdit(
    state,
    applyUnderlineStyleImpl(state, style),
  );
}

function applyUnderlineStyleImpl(
  state: EditorState,
  style: EditorUnderlineStyle | null,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed || fieldInlineSelectionProtected(state))
    return state;
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map((paragraph, index) => {
    if (index < normalized.startIndex || index > normalized.endIndex)
      return paragraph;
    const start =
      index === normalized.startIndex ? normalized.startParagraphOffset : 0;
    const end =
      index === normalized.endIndex
        ? normalized.endParagraphOffset
        : getParagraphLength(paragraph);
    return mapRunsInStoryRange(state, paragraph, start, end, (run) => {
      let styles = setValueStyle(
        setResolvedBooleanStyle(
          state,
          paragraph,
          run.styles,
          "underline",
          style !== null,
        ),
        "underlineStyle",
        style === "single" ? null : style,
      );
      if (
        (style === "single" || style === null) &&
        resolveEffectiveTextStyleForParagraph(
          styles,
          paragraph.style?.styleId,
          state.document.styles,
        ).underlineStyle
      ) {
        styles = { ...styles, underlineStyle: style };
      }
      return { ...run, styles };
    });
  });
  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(nextParagraphs, normalized),
  );
}

export function setTextStyleValue<K extends ValueTextStyleKey>(
  state: EditorState,
  key: K,
  value: EditorTextStyle[K] | null,
): EditorState {
  if (isFormattingRestricted(state)) {
    if (key !== "styleId") return state;
    if (
      typeof value === "string" &&
      state.document.styles?.[value]?.locked === true
    ) {
      return state;
    }
  }
  return updateTextStyleValue(state, key, () => value);
}

/**
 * Per-run variant of `setTextStyleValue`. The updater can preserve fields the
 * caller did not change (for example `w:lang/@eastAsia` while setting `w:val`)
 * and can account for mixed formatting across the selection.
 */
export function updateTextStyleValue<K extends ValueTextStyleKey>(
  state: EditorState,
  key: K,
  update: (
    current: EditorTextStyle[K] | undefined,
    run: EditorTextRun,
  ) => EditorTextStyle[K] | null,
): EditorState {
  return applyCoreContentControlEdit(
    state,
    updateTextStyleValueImpl(state, key, update),
  );
}

function updateTextStyleValueImpl<K extends ValueTextStyleKey>(
  state: EditorState,
  key: K,
  update: (
    current: EditorTextStyle[K] | undefined,
    run: EditorTextRun,
  ) => EditorTextStyle[K] | null,
): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed || fieldInlineSelectionProtected(state)) {
    return state;
  }
  if (isFormattingRestricted(state)) {
    if (key !== "styleId") return state;
    const paragraphs = getParagraphs(state);
    const run = paragraphs[normalized.startIndex]?.runs[0];
    if (run) {
      const next = update(run.styles?.[key], run);
      if (
        typeof next === "string" &&
        state.document.styles?.[next]?.locked === true
      ) {
        return state;
      }
    }
  }

  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (paragraph, paragraphIndex): EditorParagraphNode => {
      if (
        paragraphIndex < normalized.startIndex ||
        paragraphIndex > normalized.endIndex
      ) {
        return paragraph;
      }

      const startOffset =
        paragraphIndex === normalized.startIndex
          ? normalized.startParagraphOffset
          : 0;
      const endOffset =
        paragraphIndex === normalized.endIndex
          ? normalized.endParagraphOffset
          : getParagraphLength(paragraph);

      return mapRunsInStoryRange(
        state,
        paragraph,
        startOffset,
        endOffset,
        (run) => ({
          ...run,
          styles: setValueStyle(
            run.styles,
            key,
            update(run.styles?.[key], run),
          ),
        }),
      );
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(nextParagraphs, normalized),
  );
}

/**
 * Nudge the font size of the selected runs by a fixed delta in points
 * (WordCraft's `format.growFont1` / `format.shrinkFont1`, Word's Ctrl+]
 * / Ctrl+[). Unlike the stepping grow/shrink commands these change each
 * run's effective size by exactly `deltaPt`, clamped to Word's 1-1638 pt
 * range. A no-op on a collapsed selection.
 */
export function nudgeFontSize(
  state: EditorState,
  deltaPt: number,
): EditorState {
  return applyCoreContentControlEdit(state, nudgeFontSizeImpl(state, deltaPt));
}

function nudgeFontSizeImpl(state: EditorState, deltaPt: number): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed || fieldInlineSelectionProtected(state)) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const docStyles = state.document.styles;
  const nextParagraphs = paragraphs.map(
    (paragraph, paragraphIndex): EditorParagraphNode => {
      if (
        paragraphIndex < normalized.startIndex ||
        paragraphIndex > normalized.endIndex
      ) {
        return paragraph;
      }

      const startOffset =
        paragraphIndex === normalized.startIndex
          ? normalized.startParagraphOffset
          : 0;
      const endOffset =
        paragraphIndex === normalized.endIndex
          ? normalized.endParagraphOffset
          : getParagraphLength(paragraph);

      return mapRunsInStoryRange(
        state,
        paragraph,
        startOffset,
        endOffset,
        (run) => {
          const currentPt =
            (resolveEffectiveTextStyleForParagraph(
              run.styles,
              paragraph.style?.styleId,
              docStyles,
            ).fontSize ?? DEFAULT_FONT_SIZE_PX) * PT_PER_PX;
          const nextPt = Math.max(1, Math.min(1638, currentPt + deltaPt));
          return {
            ...run,
            styles: setValueStyle(run.styles, "fontSize", nextPt / PT_PER_PX),
          };
        },
      );
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(nextParagraphs, normalized),
  );
}

/**
 * Toggle a character border (WordCraft's `format.border`, Word's Character
 * Border in Home > Font) over the selection. Mirrors WordCraft: when no
 * run has a border, apply Word's default (black, solid, 0.5 pt); when every
 * run already has one, clear it. A no-op on a collapsed selection.
 */
export function toggleCharacterBorder(state: EditorState): EditorState {
  return applyCoreContentControlEdit(state, toggleCharacterBorderImpl(state));
}

function toggleCharacterBorderImpl(state: EditorState): EditorState {
  if (isDocumentTextLocked(state)) return state;
  const normalized = normalizeSelection(state);
  if (normalized.isCollapsed || fieldInlineSelectionProtected(state)) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const touchedParagraphs = paragraphs.slice(
    normalized.startIndex,
    normalized.endIndex + 1,
  );

  const touchedRuns = touchedParagraphs
    .flatMap((paragraph, relativeIndex): EditorTextRun[] => {
      const paragraphIndex = normalized.startIndex + relativeIndex;
      const startOffset =
        paragraphIndex === normalized.startIndex
          ? normalized.startParagraphOffset
          : 0;
      const endOffset =
        paragraphIndex === normalized.endIndex
          ? normalized.endParagraphOffset
          : getParagraphLength(paragraph);
      return sliceRuns(paragraph, startOffset, endOffset);
    })
    .filter((run): boolean => run.text.length > 0);

  if (touchedRuns.length === 0) {
    return state;
  }

  const shouldEnable = !touchedRuns.every((run): boolean =>
    Boolean(run.styles?.textBorder),
  );
  const nextParagraphs = paragraphs.map(
    (paragraph, paragraphIndex): EditorParagraphNode => {
      if (
        paragraphIndex < normalized.startIndex ||
        paragraphIndex > normalized.endIndex
      ) {
        return paragraph;
      }

      const startOffset =
        paragraphIndex === normalized.startIndex
          ? normalized.startParagraphOffset
          : 0;
      const endOffset =
        paragraphIndex === normalized.endIndex
          ? normalized.endParagraphOffset
          : getParagraphLength(paragraph);

      return mapRunsInStoryRange(
        state,
        paragraph,
        startOffset,
        endOffset,
        (run) => ({
          ...run,
          styles: toggleTextBorderStyle(run.styles, shouldEnable),
        }),
      );
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(nextParagraphs, normalized),
  );
}

/** Word's default single character border: black, solid, one half point. */
const DEFAULT_CHARACTER_BORDER: EditorBorderStyle = {
  width: 0.5,
  type: "solid",
  color: "#000000",
};

/** Set or clear the character border on a run's styles. */
function toggleTextBorderStyle(
  style: EditorTextStyle | undefined,
  enabled: boolean,
): EditorTextStyle | undefined {
  const next = { ...(style ?? {}) } as EditorTextStyle &
    Record<string, unknown>;
  if (enabled) {
    next.textBorder = DEFAULT_CHARACTER_BORDER;
  } else {
    delete next.textBorder;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}
