import type { EditorState } from "@/core/model.js";

/** Whether Word's enforced read-only mode applies to document edits. */
export function isDocumentReadOnly(state: EditorState): boolean {
  const protection = state.document.settings?.documentProtection;
  return protection?.enforcement === true && protection.edit === "readOnly";
}
