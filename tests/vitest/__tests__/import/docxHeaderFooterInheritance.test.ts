import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PR = "http://schemas.openxmlformats.org/package/2006/relationships";

describe("header and footer inheritance", () => {
  it("inherits the previous section's stories when a later section omits references", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<w:document xmlns:w="${W}" xmlns:r="${R}"><w:body>
        <w:p><w:pPr><w:sectPr><w:headerReference w:type="default" r:id="rIdH"/><w:footerReference w:type="default" r:id="rIdF"/><w:type w:val="nextPage"/></w:sectPr></w:pPr><w:r><w:t>First section</w:t></w:r></w:p>
        <w:p><w:r><w:t>Second section</w:t></w:r></w:p>
        <w:sectPr/>
      </w:body></w:document>`,
    );
    zip.file(
      "word/_rels/document.xml.rels",
      `<Relationships xmlns="${PR}"><Relationship Id="rIdH" Type="${R}/header" Target="header1.xml"/><Relationship Id="rIdF" Type="${R}/footer" Target="footer1.xml"/></Relationships>`,
    );
    zip.file(
      "word/header1.xml",
      `<w:hdr xmlns:w="${W}"><w:p><w:r><w:t>Inherited header</w:t></w:r></w:p></w:hdr>`,
    );
    zip.file(
      "word/footer1.xml",
      `<w:ftr xmlns:w="${W}"><w:p><w:r><w:t>Inherited footer</w:t></w:r></w:p></w:ftr>`,
    );
    const document = await importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    expect(document.sections).toHaveLength(2);
    const layout = projectDocumentLayout(document);
    expect(layout.pages).toHaveLength(2);
    for (const page of layout.pages) {
      expect(page.headerBlocks?.[0]?.layout?.text).toBe("Inherited header");
      expect(page.footerBlocks?.[0]?.layout?.text).toBe("Inherited footer");
    }
  });
});
