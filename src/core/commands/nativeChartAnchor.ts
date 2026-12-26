import type { EditorState } from "@/core/model.js";
import { getActiveZone, getDocumentParagraphs } from "@/core/model.js";
import type { NativeChartAnchorPlacement } from "@/core/model.js";
import {
  planNativeChartAnchorEdit,
  readNativeChartAnchor,
} from "@/ooxml/word/nativeChartAnchor.js";
import { getSelectedObjectRun } from "./selectedObjectRun.js";

/**
 * Prepare one source-backed conversion for DOCX export. This is intentionally
 * not registered as a UI command until floating layout consumes the intent.
 */
export function anchorSelectedNativeChart(
  state: EditorState,
  placement: NativeChartAnchorPlacement,
): EditorState {
  const doc = state.document;
  if (
    getActiveZone(state) !== "main" ||
    state.trackChangesEnabled ||
    doc.settings?.documentProtection?.enforcement ||
    doc.opaqueDeletionIntents?.length ||
    doc.opaqueRelocationIntent ||
    doc.nativeChartResizeIntent ||
    doc.nativeSmartArtTextIntent ||
    doc.nativeChartDataIntent
  )
    return state;
  const selected = getSelectedObjectRun(
    state,
    (run) => run.kind === "opaque" && run.opaque.objectKind === "chart",
  );
  if (
    !selected ||
    selected.run.kind !== "opaque" ||
    selected.run.revision ||
    selected.run.sdtWrappers?.length
  )
    return state;
  const run = selected.run;
  const matches = getDocumentParagraphs(doc).flatMap((p) =>
    p.runs.filter(
      (r) => r.kind === "opaque" && r.opaque.signature === run.opaque.signature,
    ),
  );
  if (matches.length !== 1) return state;
  const result = planNativeChartAnchorEdit(
    doc.sourcePackage,
    run.opaque,
    placement,
  );
  if (result.kind !== "planned") return state;
  const plan = result.plan;
  const prior = doc.nativeChartAnchorIntent;
  if (
    prior &&
    (prior.signature !== plan.original.signature ||
      prior.ownerPath !== plan.original.ownerPath ||
      prior.ordinal !== plan.original.ordinal ||
      prior.paragraphId !== selected.paragraph.id ||
      prior.runId !== run.id)
  )
    return state;
  return {
    ...state,
    document: {
      ...doc,
      nativeChartAnchorIntent: {
        ...plan.original,
        paragraphId: selected.paragraph.id,
        runId: run.id,
        placement: plan.placement,
      },
    },
  };
}

/** Stage an absolute offset change in the existing reference spaces.
 * The source run stays immutable; the history owner records this transaction.
 * Repeated moves replace the same intent rather than stacking XML patches.
 */
export function moveSelectedNativeChart(
  state: EditorState,
  x: number,
  y: number,
): EditorState {
  const selected = getSelectedObjectRun(
    state,
    (run) =>
      run.kind === "opaque" &&
      run.opaque.objectKind === "chart" &&
      run.opaque.placement === "anchor",
  );
  if (!selected || selected.run.kind !== "opaque") return state;
  const original = readNativeChartAnchor(selected.run.opaque);
  if (!original) return state;
  const prior = state.document.nativeChartAnchorIntent;
  if (
    prior &&
    (prior.paragraphId !== selected.paragraph.id ||
      prior.runId !== selected.run.id ||
      prior.signature !== selected.run.opaque.signature)
  )
    return state;
  if (prior && x === prior.placement.x && y === prior.placement.y) return state;
  // Returning to the source position cancels a previously staged move.
  if (prior && x === original.x && y === original.y) {
    if (
      getActiveZone(state) !== "main" ||
      state.trackChangesEnabled ||
      state.document.settings?.documentProtection?.enforcement ||
      state.document.opaqueDeletionIntents?.length ||
      state.document.opaqueRelocationIntent ||
      state.document.nativeChartResizeIntent ||
      state.document.nativeSmartArtTextIntent ||
      state.document.nativeChartDataIntent ||
      selected.run.revision ||
      selected.run.sdtWrappers?.length
    )
      return state;
    const proof = planNativeChartAnchorEdit(
      state.document.sourcePackage,
      selected.run.opaque,
      prior.placement,
    );
    if (
      proof.kind !== "planned" ||
      proof.plan.original.ownerPath !== prior.ownerPath ||
      proof.plan.original.ordinal !== prior.ordinal
    )
      return state;
    const { nativeChartAnchorIntent: _cancelled, ...document } = state.document;
    return { ...state, document };
  }
  return anchorSelectedNativeChart(state, { ...original, x, y });
}
