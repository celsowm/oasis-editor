/**
 * PF-06 typed proofing correction.
 *
 * Applies one spelling/grammar correction as a single immutable EditorState
 * transition built from the existing editing primitives (selection +
 * `insertTextAtSelection` / `deleteSelectionRange`), so formatting
 * inheritance, field/content-control protection, document locks and tracked
 * changes behave exactly like a manual edit. The host commits the returned
 * state through its normal apply/history path, yielding one undoable
 * transaction; undo/redo then restores the text and the controller re-checks.
 *
 * Safety contract:
 * - The issue is resolved by *logical paragraph id* plus the exact source text
 *   it was computed against (`expectedText`). Any edit since the check makes
 *   the correction fail with `stale_text` — a correction is never applied to
 *   text it did not describe.
 * - Ranges are validated against the current paragraph: bounds, order and
 *   UTF-16 surrogate boundaries; the replacement may not contain lone
 *   surrogates.
 * - The editor's own refusal paths (document lock, field protection, content
 *   controls) surface as `protected_range` with the original state untouched.
 * - With tracked changes enabled the deletion/insertion is revision-marked
 *   instead of physically removed; the exact-text postcondition only applies
 *   when tracking is off.
 */

import {
  getParagraphById,
  getParagraphText,
  paragraphOffsetToPosition,
  syncActiveSectionToSelection,
  type EditorParagraphNode,
  type EditorState,
  type EditorTextStyle,
} from "@/core/model.js";
import { setSelection } from "@/core/commands/selection.js";
import { insertTextAtSelection } from "@/core/commands/textEditing.js";
import { deleteSelectionRange } from "@/core/selection/rangeEditing.js";
import type { ProofingResult } from "./contracts.js";
import { hasLoneSurrogate, splitsSurrogatePair } from "./request.js";

export interface ProofingCorrectionInput {
  /** Logical paragraph key (`EditorParagraphNode.id`). */
  paragraphKey: string;
  /** Half-open UTF-16 range in the paragraph's source text. */
  start: number;
  end: number;
  /** Replacement text; empty deletes the range. */
  replacement: string;
  /** Exact paragraph text the issue was computed against (stale guard). */
  expectedText: string;
}

export interface ProofingCorrectionSuccess {
  /** New editor state after the correction (commit as one transaction). */
  state: EditorState;
  /** Paragraph id the correction landed in. */
  paragraphId: string;
  /**
   * Resulting paragraph text. With tracked changes enabled this still
   * includes revision-marked deletions, matching the document model.
   */
  text: string;
}

export type ProofingCorrectionErrorCode =
  | "paragraph_not_found"
  | "stale_text"
  | "invalid_range"
  | "invalid_replacement"
  | "protected_range";

function fail(
  code: ProofingCorrectionErrorCode,
  message: string,
): ProofingResult<never> {
  return { ok: false, error: { code, message } };
}

/**
 * Deterministic formatting inheritance: the replacement adopts the direct
 * style of the run containing the range start. Without this, the editing
 * primitive would sample the style at the deletion *boundary* (the run after
 * the deleted text), silently dropping e.g. bold from the corrected word.
 * Replacements spanning differently-styled runs collapse to this one style.
 */
function styleAtRangeStart(
  paragraph: EditorParagraphNode,
  start: number,
): EditorTextStyle | undefined {
  let cursor = 0;
  for (const run of paragraph.runs) {
    const end = cursor + run.text.length;
    if (start < end) return run.styles;
    cursor = end;
  }
  return paragraph.runs[paragraph.runs.length - 1]?.styles;
}

/**
 * Validate and apply a correction. On any failure the input state is
 * untouched and a typed error describes the refusal.
 */
export function applyProofingCorrection(
  state: EditorState,
  input: ProofingCorrectionInput,
): ProofingResult<ProofingCorrectionSuccess> {
  const paragraph = getParagraphById(state.document, input.paragraphKey);
  if (!paragraph) {
    return fail(
      "paragraph_not_found",
      `paragraph ${input.paragraphKey} is not in the document`,
    );
  }
  const text = getParagraphText(paragraph);
  if (text !== input.expectedText) {
    return fail(
      "stale_text",
      "the paragraph changed since the issue was computed; re-check before correcting",
    );
  }

  const { start, end, replacement } = input;
  if (
    !Number.isInteger(start) ||
    !Number.isInteger(end) ||
    start < 0 ||
    end > text.length ||
    start >= end
  ) {
    return fail(
      "invalid_range",
      `correction range ${start}..${end} is empty, reversed or out of bounds`,
    );
  }
  if (splitsSurrogatePair(text, start) || splitsSurrogatePair(text, end)) {
    return fail("invalid_range", "correction range splits a surrogate pair");
  }
  if (typeof replacement !== "string" || hasLoneSurrogate(replacement)) {
    return fail(
      "invalid_replacement",
      "replacement contains an unpaired UTF-16 surrogate",
    );
  }

  let next = setSelection(state, {
    anchor: paragraphOffsetToPosition(paragraph, start),
    focus: paragraphOffsetToPosition(paragraph, end),
  });
  next = syncActiveSectionToSelection(next);
  next =
    replacement.length === 0
      ? deleteSelectionRange(next)
      : insertTextAtSelection(
          next,
          replacement,
          styleAtRangeStart(paragraph, start),
        );

  if (next.document === state.document) {
    // The editor's own guards refused the edit; nothing was changed.
    return fail(
      "protected_range",
      "the editor refused the correction (document lock, field or content-control protection)",
    );
  }

  const edited = getParagraphById(next.document, input.paragraphKey);
  if (!next.trackChangesEnabled) {
    const expected = text.slice(0, start) + replacement + text.slice(end);
    if (!edited || getParagraphText(edited) !== expected) {
      return fail(
        "protected_range",
        "the resulting paragraph text does not match the requested correction",
      );
    }
    return {
      ok: true,
      value: { state: next, paragraphId: paragraph.id, text: expected },
    };
  }
  return {
    ok: true,
    value: {
      state: next,
      paragraphId: paragraph.id,
      text: edited ? getParagraphText(edited) : "",
    },
  };
}
