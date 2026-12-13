import type { EditorState } from "@/core/model.js";
import {
  getActiveZone,
  getParagraphs,
} from "@/core/model.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { getSelectedObjectRun } from "./selectedObjectRun.js";
import { planNativeChartResize } from "@/ooxml/word/nativeChartResize.js";

/** One source-backed inline chart resize. The caller owns history recording. */
export function resizeSelectedNativeChart(
  state: EditorState,
  frame: ObjectFrame,
): EditorState {
  const doc = state.document;
  if (
    getActiveZone(state) !== "main" ||
    state.trackChangesEnabled ||
    doc.settings?.documentProtection?.enforcement ||
    doc.opaqueRelocationIntent ||
    doc.opaqueDeletionIntents?.length
  ) return state;
  const selected = getSelectedObjectRun(
    state,
    (run) => run.kind === "opaque" && run.opaque.objectKind === "chart",
  );
  if (
    !selected ||
    selected.run.kind !== "opaque" ||
    selected.run.revision ||
    selected.run.sdtWrappers?.length
  ) return state;
  const result = planNativeChartResize(
    doc.sourcePackage,
    selected.run.opaque,
    frame,
  );
  if (result.kind !== "planned") return state;
  const plan = result.plan;
  const pending = doc.nativeChartResizeIntent;
  if (
    pending &&
    (pending.signature !== plan.original.signature ||
      pending.ownerPath !== plan.original.ownerPath ||
      pending.ordinal !== plan.original.ordinal ||
      pending.paragraphId !== selected.paragraph.id ||
      pending.runId !== selected.run.id)
  ) return state;
  const { width, height } = plan.resizedRun;
  if (width === selected.run.opaque.width && height === selected.run.opaque.height)
    return state;
  const run = {
    ...selected.run,
    opaque: { ...selected.run.opaque, width, height },
  };
  const paragraphs = getParagraphs(state).map((p) =>
    p.id === selected.paragraph.id
      ? { ...p, runs: p.runs.map((r, i) => i === selected.runIndex ? run : r) }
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
