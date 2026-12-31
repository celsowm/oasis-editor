import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { getDocumentParagraphs } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function packageWithWrappers(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:pPr><w:bidi/></w:pPr>` +
      '<w:dir w:val="rtl"><w:r><w:t>مرحبا</w:t></w:r></w:dir>' +
      '<w:bdo w:val="ltr"><w:r><w:t>abc</w:t></w:r></w:bdo>' +
      '</w:p><w:sectPr/></w:body></w:document>',
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("paragraph direction and override wrappers", () => {
  it("imports, exports and reimports w:bidi, w:dir and w:bdo", async () => {
    const document = await importDocxToEditorDocument(
      await packageWithWrappers(),
    );
    const paragraph = getDocumentParagraphs(document)[0]!;
    expect(paragraph.style?.bidi).toBe(true);
    expect(paragraph.runs[0]).toMatchObject({
      text: "مرحبا",
      directionWrapper: { kind: "dir", val: "rtl" },
      styles: { rtl: true },
    });
    expect(paragraph.runs[1]).toMatchObject({
      text: "abc",
      directionWrapper: { kind: "bdo", val: "ltr" },
      styles: { rtl: false },
    });
    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const xml = (await zip.file("word/document.xml")?.async("string")) ?? "";
    expect(xml).toContain("<w:bidi/>");
    expect(xml).toContain('<w:dir w:val="rtl">');
    expect(xml).toContain('<w:bdo w:val="ltr">');
    const reopened = await importDocxToEditorDocument(exported);
    const reopenedParagraph = getDocumentParagraphs(reopened)[0]!;
    expect(reopenedParagraph.style?.bidi).toBe(true);
    expect(reopenedParagraph.runs[0]?.directionWrapper).toEqual({
      kind: "dir",
      val: "rtl",
    });
    expect(reopenedParagraph.runs[1]?.directionWrapper).toEqual({
      kind: "bdo",
      val: "ltr",
    });
  });
});
