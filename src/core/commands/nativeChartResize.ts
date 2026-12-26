import type { EditorState } from "@/core/model.js";
import { getActiveZone, getParagraphs } from "@/core/model.js";
import type { ObjectFrame } from "@/core/geometry/objectTransform.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import type { SelectedObjectRun } from "./selectedObjectRun.js";
import { getSelectedObjectRun } from "./selectedObjectRun.js";
import { planNativeChartResize } from "@/ooxml/word/nativeChartResize.js";

/** Minimum/maximum authored-chart bounds shared with the source-backed planner. */
export const MIN_NATIVE_CHART_SIZE_PX = 24;
export const MAX_NATIVE_CHART_SIZE_PX = 4096;

function isValidChartFrame(width: number, height: number): boolean {
  return (
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width >= MIN_NATIVE_CHART_SIZE_PX &&
    height >= MIN_NATIVE_CHART_SIZE_PX &&
    width <= MAX_NATIVE_CHART_SIZE_PX &&
    height <= MAX_NATIVE_CHART_SIZE_PX
  );
}

function frameFor(width: number, height: number): ObjectFrame {
  return { center: { x: 0, y: 0 }, width, height, rotationDeg: 0 };
}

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
    doc.nativeSmartArtTextIntent ||
    doc.nativeChartDataIntent ||
    doc.opaqueDeletionIntents?.length
  )
    return null;
  const selected = getSelectedObjectRun(
    state,
    (run) =>
      run.kind === "nativeChart" ||
      (run.kind === "opaque" && run.opaque.objectKind === "chart"),
  );
  if (
    !selected ||
    (selected.run.kind !== "opaque" && selected.run.kind !== "nativeChart") ||
    selected.run.revision ||
    selected.run.sdtWrappers?.length
  )
    return null;
  if (selected.run.kind === "nativeChart") {
    if (doc.nativeChartResizeIntent) return null;
    const chart = selected.run.nativeChart;
    return isValidChartFrame(chart.width, chart.height) ? selected : null;
  }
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

/** Whether the selected chart can be resized to the requested dimensions. */
export function canResizeSelectedNativeChart(
  state: EditorState,
  width: number,
  height: number,
): boolean {
  const selected = getResizableNativeChart(state);
  if (!selected) return false;
  if (!isValidChartFrame(width, height)) return false;
  if (selected.run.kind === "nativeChart") return true;
  if (selected.run.kind !== "opaque") return false;
  return (
    planNativeChartResize(
      state.document.sourcePackage,
      selected.run.opaque,
      frameFor(width, height),
    ).kind === "planned"
  );
}

/**
 * One inline chart resize. Source-backed charts stage an immutable extent
 * intent; authored charts update their owned width/height directly. The caller
 * owns history recording.
 */
export function resizeSelectedNativeChart(
  state: EditorState,
  frame: ObjectFrame,
): EditorState {
  const selected = getResizableNativeChart(state);
  if (!selected) return state;
  if (selected.run.kind === "nativeChart") {
    if (
      frame.rotationDeg !== 0 ||
      frame.flipX ||
      frame.flipY ||
      !isValidChartFrame(frame.width, frame.height)
    )
      return state;
    const current = selected.run.nativeChart;
    if (frame.width === current.width && frame.height === current.height)
      return state;
    const run = {
      ...selected.run,
      nativeChart: { ...current, width: frame.width, height: frame.height },
    };
    const paragraphs = getParagraphs(state).map((p) =>
      p.id === selected.paragraph.id
        ? {
            ...p,
            runs: p.runs.map((r, i) => (i === selected.runIndex ? run : r)),
          }
        : p,
    );
    return cloneStateWithParagraphs(state, paragraphs, state.selection);
  }
  if (selected.run.kind !== "opaque") return state;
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

export interface NativeChartResizePayload {
  width?: number;
  height?: number;
}

/**
 * Numeric width/height API path for the selected inline chart. Shared bounds
 * and mutation path with drag resize; returns the same state for invalid,
 * unchanged or ineligible requests.
 */
export function resizeSelectedNativeChartTo(
  state: EditorState,
  payload: NativeChartResizePayload,
): EditorState {
  const selected = getResizableNativeChart(state);
  if (!selected) return state;
  let width: number;
  let height: number;
  if (selected.run.kind === "opaque") {
    width = payload.width ?? selected.run.opaque.width;
    height = payload.height ?? selected.run.opaque.height;
  } else if (selected.run.kind === "nativeChart") {
    width = payload.width ?? selected.run.nativeChart.width;
    height = payload.height ?? selected.run.nativeChart.height;
  } else {
    return state;
  }
  if (!isValidChartFrame(width, height)) return state;
  return resizeSelectedNativeChart(state, frameFor(width, height));
}
