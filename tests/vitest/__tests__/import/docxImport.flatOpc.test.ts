import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { getDocumentParagraphs, getParagraphText } from "@/core/model.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { exportEditorDocumentToFlatOpc } from "@/export/docx/exportEditorDocumentToFlatOpc.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import {
  isFlatOpcBuffer,
  loadDocxZip,
  parseFlatOpcPackage,
  serializeZipAsFlatOpc,
} from "@/ooxml/opc/flatOpc.js";

const word = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const office =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const pkg = "http://schemas.microsoft.com/office/2006/xmlPackage";
const ct = "http://schemas.openxmlformats.org/package/2006/content-types";
const rels = "http://schemas.openxmlformats.org/package/2006/relationships";

async function makeDocx(): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${word}" xmlns:r="${office}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><w:body><w:p><w:r><w:t>Flat &amp; OPC</w:t></w:r></w:p><w:p><w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:blipFill><a:blip r:embed="image"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${rels}"><Relationship Id="image" Type="${office}/image" Target="media/pixel.png"/></Relationships>`,
  );
  zip.file(
    "_rels/.rels",
    `<Relationships xmlns="${rels}"><Relationship Id="doc" Type="${office}/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="${ct}"><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file("word/media/pixel.png", "image-bytes");
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("Flat OPC packages", () => {
  it("imports a Flat OPC XML package with binary parts", async () => {
    const zip = await loadDocxZip(await makeDocx());
    const xml = await serializeZipAsFlatOpc(zip);
    const buffer = new TextEncoder().encode(xml).buffer;
    expect(isFlatOpcBuffer(buffer)).toBe(true);
    const document = await importDocxToEditorDocument(buffer);
    expect(getDocumentParagraphs(document).map(getParagraphText)[0]).toBe(
      "Flat & OPC",
    );
    expect(document.sourcePackage).toBeUndefined();
  });

  it("round-trips an edited document through source-preserving Flat OPC export", async () => {
    const original = await importDocxInWorker(await makeDocx());
    await exportEditorDocumentToDocxPreservingSource(original);
    const flat = await exportEditorDocumentToFlatOpc(original);
    expect(flat).toContain(`xmlns:pkg="${pkg}"`);
    expect(flat).toContain('pkg:name="/word/media/');
    expect(flat).toContain("<pkg:binaryData>");
    const reopened = await importDocxInWorker(
      new TextEncoder().encode(flat).buffer,
    );
    expect(getDocumentParagraphs(reopened).map(getParagraphText)[0]).toBe(
      "Flat & OPC",
    );
    expect(reopened.sourcePackage).toBeDefined();
  });

  it("rejects DTD declarations in Flat OPC input", async () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE foo><pkg:package xmlns:pkg="${pkg}"></pkg:package>`;
    await expect(
      importDocxToEditorDocument(new TextEncoder().encode(xml).buffer),
    ).rejects.toThrow(/DTD|Flat OPC/);
  });
});

describe("Flat OPC package validation", () => {
  it("rejects missing names, unsafe paths and duplicate parts", () => {
    const wrap = (partXml: string) =>
      `<pkg:package xmlns:pkg="${pkg}">${partXml}</pkg:package>`;
    expect(() =>
      parseFlatOpcPackage(wrap("<pkg:part/>")),
    ).toThrow(/missing pkg:name/);
    expect(() =>
      parseFlatOpcPackage(
        wrap(
          `<pkg:part pkg:name="/word/../escape.xml" pkg:contentType="application/xml"><pkg:xmlData><x/></pkg:xmlData></pkg:part>`,
        ),
      ),
    ).toThrow(/Unsafe Flat OPC part path/);
    expect(() =>
      parseFlatOpcPackage(
        wrap(
          `<pkg:part pkg:name="/word/a.xml" pkg:contentType="application/xml"><pkg:xmlData><a/></pkg:xmlData></pkg:part><pkg:part pkg:name="/word/a.xml" pkg:contentType="application/xml"><pkg:xmlData><b/></pkg:xmlData></pkg:part>`,
        ),
      ),
    ).toThrow(/Duplicate/);
  });

  it("round-trips empty XML parts and binary payloads", async () => {
    const zip = new JSZip();
    zip.file("word/empty.xml", "");
    zip.file("word/data.bin", new Uint8Array([0, 255, 1]));
    zip.file(
      "[Content_Types].xml",
      `<Types xmlns="${ct}"><Default Extension="bin" ContentType="application/octet-stream"/><Override PartName="/word/empty.xml" ContentType="application/xml"/></Types>`,
    );
    const xml = await serializeZipAsFlatOpc(zip);
    const parsed = parseFlatOpcPackage(xml);
    expect(await parsed.file("word/empty.xml")?.async("string")).toBe("");
    expect(
      Array.from(await parsed.file("word/data.bin")!.async("uint8array")),
    ).toEqual([0, 255, 1]);
  });
});
