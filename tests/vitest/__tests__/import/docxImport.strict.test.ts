import JSZip from "jszip";
import { expect, it } from "vitest";
import {
  getDocumentParagraphs,
  getParagraphText,
  resolveImageSrc,
} from "@/core/model.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

it("imports Strict namespaces and image relationships without rewriting literal URLs", async () => {
  const strict = "http://purl.oclc.org/ooxml/";
  const word = strict + "wordprocessingml/main";
  const office = strict + "officeDocument/relationships";
  const text = word + ' xmlns:w="' + word + '"';
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${word}" xmlns:r="${office}" xmlns:wp="${strict}drawingml/wordprocessingDrawing" xmlns:a="${strict}drawingml/main" xmlns:pic="${strict}drawingml/picture"><w:body>
    <w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr><w:r><w:t>${text}</w:t></w:r></w:p>
    <w:p><w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><a:graphic><a:graphicData uri="${strict}drawingml/picture"><pic:pic><pic:blipFill><a:blip r:embed="image"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>
    <w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/styles.xml",
    `<w:styles xmlns:w="${word}"><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:rPr><w:b/></w:rPr></w:style></w:styles>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="image" Type="${office}/image" Target="media/image.png"/><Relationship Id="styles" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file(
    "_rels/.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="doc" Type="${office}/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file("word/media/image.png", "image");
  const doc = await importDocxInWorker(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
  const output = await exportEditorDocumentToDocxPreservingSource(doc);
  for (const current of [doc, await importDocxInWorker(output)]) {
    const [title, picture] = getDocumentParagraphs(current);
    expect(getParagraphText(title!)).toBe(text);
    expect(current.styles?.Title?.textStyle?.bold).toBe(true);
    const run = picture!.runs[0]!;
    expect(run.kind).toBe("image");
    if (run.kind === "image")
      expect(resolveImageSrc(current, run.image.src)).toBe(
        "data:image/png;base64,aW1hZ2U=",
      );
    expect(projectDocumentLayout(current).pages).toHaveLength(1);
  }
});
