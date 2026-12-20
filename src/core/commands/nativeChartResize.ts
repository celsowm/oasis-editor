import type { EditorState } from "@/core/model.js";
import { getActiveZone, getParagraphs } from "@/core/model.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import type { SelectedObjectRun } from "./selectedObjectRun.js";
import { getSelectedObjectRun } from "./selectedObjectRun.js";
import { planNativeChartResize } from "@/ooxml/word/nativeChartResize.js";

/** Eligibility shared by the command and gesture adapter. */
export function getResizableNativeChart(
  state: EditorState,
): SelectedObjectRun | null {
  const doc = state.document;
  if (
    getActiveZone(state) !== "main" ||
    state.trackChangesEnabled ||
    doc.settings?.documentProtection?.enforcement ||
    doc.opaqueRelocationIntent ||
    doc.nativeChartAnchorIntent ||
    doc.nativeChartDataIntent ||
    doc.opaqueDeletionIntents?.length
  )
    return null;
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
    return null;
  const result = planNativeChartResize(doc.sourcePackage, selected.run.opaque, {
    center: { x: 0, y: 0 },
    width: selected.run.opaque.width,
    height: selected.run.opaque.height,
    rotationDeg: 0,
  });
  if (result.kind !== "planned") return null;
  const plan = result.plan;
  const pending = doc.nativeChartResizeIntent;
  if (
    pending &&
    (pending.signature !== plan.original.signature ||
      pending.ownerPath !== plan.original.ownerPath ||
      pending.ordinal !== plan.original.ordinal ||
      pending.paragraphId !== selected.paragraph.id ||
      pending.runId !== selected.run.id)
  )
    return null;
  return selected;
}

/** One source-backed inline chart resize. The caller owns history recording. */
export function resizeSelectedNativeChart(
  state: EditorState,
  frame: ObjectFrame,
): EditorState {
  const selected = getResizableNativeChart(state);
  if (!selected || selected.run.kind !== "opaque") return state;
  const result = planNativeChartResize(
    state.document.sourcePackage,
    selected.run.opaque,
    frame,
  );
  if (result.kind !== "planned") return state;
  const plan = result.plan;
  const { width, height } = plan.resizedRun;
  if (
    width === selected.run.opaque.width &&
    height === selected.run.opaque.height
  )
    return state;
  const run = {
    ...selected.run,
    opaque: { ...selected.run.opaque, width, height },
  };
  const paragraphs = getParagraphs(state).map((p) =>
    p.id === selected.paragraph.id
      ? {
          ...p,
          runs: p.runs.map((r, i) => (i === selected.runIndex ? run : r)),
        }
      : p,
  );
  const next = cloneStateWithParagraphs(state, paragraphs, state.selection);
  return {
    ...next,
    document: {
      ...next.document,
      nativeChartResizeIntent: {
        ...plan.original,
        paragraphId: selected.paragraph.id,
        runId: selected.run.id,
        ...plan.extentEmu,
      },
    },
  };
}
