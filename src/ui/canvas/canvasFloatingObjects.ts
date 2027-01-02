import type {
  EditorLayoutLine,
  EditorPageSettings,
  EditorState,
} from "@/core/model.js";
import { orderFloatingParagraphFragments } from "@/layoutProjection/floatingStacking.js";
import type { DragPreviewStore } from "./dragPreview.js";
import type { CanvasBlockPainters } from "./canvasBlockPainters.js";
import {
  drawFloatingImageFragmentForParagraph,
  type FloatingImageParagraphContext,
} from "./paragraph/canvasInlineImage.js";
import {
  drawFloatingTextBoxFragmentForParagraph,
  type FloatingTextBoxParagraphContext,
} from "./canvasTextBoxPainter.js";
import {
  drawFloatingSignatureLineFragmentForParagraph,
  type FloatingSignatureLineParagraphContext,
} from "./paragraph/canvasSignatureLine.js";

export interface CanvasFloatingParagraphOptions {
  ctx: CanvasRenderingContext2D;
  paragraphLines: EditorLayoutLine[];
  state: EditorState;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  pageIndex: number;
  onUpdate: () => void;
  layer: "behind" | "front";
  painters: CanvasBlockPainters;
  dragPreviewStore?: DragPreviewStore;
  cellBounds?: { left: number; right: number };
}

/** Paint floating images and text boxes in shared `relativeHeight` order. */
export function drawFloatingObjectsForParagraph(
  options: CanvasFloatingParagraphOptions,
): void {
  const imageContext: FloatingImageParagraphContext = {
    ctx: options.ctx,
    state: options.state,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    onUpdate: options.onUpdate,
    pageIndex: options.pageIndex,
    mirrorMargins: options.state.document.settings?.mirrorMargins,
    dragPreviewStore: options.dragPreviewStore,
    cellBounds: options.cellBounds,
  };
  const textBoxContext: FloatingTextBoxParagraphContext = {
    ctx: options.ctx,
    state: options.state,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    pageIndex: options.pageIndex,
    onUpdate: options.onUpdate,
    painters: options.painters,
    dragPreviewStore: options.dragPreviewStore,
    cellBounds: options.cellBounds,
  };
  const signatureLineContext: FloatingSignatureLineParagraphContext = {
    ctx: options.ctx,
    state: options.state,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    pageIndex: options.pageIndex,
    onUpdate: options.onUpdate,
    mirrorMargins: options.state.document.settings?.mirrorMargins,
    cellBounds: options.cellBounds,
  };
  for (const entry of orderFloatingParagraphFragments(
    options.paragraphLines,
    options.layer,
  )) {
    if (entry.kind === "image") {
      drawFloatingImageFragmentForParagraph({
        context: imageContext,
        line: entry.line,
        fragment: entry.fragment,
        layer: options.layer,
      });
    } else if (entry.kind === "signatureLine") {
      drawFloatingSignatureLineFragmentForParagraph({
        context: signatureLineContext,
        line: entry.line,
        fragment: entry.fragment,
        layer: options.layer,
      });
    } else {
      drawFloatingTextBoxFragmentForParagraph({
        context: textBoxContext,
        line: entry.line,
        fragment: entry.fragment,
        layer: options.layer,
      });
    }
  }
}
