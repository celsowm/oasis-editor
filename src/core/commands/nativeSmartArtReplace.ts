/**
 * OX-022 SmartArt — replace the selected authored SmartArt model atomically.
 *
 * Mirrors replaceAuthoredChartModel in nativeChartData.ts.
 */

import type {
  EditorParagraphNode,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import type { SmartArtModel } from "@/ooxml/word/smartArtModel.js";
import { getParagraphs } from "@/core/model.js";
import { cloneParagraph, cloneRun } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { SelectedObjectRun } from "@/core/commands/selectedObjectRun.js";
import { normalizeSelection } from "@/core/selection.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";

/**
 * Atomically replace the selected authored SmartArt model. Returns the same
 * state when the selection is ineligible or the model is unchanged.
 */
export function replaceAuthoredSmartArtModel(
  state: EditorState,
  selected: SelectedObjectRun,
  model: SmartArtModel,
): EditorState {
  const { paragraphIndex, run: targetRun } = selected;
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (
      candidate: EditorParagraphNode,
      candidateIndex: number,
    ): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) {
        return cloneParagraph(candidate);
      }
      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run: EditorTextRun): EditorTextRun =>
          run.id === targetRun.id && run.kind === "nativeSmartArt"
            ? {
                ...run,
                nativeSmartArt: {
                  ...run.nativeSmartArt,
                  model,
                },
              }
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
