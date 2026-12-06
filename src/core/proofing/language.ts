/**
 * PF-08 language authoring for proofing.
 *
 * This is document metadata, independent of the UI locale and independent of
 * whether a proofing provider is enabled. The mutation follows the ordinary
 * protected text-formatting path and updates one `w:lang` field per run, so
 * setting `value` cannot accidentally discard `eastAsia` or `bidi` tags.
 */

import type { EditorState, EditorTextLanguage } from "@/core/model.js";
import { updateTextStyleValue } from "@/core/commands/textFormatting.js";
import { canonicalizeLocaleTag } from "./locale.js";
import type { ProofingResult } from "./contracts.js";

export type ProofingLanguageField = keyof EditorTextLanguage;

/**
 * Set one language tag on the selected runs. `null`/empty clears only that
 * field, allowing inheritance to resume; the other script tags are preserved.
 * Collapsed selections are handled by the host's pending typing-style path.
 */
export function setProofingLanguage(
  state: EditorState,
  language: string | null,
  field: ProofingLanguageField = "value",
): ProofingResult<EditorState> {
  if (language === null || language.trim() === "") {
    return { ok: true, value: clearProofingLanguage(state, field) };
  }
  const canonical = canonicalizeLocaleTag(language);
  if (!canonical) {
    return {
      ok: false,
      error: {
        code: "invalid_language",
        message: "language must be a valid BCP 47 locale tag",
      },
    };
  }
  return {
    ok: true,
    value: updateTextStyleValue(state, "language", (current) => ({
      ...(current ?? {}),
      [field]: canonical,
    })),
  };
}

/** Clear one direct language field while retaining the other script tags. */
export function clearProofingLanguage(
  state: EditorState,
  field: ProofingLanguageField = "value",
): EditorState {
  return updateTextStyleValue(state, "language", (current) => {
    if (!current) return null;
    const next = { ...current };
    delete next[field];
    return Object.values(next).some(
      (value) => typeof value === "string" && value.length > 0,
    )
      ? next
      : null;
  });
}
