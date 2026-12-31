import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import type { EditorParagraphNode, EditorTableNode } from "@/core/model.js";
import { resolveImageSrc } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG = "http://schemas.openxmlformats.org/package/2006/relationships";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PIC = "http://schemas.openxmlformats.org/drawingml/2006/picture";

async function buildDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:commentRangeStart w:id="4"/><w:r><w:t>Target</w:t></w:r><w:commentRangeEnd w:id="4"/><w:r><w:commentReference w:id="4"/></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/comments.xml",
    `<w:comments xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:pic="${PIC}"><w:comment w:id="4" w:author="Rich"><w:p><w:r><w:t>Intro</w:t></w:r></w:p><w:tbl><w:tblPr/><w:tblGrid><w:gridCol w:w="3000"/></w:tblGrid><w:tr><w:tc><w:tcPr/><w:p><w:r><w:t>Cell</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="1" name="Picture"/><a:graphic><a:graphicData uri="${PIC}"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="Picture"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg"/></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="95250" cy="95250"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:comment></w:comments>`,
  );
  zip.file(
    "word/_rels/comments.xml.rels",
    `<Relationships xmlns="${PKG}"><Relationship Id="rIdImg" Type="${R}/image" Target="media/photo.png"/></Relationships>`,
  );
  zip.file(
    "word/media/photo.png",
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4//8/AwAI/AL+Xh6qAAAAAElFTkSuQmCC",
    { base64: true },
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("rich comment block bodies", () => {
  it("imports and exports tables and images inside comment bodies", async () => {
    const document = await importDocxToEditorDocument(await buildDocx());
    const comment = document.comments!.items[document.comments!.order[0]!]!;
    expect(comment.text).toContain("Intro");
    expect(comment.blocks?.some((block) => block.type === "table")).toBe(true);
    const table = comment.blocks!.find(
      (block): block is EditorTableNode => block.type === "table",
    )!;
    const cellParagraph = table.rows[0]!.cells[0]!.blocks[0] as EditorParagraphNode;
    expect(cellParagraph.runs.map((run) => run.text).join("")).toBe("Cell");
    const imageParagraph = comment.blocks!.at(-1) as EditorParagraphNode;
    const imageRun = imageParagraph.runs.find((run) => run.kind === "image");
    expect(imageRun?.kind).toBe("image");
    if (imageRun?.kind === "image") {
      expect(resolveImageSrc(document, imageRun.image.src)).toContain(
        "data:image/png;base64,",
      );
    }

    const exported = await exportEditorDocumentToDocx(document);
    const zip = await JSZip.loadAsync(exported);
    const comments = await zip.file("word/comments.xml")?.async("string");
    expect(comments).toMatch(/<w:tbl\b/);
    expect(comments).toContain("Cell");
    expect(comments).toMatch(/<w:drawing\b/);
    const rels = await zip.file("word/_rels/comments.xml.rels")?.async("string");
    expect(rels).toContain("/image");

    const reopened = await importDocxToEditorDocument(exported);
    const again = reopened.comments!.items[reopened.comments!.order[0]!]!;
    expect(again.blocks?.some((block) => block.type === "table")).toBe(true);
    const reopenedImageParagraph = again.blocks!.at(-1) as EditorParagraphNode;
    expect(
      reopenedImageParagraph.runs.some((run) => run.kind === "image"),
    ).toBe(true);
  });
});
