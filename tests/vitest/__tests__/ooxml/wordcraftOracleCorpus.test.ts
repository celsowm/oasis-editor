import { describe, expect, it } from "vitest";
import { readdir, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

const corpus = process.env.OASIS_WORDCRAFT_CORPUS;
const output = process.env.OASIS_WORDCRAFT_OUTPUT;

describe.skipIf(!corpus || !output)("WordCraft oracle corpus (Oasis side)", () => {
  it("exports the characterization corpus to searchable PDFs with geometry", async () => {
    await mkdir(output!, { recursive: true });
    const files = (await readdir(corpus!))
      .filter((name) => name.endsWith(".docx"))
      .sort();
    expect(files.length).toBeGreaterThan(0);
    const manifest: Array<{
      file: string;
      pages: number;
      lines: number;
      ruleCount: number;
      text: string;
    }> = [];
    for (const file of files) {
      const bytes = await import("node:fs/promises").then((fs) =>
        fs.readFile(join(corpus!, file)),
      );
      const document = await importDocxToEditorDocument(
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer,
      );
      const blob = await exportEditorDocumentToPdfBlob(document);
      const pdf = new Uint8Array(await blob.arrayBuffer());
      await writeFile(join(output!, file.replace(/\.docx$/, ".pdf")), pdf);
      const pages = extractPdfPages(Buffer.from(pdf));
      manifest.push({
        file,
        pages: pages.length,
        lines: pages.reduce((total, page) => total + page.lines.length, 0),
        ruleCount: pages.reduce((total, page) => total + page.rules.length, 0),
        text: pages
          .flatMap((page) => page.lines.map((line) => line.text))
          .join(""),
      });
    }
    await writeFile(
      join(output!, "oasis-manifest.json"),
      JSON.stringify({ files: manifest }, null, 2),
    );
    console.info(`Oasis oracle corpus: ${manifest.length} PDFs`);
  }, 60000);
});
