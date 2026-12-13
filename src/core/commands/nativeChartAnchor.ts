import type { EditorState } from "@/core/model.js";
import { getActiveZone, getDocumentParagraphs } from "@/core/model.js";
import type { NativeChartAnchorPlacement } from "@/ooxml/word/nativeChartAnchor.js";
import { planNativeChartAnchor } from "@/ooxml/word/nativeChartAnchor.js";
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
    doc.nativeChartResizeIntent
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
  const run = selected.run;
  const matches = getDocumentParagraphs(doc).flatMap((p) =>
    p.runs.filter((r) => r.kind === "opaque" && r.opaque.signature === run.opaque.signature),
  );
  if (matches.length !== 1) return state;
  const result = planNativeChartAnchor(doc.sourcePackage, run.opaque, placement);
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
  ) return state;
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
