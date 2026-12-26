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

/** Return only a node in the currently selected editable diagram. */
export function getSelectedSmartArtNodeId(
  state: EditorState,
): string | undefined {
  const focus = state.smartArtNodeSelection;
  if (!focus) return undefined;
  const selected = getSelectedAuthoredSmartArt(state);
  return selected?.run.kind === "nativeSmartArt" &&
    selected.run.id === focus.runId &&
    selected.run.nativeSmartArt.model.nodes.has(focus.nodeId)
    ? focus.nodeId
    : undefined;
}

/** View-only operation: no document mutation, history or persisted selection. */
export function selectSmartArtNode(
  state: EditorState,
  nodeId?: string,
): EditorState {
  if (nodeId === undefined)
    return state.smartArtNodeSelection
      ? { ...state, smartArtNodeSelection: undefined }
      : state;
  const selected = getSelectedAuthoredSmartArt(state);
  if (
    selected?.run.kind !== "nativeSmartArt" ||
    !selected.run.nativeSmartArt.model.nodes.has(nodeId)
  )
    return state;
  if (
    state.smartArtNodeSelection?.runId === selected.run.id &&
    state.smartArtNodeSelection.nodeId === nodeId
  )
    return state;
  return {
    ...state,
    smartArtNodeSelection: { runId: selected.run.id, nodeId },
  };
}

export function normalizeSmartArtNodeSelection(
  state: EditorState,
): EditorState {
  return state.smartArtNodeSelection &&
    getSelectedSmartArtNodeId(state) === undefined
    ? { ...state, smartArtNodeSelection: undefined }
    : state;
}
