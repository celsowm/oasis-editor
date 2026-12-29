import type { EditorDocument } from "@/core/model.js";
import { exportEditorDocumentToDocx } from "./exportEditorDocumentToDocx.js";
import {
  exportEditorDocumentToDocxPreservingSource,
  type DocxSourcePreservationOptions,
} from "./exportEditorDocumentToDocxPreservingSource.js";
import { docxBufferToFlatOpc } from "@/ooxml/opc/flatOpc.js";

/**
 * Writes the document as a Flat OPC (single XML) package. Imported source
 * packages go through the same source-preserving export path as DOCX; fresh
 * documents use canonical export.
 */
export async function exportEditorDocumentToFlatOpc(
  document: EditorDocument,
  options: DocxSourcePreservationOptions = {},
): Promise<string> {
  const buffer = document.sourcePackage
    ? await exportEditorDocumentToDocxPreservingSource(document, options)
    : await exportEditorDocumentToDocx(document);
  return docxBufferToFlatOpc(buffer);
}

/** Flat OPC as a Blob suitable for browser downloads. */
export async function exportEditorDocumentToFlatOpcBlob(
  document: EditorDocument,
  options: DocxSourcePreservationOptions = {},
): Promise<Blob> {
  return new Blob([await exportEditorDocumentToFlatOpc(document, options)], {
    type: "application/xml",
  });
}
