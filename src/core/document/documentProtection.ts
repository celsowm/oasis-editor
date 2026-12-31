import type { EditorState } from "@/core/model.js";

/** Whether Word's enforced read-only mode applies to document edits. */
export function isDocumentReadOnly(state: EditorState): boolean {
  const protection = state.document.settings?.documentProtection;
  return protection?.enforcement === true && protection.edit === "readOnly";
}

/**
 * OX-024 slice A — whether ordinary text/block/format edits are blocked.
 *
 * Word's `readOnly` and `comments` protection modes both forbid changing the
 * document body; `comments` still permits comment authoring (those commands
 * do not consult this guard). `forms` is handled separately by the content
 * control transaction layer. `trackedChanges` protection forces revision
 * tracking on so ordinary edits are recorded rather than silently applied.
 */
export function isDocumentTextLocked(state: EditorState): boolean {
  const protection = state.document.settings?.documentProtection;
  return (
    protection?.enforcement === true &&
    (protection.edit === "readOnly" || protection.edit === "comments")
  );
}

/** Whether enforced `trackedChanges` protection forces revision tracking on. */
export function isTrackChangesEnforced(state: EditorState): boolean {
  const protection = state.document.settings?.documentProtection;
  return (
    protection?.enforcement === true && protection.edit === "trackedChanges"
  );
}

/** Whether enforced `w:formatting` restricts direct formatting to unlocked styles. */
export function isFormattingRestricted(state: EditorState): boolean {
  const protection = state.document.settings?.documentProtection;
  return protection?.enforcement === true && protection.formatting === true;
}

/** Enforcement modes Oasis deliberately does not claim to enforce. */
export const UNENFORCED_PROTECTION_MODES = [] as const;
