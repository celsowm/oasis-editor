import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { getDocumentSections } from "@/core/model.js";
import {
  buildDocx,
  fixtures,
  // @ts-expect-error plain ESM fixture module shared with the pagination oracle
} from "../../../../scripts/wordcraft-oracle/pagination/fixtures.mjs";

async function importFixture(name: string) {
  const buffer = await buildDocx(fixtures[name]);
  return importDocxToEditorDocument(
    buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ),
  );
}

describe("DOCX w:lnNumType", () => {
  it("imports countBy, start and restart", async () => {
    const document = await importFixture("line_numbers_start_and_suppress");
    expect(getDocumentSections(document)[0]!.lineNumbering).toEqual({
      countBy: 1,
      start: 10,
      restart: "continuous",
    });
  });

  it("defaults restart to newPage and treats a missing or zero countBy as off", async () => {
    const document = await importFixture("line_numbers_continuous");
    const section = getDocumentSections(document)[0]!;
    section.lineNumbering = undefined;
    // A bare element has the schema defaults.
    const bare = await importFixture("line_numbers_restart_page");
    expect(getDocumentSections(bare)[0]!.lineNumbering?.restart).toBe(
      "newPage",
    );
    const missingCountBy = new JSZip();
    missingCountBy.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p><w:sectPr><w:lnNumType w:distance="0"/></w:sectPr></w:body></w:document>`,
    );
    const imported = await importDocxToEditorDocument(
      await missingCountBy.generateAsync({ type: "arraybuffer" }),
    );
    expect(getDocumentSections(imported)[0]!.lineNumbering).toBeUndefined();
    const exported = await exportEditorDocumentToDocx(imported);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).not.toContain("w:lnNumType");
    const zeroCountBy = new JSZip();
    zeroCountBy.file(
      "word/document.xml",
      `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p><w:sectPr><w:lnNumType w:countBy="0"/></w:sectPr></w:body></w:document>`,
    );
    const importedZero = await importDocxToEditorDocument(
      await zeroCountBy.generateAsync({ type: "arraybuffer" }),
    );
    expect(
      getDocumentSections(importedZero)[0]!.lineNumbering,
    ).toBeUndefined();
  });

  it("round-trips through export exactly once", async () => {
    const document = await importFixture("line_numbers_count_by_5");
    const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml.match(/<w:lnNumType\b/g)).toHaveLength(1);
    expect(xml).toMatch(/<w:lnNumType w:countBy="5" w:start="0" w:restart="continuous"\/>/);
    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(document),
    );
    expect(getDocumentSections(reimported)[0]!.lineNumbering).toEqual({
      countBy: 5,
      start: 0,
      restart: "continuous",
    });
  });
});
