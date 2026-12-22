import type {
  EditorImageFloatingLayout,
  EditorParagraphNode,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import {
  getActiveZone,
  getDocumentSections,
  getParagraphs,
} from "@/core/model.js";
import { cloneParagraph, cloneRun } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { normalizeSelection } from "@/core/selection.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";
import { getSelectedObjectRun, type SelectedObjectRun } from "./selectedObjectRun.js";

/** Run kinds that carry a shared `floating` layout payload. */
export type FloatingCapableRun = EditorTextRun & {
  kind: "image" | "textBox" | "nativeChart";
};

/**
 * True when an authored chart owns a direct body paragraph. Tables,
 * headers/footers and notes do not yet project authored floating charts;
 * keeping their runs inline preserves content instead of dropping it.
 */
export function isDirectBodyParagraphForChart(
  state: EditorState,
  paragraphId: string,
): boolean {
  if (getActiveZone(state) !== "main") return false;
  return getDocumentSections(state.document).some((section) =>
    section.blocks.some(
      (block) => block.type === "paragraph" && block.id === paragraphId,
    ),
  );
}

export function isFloatingCapableRun(run: EditorTextRun): boolean {
  return (
    run.kind === "image" ||
    run.kind === "textBox" ||
    run.kind === "nativeChart"
  );
}

/** Floating-object selection shared by images, text boxes and authored charts. */
export function getSelectedFloatingObjectRun(
  state: EditorState,
): SelectedObjectRun | null {
  const selected = getSelectedObjectRun(state, isFloatingCapableRun);
  if (!selected) return null;
  if (
    selected.run.kind === "nativeChart" &&
    !isDirectBodyParagraphForChart(state, selected.paragraph.id)
  ) {
    return null;
  }
  return selected;
}

export function readRunFloatingLayout(
  run: EditorTextRun,
): EditorImageFloatingLayout | undefined {
  if (run.kind === "image") return run.image.floating;
  if (run.kind === "textBox") return run.textBox.floating;
  if (run.kind === "nativeChart") return run.nativeChart.floating;
  return undefined;
}

function withFloatingLayout(
  run: EditorTextRun,
  floating: EditorImageFloatingLayout | undefined,
): EditorTextRun {
  if (run.kind === "image") {
    if (!floating) {
      const { floating: _removed, ...rest } = run.image;
      return { ...run, image: rest };
    }
    return { ...run, image: { ...run.image, floating } };
  }
  if (run.kind === "textBox") {
    if (!floating) {
      const { floating: _removed, ...rest } = run.textBox;
      return { ...run, textBox: rest };
    }
    return { ...run, textBox: { ...run.textBox, floating } };
  }
  if (run.kind === "nativeChart") {
    if (!floating) {
      const { floating: _removed, ...rest } = run.nativeChart;
      return { ...run, nativeChart: rest };
    }
    return { ...run, nativeChart: { ...run.nativeChart, floating } };
  }
  return cloneRun(run);
}

/**
 * Applies a floating-layout patch to the selected image, text box or eligible
 * authored chart while preserving the selection. Returns the input state when
 * no eligible object is selected.
 */
export function patchSelectedFloatingRunLayout(
  state: EditorState,
  update: (
    floating: EditorImageFloatingLayout | undefined,
    run: EditorTextRun,
  ) => EditorImageFloatingLayout | undefined,
): EditorState {
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return state;
  const { paragraphIndex, run: targetRun } = selected;
  const original = readRunFloatingLayout(targetRun);
  const nextFloating = update(original, targetRun);
  if (nextFloating === original) return state;
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) return cloneParagraph(candidate);
      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run): EditorTextRun =>
          run.id === targetRun.id
            ? withFloatingLayout(run, nextFloating)
            : cloneRun(run),
        ),
      };
    },
  );
  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
}
