import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { getDocumentSections } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function buildPageBordersDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Border</w:t></w:r></w:p>
<w:sectPr>
  <w:pgSz w:w="12240" w:h="15840"/>
  <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
  <w:pgBorders w:display="firstPage" w:offsetFrom="text" w:zOrder="front">
    <w:top w:val="double" w:sz="16" w:space="10" w:color="FF0000"/>
    <w:left w:val="dashed" w:sz="8" w:space="4" w:color="00FF00"/>
    <w:bottom w:val="apples" w:sz="8" w:space="6" w:color="0000FF"/>
    <w:right w:val="dotted" w:sz="4" w:space="2" w:color="112233"/>
  </w:pgBorders>
</w:sectPr></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("DOCX page borders", () => {
  it("imports per-edge borders, display, offsetFrom, zOrder and artistic source val", async () => {
    const document = await importDocxToEditorDocument(
      await buildPageBordersDocx(),
    );
    const border = getDocumentSections(document)[0]!.pageBorder!;
    expect(border).toMatchObject({
      display: "firstPage",
      offsetFrom: "text",
      zOrder: "front",
      style: "double",
      color: "#FF0000",
      width: 2,
      distance: 10,
      edges: {
        top: { style: "double", color: "#FF0000", width: 2, distance: 10 },
        left: { style: "dashed", color: "#00FF00", width: 1, distance: 4 },
        bottom: {
          style: "single",
          color: "#0000FF",
          width: 1,
          distance: 6,
          sourceStyle: "apples",
        },
        right: { style: "dotted", color: "#112233", width: 0.5, distance: 2 },
      },
    });

    const exported = await exportEditorDocumentToDocx(document);
    const xml = await (await JSZip.loadAsync(exported))
      .file("word/document.xml")!
      .async("string");
    expect(xml).toContain(
      '<w:pgBorders w:offsetFrom="text" w:display="firstPage" w:zOrder="front">',
    );
    expect(xml).toContain(
      '<w:top w:val="double" w:sz="16" w:space="10" w:color="FF0000"/>',
    );
    expect(xml).toContain(
      '<w:bottom w:val="apples" w:sz="8" w:space="6" w:color="0000FF"/>',
    );

    const reopened = await importDocxToEditorDocument(exported);
    expect(getDocumentSections(reopened)[0]!.pageBorder).toEqual(border);
  });
});
