import {
  applyNativeChartPreset,
  type NativeChartPresetRef,
} from "@/core/nativeChartPresets.js";
import type { EditorState } from "@/core/model.js";
import { nativeChartDataModelEqual } from "./modelEquality.js";
import { replaceAuthoredChartModel } from "./replaceModel.js";
import { getEditableAuthoredChart } from "./selection.js";

/**
 * Apply one design preset (palette, style or quick layout) to the selected
 * authored chart as a single atomic model replacement, so it is one history
 * entry. Returns the same state when ineligible, unknown or unchanged.
 */
export function applySelectedNativeChartPreset(
  state: EditorState,
  ref: NativeChartPresetRef,
): EditorState {
  const editable = getEditableAuthoredChart(state);
  if (!editable) return state;
  const { selected, chart } = editable;
  const next = applyNativeChartPreset(chart.model, ref);
  if (!next || nativeChartDataModelEqual(chart.model, next)) return state;
  return replaceAuthoredChartModel(state, selected, next);
}
