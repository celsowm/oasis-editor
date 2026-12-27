import type { EditorState, EditorImageRunData } from "@/core/model.js";
import { getParagraphs, paragraphOffsetToPosition } from "@/core/model.js";
import { getSelectedImageRun } from "./imageSelection.js";
import { createEditorStyledRun } from "@/core/editorState.js";
import {
  createImageCaptionParagraph,
  getCaptionSelectionOffset,
  getImageCaptionText,
  isImageCaptionParagraph,
  renumberImageCaptionParagraphs,
  updateImageCaptionParagraph,
} from "@/core/document/imageCaptions.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import {
  getStyleAtOffset,
  insertRunsAtOffset,
} from "@/core/document/paragraphRuns.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  deleteSelectionRange,
  getFocusParagraph,
  withSelection,
} from "@/core/selection/rangeEditing.js";

export {
  getSelectedImageRun,
  type SelectedImageRun,
} from "./imageSelection.js";
export {
  getSelectedImageSizeCm,
  resizeSelectedImage,
  setSelectedImageHeightCm,
  setSelectedImageWidthCm,
  type ResizeImageOptions,
} from "./imageSize.js";
export * from "./imageCrop.js";
export * from "./imagePlacement.js";
export * from "./imageAppearance.js";

export function insertImageAtSelection(
  state: EditorState,
  image: EditorImageRunData,
): EditorState {
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);

  const insertedRun = createEditorStyledRun(
    "\uFFFC",
    getStyleAtOffset(paragraph, offset),
    image,
  );
  const nextParagraph = insertRunsAtOffset(paragraph, offset, [insertedRun]);
  const paragraphs = getParagraphs(collapsedState);
  paragraphs[index] = nextParagraph;
  return cloneStateWithParagraphs(
    collapsedState,
    paragraphs,
    withSelection(paragraphOffsetToPosition(nextParagraph, offset + 1)),
  );
}

export function getSelectedImageCaption(state: EditorState): string | null {
  const selectedImage = getSelectedImageRun(state);
  if (!selectedImage) {
    return null;
  }

  const paragraphs = getParagraphs(state);
  return getImageCaptionText(paragraphs[selectedImage.paragraphIndex + 1]);
}

export function setSelectedImageCaption(
  state: EditorState,
  captionText: string,
  label: string,
): EditorState {
  const selectedImage = getSelectedImageRun(state);
  if (!selectedImage) {
    return state;
  }

  const paragraphs = getParagraphs(state);
  const captionIndex = selectedImage.paragraphIndex + 1;
  const hasCaption =
    captionIndex < paragraphs.length &&
    isImageCaptionParagraph(paragraphs[captionIndex]);
  const nextParagraph = hasCaption
    ? updateImageCaptionParagraph(paragraphs[captionIndex]!, captionText, label)
    : createImageCaptionParagraph(captionText, label, 1);
  if (hasCaption && nextParagraph === paragraphs[captionIndex]) return state;

  paragraphs.splice(captionIndex, hasCaption ? 1 : 0, nextParagraph);
  const renumberedParagraphs = renumberImageCaptionParagraphs(
    paragraphs,
    state.document.styles,
  );
  const insertedCaption = renumberedParagraphs[captionIndex] ?? nextParagraph;

  return cloneStateWithParagraphs(
    state,
    renumberedParagraphs,
    withSelection(
      paragraphOffsetToPosition(
        insertedCaption,
        getCaptionSelectionOffset(insertedCaption),
      ),
    ),
  );
}
