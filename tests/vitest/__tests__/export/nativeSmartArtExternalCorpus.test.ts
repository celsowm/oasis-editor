import { hitTestCachedSmartArtNode } from "@/ooxml/word/smartArtCachedHitTest.js";
import {
  getSelectedSmartArtNodeId,
  selectSmartArtNode,
  stepSelectedSmartArtNode,
} from "@/core/commands/nativeSmartArtSelection.js";
import {
  getDocumentParagraphs as collectParagraphs,
  paragraphOffsetToPosition,
} from "@/core/model.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { setNativeSmartArtNodeText } from "@/core/commands/nativeSmartArt.js";
import { getSelectedImportedSmartArtTextNodes } from "@/core/commands/nativeSmartArtSourceText.js";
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
    const p = collectParagraphs(doc).find((p) => p.runs.includes(run))!;
    const offset = p.runs
      .slice(0, p.runs.indexOf(run))
      .reduce((n, r) => n + r.text.length, 0);
    const state = {
      ...createEditorStateFromDocument(doc),
      selection: {
        anchor: paragraphOffsetToPosition(p, offset),
        focus: paragraphOffsetToPosition(p, offset + 1),
      },
    };
    const nodes = getSelectedImportedSmartArtTextNodes(state);
    expect(nodes.map((n) => n.text)).toEqual(labels);
    const eligible = new Set(nodes.map((node) => node.id));
    const box = scene!.shapes[1]!.text!.box;
    const hit = hitTestCachedSmartArtNode(
      scene!,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
      eligible,
    );
    expect(hit).toBe(nodes[0]!.id);
    expect(
      hitTestCachedSmartArtNode(scene!, { x: 400, y: 60 }, eligible),
    ).toBeUndefined();
    const focused = selectSmartArtNode(state, hit);
    expect(focused.document).toBe(state.document);
    const second = stepSelectedSmartArtNode(focused, 1);
    expect(getSelectedSmartArtNodeId(second)).toBe(nodes[1]!.id);
    const back = stepSelectedSmartArtNode(second, -1);
    expect(getSelectedSmartArtNodeId(back)).toBe(nodes[0]!.id);
    const edited = setNativeSmartArtNodeText(back, {
      nodeId: nodes[0]!.id,
      text: "Nó & <A>",
    });
    expect(edited.document.nativeSmartArtTextIntent?.edits[0]?.text).toBe(
      "Nó & <A>",
    );
    const editedPdf = Buffer.from(
      await (
        await exportEditorDocumentToPdfBlob(edited.document)
      ).arrayBuffer(),
    );
    expect(
      extractPdfPages(editedPdf)
        .flatMap((p) => p.lines.map((l) => l.text))
        .join(" "),
    ).toContain("Nó & <A>");
    const editedBuffer = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const editedZip = await JSZip.loadAsync(editedBuffer);
    for (const part of parts) {
      const before = await original.file(part)!.async("string");
      expect(await editedZip.file(part)!.async("string")).toBe(
        /\/(data|drawing)1\.xml$/.test(part)
          ? before.replace(">Sample<", ">Nó &amp; &lt;A&gt;<")
          : before,
      );
    }
    if (process.env.OASIS_SMARTART_EDITED_DOCX_OUTPUT)
      await writeFile(
        process.env.OASIS_SMARTART_EDITED_DOCX_OUTPUT,
        new Uint8Array(editedBuffer),
      );
  }, 20000);
});
