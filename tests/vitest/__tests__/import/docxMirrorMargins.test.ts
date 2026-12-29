import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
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

async function settingsXml(
  document: Awaited<ReturnType<typeof importFixture>>,
): Promise<string> {
  const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
  return (await zip.file("word/settings.xml")?.async("string")) ?? "";
}

describe("DOCX w:mirrorMargins", () => {
  it("reserves the gutter at the top of both mirrored pages and exports the original margins", async () => {
    const document = await importFixture("mirror_margins_on");
    const margins = document.sections![0]!.pageSettings.margins;
    margins.gutter = 24;
    document.settings = { ...document.settings, gutterAtTop: true };
    const saved = await exportEditorDocumentToDocx(document);
    const reopened = await importDocxToEditorDocument(saved);
    expect(reopened.settings?.gutterAtTop).toBe(true);
    expect(reopened.sections![0]!.pageSettings.margins).toEqual(margins);
    const [odd, even] = projectDocumentLayout(reopened).pages.map(
      (page) => page.pageSettings.margins,
    );
    expect(odd).toEqual({ ...margins, top: margins.top + 24, gutter: 0 });
    expect(even).toEqual({ ...odd, left: margins.right, right: margins.left });
  });

  it("imports the flag and round-trips it through export", async () => {
    const document = await importFixture("mirror_margins_on");
    expect(document.settings?.mirrorMargins).toBe(true);
    expect(await settingsXml(document)).toMatch(/<w:mirrorMargins\b/);
    const reimported = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(document),
    );
    expect(reimported.settings?.mirrorMargins).toBe(true);
  });

  it("leaves the flag unset when the document does not mirror", async () => {
    const document = await importFixture("mirror_margins_off");
    expect(document.settings?.mirrorMargins).toBeUndefined();
    expect(await settingsXml(document)).not.toMatch(/<w:mirrorMargins\b/);
  });

  it("emits the flag for a document that has no source package", async () => {
    const document = await importFixture("mirror_margins_off");
    document.settings = { ...document.settings, mirrorMargins: true };
    delete (document as { sourcePackage?: unknown }).sourcePackage;
    expect(await settingsXml(document)).toMatch(/<w:mirrorMargins\b/);
  });

  it("swaps margins on even pages only, keeping the content width", async () => {
    const document = await importFixture("mirror_margins_on");
    const layout = projectDocumentLayout(document);
    const [odd, even] = layout.pages.map((page) => page.pageSettings.margins);
    expect(even!.left).toBe(odd!.right);
    expect(even!.right).toBe(odd!.left + odd!.gutter);
    const width = (m: NonNullable<typeof odd>, w: number) =>
      w - m.left - m.right - m.gutter;
    expect(width(even!, layout.pages[1]!.pageSettings.width)).toBe(
      width(odd!, layout.pages[0]!.pageSettings.width),
    );
  });

  it("does not swap when mirroring is off", async () => {
    const document = await importFixture("mirror_margins_off");
    const layout = projectDocumentLayout(document);
    expect(layout.pages[1]!.pageSettings.margins.left).toBe(
      layout.pages[0]!.pageSettings.margins.left,
    );
  });
});
