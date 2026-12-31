import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { getDocumentParagraphs } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function documentXml(buffer: ArrayBuffer): Promise<string> {
  return (
    (await (await JSZip.loadAsync(buffer)).file("word/document.xml")!.async("string")) ?? ""
  );
}

describe("DOCX paragraph identity metadata", () => {
  it("generates stable distinct w14:paraId and w14:textId for new paragraphs", async () => {
    const document = createEditorDocument([
      createEditorParagraphFromRuns([{ text: "First" }]),
      createEditorParagraphFromRuns([{ text: "Second" }]),
    ]);
    const exported = await exportEditorDocumentToDocx(document);
    const xml = await documentXml(exported);
    const paraIds = [...xml.matchAll(/w14:paraId="([0-9A-F]{8})"/g)].map(
      (match) => match[1],
    );
    const textIds = [...xml.matchAll(/w14:textId="([0-9A-F]{8})"/g)].map(
      (match) => match[1],
    );
    expect(paraIds).toHaveLength(2);
    expect(textIds).toHaveLength(2);
    expect(new Set(paraIds).size).toBe(2);
    expect(new Set(textIds).size).toBe(2);
    expect(paraIds.every((id) => id !== "00000000")).toBe(true);

    const reopened = await importDocxToEditorDocument(exported);
    const again = await documentXml(
      await exportEditorDocumentToDocx(reopened),
    );
    expect(again).toContain(`w14:paraId="${paraIds[0]}"`);
    expect(again).toContain(`w14:textId="${textIds[0]}"`);
  });

  it("preserves imported identities while adding missing textId metadata", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}" xmlns:w14="http://schemas.microsoft.com/office/word/2010/wordml"><w:body><w:p w14:paraId="1234ABCD"><w:r><w:t>Imported</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
    );
    const buffer = await zip.generateAsync({ type: "arraybuffer" });
    const document = await importDocxToEditorDocument(buffer);
    expect(getDocumentParagraphs(document)).toHaveLength(1);
    const canonical = await documentXml(
      await exportEditorDocumentToDocx(document),
    );
    expect(canonical).toContain('w14:paraId="1234ABCD"');
    expect(canonical).toMatch(/w14:textId="[0-9A-F]{8}"/);

    await attachDocxSourcePackage(document, buffer);
    const preserved = await documentXml(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(preserved).toContain('w14:paraId="1234ABCD"');
  });
});
