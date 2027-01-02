import type {
  EditorDocument,
  EditorLayoutLine,
  EditorPageSettings,
} from "@/core/model.js";
import type { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import type { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { orderFloatingParagraphFragments } from "@/layoutProjection/floatingStacking.js";
import type { BlockDrawers } from "./blockDrawers.js";
import {
  drawFloatingImageFragmentForParagraph,
  drawFloatingSignatureLineFragmentForParagraph,
  type PdfFloatingImageParagraphContext,
} from "./drawFragment.js";
import {
  drawFloatingTextBoxFragmentForParagraph,
  type PdfFloatingTextBoxParagraphContext,
} from "./drawTextBoxShape.js";

export interface PdfFloatingParagraphOptions {
  writer: OasisPdfWriter;
  document: EditorDocument;
  fontRegistry: PdfFontRegistry;
  pageIndex: number;
  lines: EditorLayoutLine[];
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  drawers: BlockDrawers;
  layer: "behind" | "front";
  cellBounds?: { left: number; right: number };
}

/** Paint floating images and text boxes in shared `relativeHeight` order. */
export async function drawFloatingObjectsForParagraph(
  options: PdfFloatingParagraphOptions,
): Promise<void> {
  const imageContext: PdfFloatingImageParagraphContext = {
    writer: options.writer,
    pageIndex: options.pageIndex,
    document: options.document,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    cellBounds: options.cellBounds,
  };
  const textBoxContext: PdfFloatingTextBoxParagraphContext = {
    writer: options.writer,
    document: options.document,
    fontRegistry: options.fontRegistry,
    pageIndex: options.pageIndex,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    drawers: options.drawers,
    cellBounds: options.cellBounds,
  };
  for (const entry of orderFloatingParagraphFragments(
    options.lines,
    options.layer,
  )) {
    if (entry.kind === "image") {
      await drawFloatingImageFragmentForParagraph({
        context: imageContext,
        line: entry.line,
        fragment: entry.fragment,
        layer: options.layer,
      });
    } else if (entry.kind === "signatureLine") {
      await drawFloatingSignatureLineFragmentForParagraph({
        context: imageContext,
        line: entry.line,
        fragment: entry.fragment,
        layer: options.layer,
      });
    } else {
      await drawFloatingTextBoxFragmentForParagraph({
        context: textBoxContext,
        line: entry.line,
        fragment: entry.fragment,
        layer: options.layer,
      });
    }
  }
}
