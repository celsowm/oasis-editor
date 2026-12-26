import type { EditorNativeChartData, EditorState } from "@/core/model.js";
import { getActiveZone, getRunNativeChart } from "@/core/model.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
import {
  getSelectedObjectRun,
  type SelectedObjectRun,
} from "@/core/commands/selectedObjectRun.js";
import { inspectNativeChartDataSourceSupport } from "@/ooxml/word/nativeChartDataEdit.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import type { SelectedNativeChartData } from "./types.js";

/**
 * The authored chart run selected as a single object replacement range.
 * Source-backed opaque charts are resolved separately through the immutable
 * source package.
 */
export function getSelectedAuthoredNativeChart(
  state: EditorState,
): SelectedObjectRun | null {
  return getSelectedObjectRun(
    state,
    (run): boolean => run.kind === "nativeChart",
  );
}

export function baseEditable(state: EditorState): boolean {
  if (getActiveZone(state) !== "main") return false;
  if (isDocumentTextLocked(state) || fieldSelectionProtected(state)) {
    return false;
  }
  return !state.document.settings?.documentProtection?.enforcement;
}

export function getSelectedSourceBackedNativeChart(
  state: EditorState,
): SelectedObjectRun | null {
  if (
    !state.document.sourcePackage ||
    state.trackChangesEnabled ||
    state.document.nativeSmartArtTextIntent ||
    state.document.nativeChartResizeIntent ||
    state.document.nativeChartAnchorIntent ||
    state.document.opaqueRelocationIntent ||
    state.document.opaqueDeletionIntents?.length
  ) {
    return null;
  }
  const selected = getSelectedObjectRun(
    state,
    (run): boolean =>
      run.kind === "opaque" &&
      run.opaque.objectKind === "chart" &&
      run.opaque.placement === "inline",
  );
  if (
    !selected ||
    selected.run.kind !== "opaque" ||
    selected.run.revision ||
    selected.run.sdtWrappers?.length
  ) {
    return null;
  }
  const intent = state.document.nativeChartDataIntent;
  if (
    intent &&
    (intent.signature !== selected.run.opaque.signature ||
      intent.paragraphId !== selected.paragraph.id ||
      intent.runId !== selected.run.id)
  ) {
    return null;
  }
  const support = inspectNativeChartDataSourceSupport(
    state.document.sourcePackage,
    selected.run.opaque,
  );
  return support.kind === "supported" ? selected : null;
}

/**
 * Resolve the selected chart's current editable model from either authored
 * run data or the immutable source package. Returns null when the selection is
 * not a uniquely resolvable, editable chart.
 */
export function getSelectedNativeChartData(
  state: EditorState,
): SelectedNativeChartData | null {
  if (!baseEditable(state)) return null;
  const authored = getSelectedAuthoredNativeChart(state);
  if (authored) {
    if (authored.run.revision || authored.run.sdtWrappers?.length) return null;
    const chart = getRunNativeChart(authored.run);
    return chart ? { model: chart.model, sourceBacked: false } : null;
  }
  const sourceSelected = getSelectedSourceBackedNativeChart(state);
  if (!sourceSelected || sourceSelected.run.kind !== "opaque") return null;
  const resolved = resolveNativeChartRun(
    state.document.sourcePackage,
    sourceSelected.run.opaque,
  );
  return resolved.kind === "projected"
    ? { model: resolved.object.chart, sourceBacked: true }
    : null;
}

/**
 * Whether the current selection can open or apply edits to a native chart,
 * authored or source-backed with supported chart/workbook references.
 */
export function canEditSelectedNativeChartData(state: EditorState): boolean {
  return getSelectedNativeChartData(state) !== null;
}

/** Selected authored chart eligible for model-replacement commands. */
export function getEditableAuthoredChart(
  state: EditorState,
): { selected: SelectedObjectRun; chart: EditorNativeChartData } | null {
  if (!baseEditable(state)) return null;
  const selected = getSelectedAuthoredNativeChart(state);
  if (!selected) return null;
  if (selected.run.revision || selected.run.sdtWrappers?.length) return null;
  const chart = getRunNativeChart(selected.run);
  return chart ? { selected, chart } : null;
}
