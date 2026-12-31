import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import type { EditorTableNode } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

async function buildBorderDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}"><w:body>
<w:tbl><w:tblPr><w:tblBorders>
  <w:top w:val="double" w:sz="8" w:space="0" w:color="112233"/>
  <w:bottom w:val="apples" w:sz="8" w:space="0" w:color="445566"/>
</w:tblBorders></w:tblPr>
<w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid>
<w:tr><w:tc><w:tcPr><w:tcW w:w="3000" w:type="dxa"/></w:tcPr><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr>
</w:tbl><w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("table border style preservation", () => {
  it("retains double and artistic border source values while using line fallbacks", async () => {
    const document = await importDocxToEditorDocument(await buildBorderDocx());
    const table = document.sections![0]!.blocks[0] as EditorTableNode;
    expect(table.style?.borders?.borderTop).toMatchObject({
      type: "solid",
      width: 1,
      color: "#112233",
      sourceStyle: "double",
    });
    expect(table.style?.borders?.borderBottom).toMatchObject({
      type: "solid",
      width: 1,
      color: "#445566",
      sourceStyle: "apples",
    });
    const exported = await exportEditorDocumentToDocx(document);
    const xml = await (await JSZip.loadAsync(exported))
      .file("word/document.xml")!
      .async("string");
    expect(xml).toContain('w:val="double"');
    expect(xml).toContain('w:val="apples"');
  });
});
