import type { EditorState, EditorImageRunData } from "@/core/model.js";
import { getParagraphs, getRunImage } from "@/core/model.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { normalizeSelection } from "@/core/selection.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";
import {
  getSelectedObjectRun,
  type SelectedObjectRun,
} from "./selectedObjectRun.js";

export type SelectedImageRun = SelectedObjectRun;

export function getSelectedImageRun(
  state: EditorState,
): SelectedImageRun | null {
  return getSelectedObjectRun(state, (run): boolean => run.kind === "image");
}

export function getSelectedImage(
  state: EditorState,
): EditorImageRunData | undefined {
  const selected = getSelectedImageRun(state);
  return selected ? getRunImage(selected.run) : undefined;
}

/** Image payload changes preserve the run identity and text offsets. */
export function patchSelectedImage(
  state: EditorState,
  update: (image: EditorImageRunData) => EditorImageRunData,
): EditorState {
  const selected = getSelectedImageRun(state);
  if (!selected || selected.run.kind !== "image") return state;
  const paragraphs = getParagraphs(state);
  const { paragraph, paragraphIndex, run, runIndex } = selected;
  const runs = paragraph.runs.slice();
  runs[runIndex] = { ...run, image: update(run.image) };
  paragraphs[paragraphIndex] = { ...paragraph, runs };
  return cloneStateWithParagraphs(
    state,
    paragraphs,
    preserveSelectionByParagraphOffsets(paragraphs, normalizeSelection(state)),
  );
}
