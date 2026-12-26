import { layoutSmartArtGeometry } from "@/ooxml/word/smartArtSceneGeometry.js";
import { resolveSmartArtCachedScene } from "@/ooxml/word/nativeSmartArtSource.js";
import { resolveSmartArtTextPreviewSource } from "./nativeSmartArtSourceText.js";
/**
 * OX-022 SmartArt — selection helpers for authored and verified source nodes.
 *
 * Mirrors the chart selection pattern in selectedObjectRun.ts.
 */

import type { EditorState } from "@/core/model.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
import type { SelectedObjectRun } from "./selectedObjectRun.js";
import { getSelectedObjectRun } from "@/core/commands/selectedObjectRun.js";
import {
  getSelectedSourceBackedSmartArt,
  getSelectedImportedSmartArtTextNodes,
} from "./nativeSmartArtSourceText.js";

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

/** Identify the elected single object and only nodes for which its current
 * edit contract allows text editing. Source-backed nodes are not resize
 * targets and never acquire authored structural commands. */
export function getSelectedEditableSmartArt(state: EditorState): {
  selected: SelectedObjectRun;
  nodeIds: string[];
  sourceBacked: boolean;
} | null {
  const authored = getSelectedAuthoredSmartArt(state);
  if (authored?.run.kind === "nativeSmartArt")
    return {
      selected: authored,
      nodeIds: Array.from(authored.run.nativeSmartArt.model.nodes.keys()),
      sourceBacked: false,
    };
  const source = getSelectedSourceBackedSmartArt(state);
  if (source?.run.kind !== "opaque") return null;
  const nodeIds = getSelectedImportedSmartArtTextNodes(state).map(
    (node) => node.id,
  );
  return nodeIds.length
    ? { selected: source, nodeIds, sourceBacked: true }
    : null;
}
/** Walk nodes in the same paint order used by the scene, never presentation
 * decorations or ineligible source labels. Pure command state; no DOM. */
export function getSelectedSmartArtNodeOrder(state: EditorState): string[] {
  const editable = getSelectedEditableSmartArt(state);
  if (!editable) return [];
  const run = editable.selected.run;
  if (run.kind === "nativeSmartArt") {
    const data = run.nativeSmartArt;
    try {
      return layoutSmartArtGeometry(
        data.model,
        data.width,
        data.height,
      ).nodes.map((n) => n.id);
    } catch {
      return [];
    }
  }
  if (run.kind === "opaque") {
    const scene = resolveSmartArtCachedScene(
      resolveSmartArtTextPreviewSource(
        state.document,
        editable.selected.paragraph.id,
        run.opaque,
      ),
      run.opaque,
      state.document.design?.themeData,
    );
    const allowed = new Set(editable.nodeIds);
    return Array.from(
      new Set(
        scene?.shapes
          .filter((shape) => shape.text && allowed.has(shape.logicalId))
          .map((shape) => shape.logicalId) ?? [],
      ),
    );
  }
  return [];
}

export function stepSelectedSmartArtNode(
  state: EditorState,
  delta: 1 | -1,
): EditorState {
  const ids = getSelectedSmartArtNodeOrder(state);
  if (!ids.length) return state;
  const current = getSelectedSmartArtNodeId(state);
  const index = current ? ids.indexOf(current) : -1;
  const target = ids[Math.max(0, Math.min(ids.length - 1, index + delta))];
  return target ? selectSmartArtNode(state, target) : state;
}

/** Return only a node in the currently selected editable diagram. */
export function getSelectedSmartArtNodeId(
  state: EditorState,
): string | undefined {
  const focus = state.smartArtNodeSelection;
  if (!focus) return undefined;
  const editable = getSelectedEditableSmartArt(state);
  return editable?.selected.run.id === focus.runId &&
    editable.nodeIds.includes(focus.nodeId)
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
  const editable = getSelectedEditableSmartArt(state);
  if (!editable?.nodeIds.includes(nodeId)) return state;
  const runId = editable.selected.run.id;
  if (
    state.smartArtNodeSelection?.runId === runId &&
    state.smartArtNodeSelection.nodeId === nodeId
  )
    return state;
  return { ...state, smartArtNodeSelection: { runId, nodeId } };
}

export function normalizeSmartArtNodeSelection(
  state: EditorState,
): EditorState {
  return state.smartArtNodeSelection &&
    getSelectedSmartArtNodeId(state) === undefined
    ? { ...state, smartArtNodeSelection: undefined }
    : state;
}
