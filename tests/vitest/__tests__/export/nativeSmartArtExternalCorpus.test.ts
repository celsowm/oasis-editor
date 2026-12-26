import { describe, it, expect } from "vitest";
import { readFile, writeFile } from "node:fs/promises";
import JSZip from "jszip";
import { getDocumentParagraphs } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import {
  resolveSmartArtCachedScene,
  resolveConvertibleSmartArt,
} from "@/ooxml/word/nativeSmartArtSource.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

// Optional independent witness from LibreOffice's pinned regression corpus:
// https://raw.githubusercontent.com/LibreOffice/core/57450afb768c085df0ba2344aa94b5f843060178/sw/qa/extras/ooxmlexport/data/smartart.docx
// The third-party DOCX is deliberately not bundled. See docs for reproduction.
const path = process.env.OASIS_WORD_SMARTART_FIXTURE;
describe.skipIf(!path)("independent Word SmartArt cache witness", () => {
  it("reads four cached shapes, renders their labels, and preserves all five related parts", async () => {
    const bytes = await readFile(path!);
    const buffer = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    ) as ArrayBuffer;
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(buffer),
      buffer,
    );
    const run = getDocumentParagraphs(doc)
      .flatMap((p) => p.runs)
      .find((r) => r.kind === "opaque" && r.opaque.objectKind === "diagram");
    if (!run || run.kind !== "opaque")
      throw Error("Expected Word SmartArt diagram");
    const scene = resolveSmartArtCachedScene(
      doc.sourcePackage,
      run.opaque,
      doc.design?.themeData,
    );
    expect(scene?.shapes).toHaveLength(4);
    expect(scene?.shapes[0]?.fill).toBe("#D0D8E8");
    expect(scene?.shapes[0]?.text).toBeUndefined();
    expect(scene?.shapes.slice(1).map((s) => s.fill)).toEqual([
      "#4F81BD",
      "#4F81BD",
      "#4F81BD",
    ]);
    const labels = ["Sample", "SmartArt", "LibreOffice?"];
    expect(
      scene?.shapes.slice(1).map((s) => s.text?.paragraphs[0]?.text),
    ).toEqual(labels);
    expect(
      resolveConvertibleSmartArt(doc.sourcePackage, run.opaque),
    ).toBeUndefined();
    const pdf = Buffer.from(
      await (await exportEditorDocumentToPdfBlob(doc)).arrayBuffer(),
    );
    const text = extractPdfPages(pdf)
      .flatMap((p) => p.lines.map((line) => line.text))
      .join(" ");
    for (const label of labels) expect(text).toContain(label);
    if (process.env.OASIS_SMARTART_PDF_OUTPUT)
      await writeFile(process.env.OASIS_SMARTART_PDF_OUTPUT, pdf);
    const original = await JSZip.loadAsync(buffer);
    const exported = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    const parts = Object.keys(original.files).filter(
      (p) => p.startsWith("word/diagrams/") && !original.files[p]!.dir,
    );
    expect(parts).toHaveLength(5);
    for (const part of parts)
      expect(await exported.file(part)?.async("string")).toBe(
        await original.file(part)?.async("string"),
      );
  }, 20000);
});
