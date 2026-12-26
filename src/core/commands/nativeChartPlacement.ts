import type { EditorState } from "@/core/model.js";
import { getActiveZone, getDocumentParagraphs } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import {
  isDirectBodyParagraphForChart,
  patchSelectedFloatingRunLayout,
} from "./floatingObjectRun.js";
import { getSelectedObjectRun } from "./selectedObjectRun.js";

const MAX_EMU = 2147483647;

function toEmu(px: number): number | null {
  if (!Number.isFinite(px)) return null;
  const value = Math.round(px * EMU_PER_PX);
  return value >= -MAX_EMU && value <= MAX_EMU ? value : null;
}

/**
 * Eligibility for moving an authored floating chart. Movement is a direct
 * model edit, so it obeys the same protection/revision/story gates as the
 * other authored object transactions. Tables, headers/footers and notes are
 * gated because their floating chart projection is not supported yet.
 */
function authoredFloatingMoveAllowed(state: EditorState): boolean {
  const doc = state.document;
  return !(
    getActiveZone(state) !== "main" ||
    state.trackChangesEnabled ||
    doc.settings?.documentProtection?.enforcement ||
    doc.opaqueRelocationIntent ||
    doc.opaqueDeletionIntents?.length ||
    doc.nativeChartAnchorIntent ||
    doc.nativeChartResizeIntent ||
    doc.nativeSmartArtTextIntent ||
    doc.nativeChartDataIntent
  );
}

function offsetsFromRun(
  floating: import("@/core/model.js").EditorImageFloatingLayout,
): { x: number; y: number } {
  return {
    x: floating.positionH?.align
      ? 0
      : (floating.positionH?.offset ?? 0) / EMU_PER_PX,
    y: floating.positionV?.align
      ? 0
      : (floating.positionV?.offset ?? 0) / EMU_PER_PX,
  };
}

export function getMovableAuthoredFloatingChartState(
  state: EditorState,
): boolean {
  if (!authoredFloatingMoveAllowed(state)) return false;
  const selected = getSelectedObjectRun(
    state,
    (run) => run.kind === "nativeChart" && Boolean(run.nativeChart.floating),
  );
  if (
    !selected ||
    selected.run.kind !== "nativeChart" ||
    selected.run.revision ||
    selected.run.sdtWrappers?.length ||
    !isDirectBodyParagraphForChart(state, selected.paragraph.id)
  ) {
    return false;
  }
  const floating = selected.run.nativeChart.floating;
  return Boolean(floating && floating.type === "floating" && !floating.locked);
}

/**
 * Gesture-side eligibility/origin lookup by paragraph offset. Mirrors the
 * selection-based command gates without relying on the press having committed
 * its selection update yet.
 */
export function resolveAuthoredFloatingChartMoveTarget(
  state: EditorState,
  paragraphId: string,
  startOffset: number,
): { origin: { x: number; y: number } } | null {
  if (!authoredFloatingMoveAllowed(state)) return null;
  if (!isDirectBodyParagraphForChart(state, paragraphId)) return null;
  const paragraph = getDocumentParagraphs(state.document).find(
    (candidate) => candidate.id === paragraphId,
  );
  if (!paragraph) return null;
  let offset = 0;
  for (const run of paragraph.runs) {
    if (run.text.length === 1 && offset === startOffset) {
      if (run.kind !== "nativeChart") return null;
      const floating = run.nativeChart.floating;
      if (
        !floating ||
        floating.type !== "floating" ||
        floating.locked ||
        run.revision ||
        run.sdtWrappers?.length
      )
        return null;
      return { origin: offsetsFromRun(floating) };
    }
    offset += run.text.length;
  }
  return null;
}

/**
 * Move the selected authored floating chart to explicit reference-space
 * offsets in CSS pixels. `positionH/V.relativeFrom` are preserved and any
 * `align` is cleared so the numeric offset is authoritative. The caller owns
 * history recording.
 */
export function moveSelectedAuthoredFloatingNativeChart(
  state: EditorState,
  x: number,
  y: number,
): EditorState {
  if (!getMovableAuthoredFloatingChartState(state)) return state;
  const nextX = toEmu(x);
  const nextY = toEmu(y);
  if (nextX === null || nextY === null) return state;
  const next = patchSelectedFloatingRunLayout(state, (floating) => {
    if (!floating || floating.type !== "floating") return floating;
    const h = floating.positionH ?? {};
    const v = floating.positionV ?? {};
    const hOffset = h.align ? 0 : (h.offset ?? 0);
    const vOffset = v.align ? 0 : (v.offset ?? 0);
    if (!h.align && !v.align && hOffset === nextX && vOffset === nextY) {
      return floating;
    }
    return {
      ...floating,
      positionH: {
        relativeFrom: h.relativeFrom ?? "column",
        offset: nextX,
      },
      positionV: {
        relativeFrom: v.relativeFrom ?? "paragraph",
        offset: nextY,
      },
    };
  });
  return next;
}

/** Current explicit authored offsets in CSS pixels (align resolves at 0 here). */
export function readAuthoredFloatingChartOffsets(
  state: EditorState,
): { x: number; y: number } | null {
  const selected = getSelectedObjectRun(
    state,
    (run) => run.kind === "nativeChart" && Boolean(run.nativeChart.floating),
  );
  if (!selected || selected.run.kind !== "nativeChart") return null;
  const floating = selected.run.nativeChart.floating;
  if (!floating || floating.type !== "floating") return null;
  return offsetsFromRun(floating);
}
