import type { EditorState } from "@/core/model.js";
import { getRunNativeChart } from "@/core/model.js";
import { planNativeChartDataEdit } from "@/ooxml/word/nativeChartDataEdit.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import { chartDataDraftsEqual } from "./draftEquality.js";
import { cloneNativeChartDataDraft } from "./draftMutations.js";
import { parseNativeChartDataDraft } from "./draftParse.js";
import { nativeChartDataModelEqual } from "./modelEquality.js";
import { replaceAuthoredChartModel } from "./replaceModel.js";
import {
  baseEditable,
  getSelectedAuthoredNativeChart,
  getSelectedSourceBackedNativeChart,
} from "./selection.js";
import type { NativeChartDataDraft } from "./types.js";

/**
 * Atomically replace the selected chart's cached model from a data draft.
 * Authored charts update the run in place. Source-backed charts only stage a
 * validated intent against the immutable source package; DOCX export
 * re-derives and applies chart cache and workbook cell updates together.
 * Invalid drafts, unchanged data and ineligible selections return the
 * identical state object so transaction history never records a no-op.
 */
export function updateSelectedNativeChartData(
  state: EditorState,
  draft: NativeChartDataDraft,
): EditorState {
  if (!baseEditable(state)) return state;
  const selected = getSelectedAuthoredNativeChart(state);
  if (selected) {
    if (selected.run.revision || selected.run.sdtWrappers?.length) return state;
    const chart = getRunNativeChart(selected.run);
    if (!chart) return state;
    const parsed = parseNativeChartDataDraft(chart.model, draft);
    if (!parsed.ok) return state;
    if (nativeChartDataModelEqual(chart.model, parsed.model)) return state;
    return replaceAuthoredChartModel(state, selected, parsed.model);
  }

  const sourceSelected = getSelectedSourceBackedNativeChart(state);
  if (!sourceSelected || sourceSelected.run.kind !== "opaque") return state;
  const source = state.document.sourcePackage;
  const resolved = resolveNativeChartRun(source, sourceSelected.run.opaque);
  if (!source || resolved.kind !== "projected") return state;
  const parsed = parseNativeChartDataDraft(resolved.object.chart, draft, {
    allowSourceFormulas: true,
    lockShape: true,
  });
  if (!parsed.ok) return state;
  const plan = planNativeChartDataEdit(
    source,
    sourceSelected.run.opaque,
    parsed.model,
  );
  if (plan.kind === "unchanged") {
    if (!state.document.nativeChartDataIntent) return state;
    const { nativeChartDataIntent: _removed, ...document } = state.document;
    return { ...state, document };
  }
  if (plan.kind !== "planned") return state;
  const nextDraft = cloneNativeChartDataDraft(draft);
  const prior = state.document.nativeChartDataIntent;
  if (
    prior &&
    prior.signature === plan.plan.original.signature &&
    prior.ownerPath === plan.plan.original.ownerPath &&
    prior.ordinal === plan.plan.original.ordinal &&
    prior.paragraphId === sourceSelected.paragraph.id &&
    prior.runId === sourceSelected.run.id &&
    chartDataDraftsEqual(prior.draft, nextDraft)
  ) {
    return state;
  }
  return {
    ...state,
    document: {
      ...state.document,
      nativeChartDataIntent: {
        ...plan.plan.original,
        paragraphId: sourceSelected.paragraph.id,
        runId: sourceSelected.run.id,
        draft: nextDraft,
      },
    },
  };
}
