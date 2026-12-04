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

  it("defaults restart to newPage and countBy to 1 per the schema", async () => {
    const document = await importFixture("line_numbers_continuous");
    const section = getDocumentSections(document)[0]!;
    section.lineNumbering = undefined;
    // A bare element has the schema defaults.
    const bare = await importFixture("line_numbers_restart_page");
    expect(getDocumentSections(bare)[0]!.lineNumbering?.restart).toBe(
      "newPage",
    );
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
