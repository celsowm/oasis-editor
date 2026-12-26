/**
 * OX-022 SmartArt — selection helpers for authored SmartArt runs.
 *
 * Mirrors the chart selection pattern in selectedObjectRun.ts.
 */

import type { EditorState } from "@/core/model.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
import type { SelectedObjectRun } from "./selectedObjectRun.js";
import { getSelectedObjectRun } from "@/core/commands/selectedObjectRun.js";

/**
 * Finds the authored SmartArt run currently selected (single object-replacement
 * character within one paragraph). Returns `null` when nothing is selected or
 * the selection is not a SmartArt run.
 */
export function getSelectedAuthoredSmartArt(
  state: EditorState,
): SelectedObjectRun | null {
  if (
    isDocumentTextLocked(state) ||
    fieldSelectionProtected(state) ||
    state.trackChangesEnabled ||
    state.document.settings?.documentProtection?.enforcement
  )
    return null;
  return getSelectedObjectRun(
    state,
    (run): boolean =>
      run.kind === "nativeSmartArt" &&
      !run.revision &&
      !run.sdtWrappers?.length &&
      !run.customXmlWrappers?.length,
  );
}
