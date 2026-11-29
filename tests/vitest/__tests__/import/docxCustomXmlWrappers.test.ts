import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import type { EditorParagraphNode } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const W15 = "http://schemas.microsoft.com/office/word/2012/wordml";
const SECT_PR = `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr>`;

async function importBody(bodyXml: string) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="${W}" xmlns:w15="${W15}"><w:body>${bodyXml}${SECT_PR}</w:body></w:document>`,
  );
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

async function reexport(document: Awaited<ReturnType<typeof importBody>>) {
  const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
  return (await zip.file("word/document.xml")?.async("string")) ?? "";
}

const wrapperXml = `<w:customXml w:uri="urn:oasis:test" w:element="clause" w15:customAttr="keep"><w:customXmlPr><w:placeholder><w:docPart w:val="StandardClause"/></w:placeholder><w:attr w:uri="urn:oasis:meta" w:name="reviewer" w:val="legal"/></w:customXmlPr>`;

describe("DOCX typed customXml wrappers", () => {
  it("parses block-level w:customXml identity, properties and unknown attributes", async () => {
    const document = await importBody(
      `${wrapperXml}<w:p><w:r><w:t>Original</w:t></w:r></w:p></w:customXml>`,
    );
    const paragraph = document.sections![0]!.blocks[0] as EditorParagraphNode;
    const wrapper = paragraph.customXmlWrappers?.[0];
    expect(wrapper).toBeDefined();
    expect(wrapper!.uri).toBe("urn:oasis:test");
    expect(wrapper!.element).toBe("clause");
    expect(wrapper!.unknownAttributesXml).toContain('w15:customAttr="keep"');
    expect(wrapper!.customXmlPrXml).toContain("StandardClause");
    expect(wrapper!.customXmlPrXml).toContain("<w:attr");
  });

  it("round-trips a block wrapper with unknown attributes after an edit", async () => {
    const document = await importBody(
      `${wrapperXml}<w:p><w:r><w:t>Original</w:t></w:r></w:p></w:customXml>`,
    );
    const paragraph = document.sections![0]!.blocks[0] as EditorParagraphNode;
    paragraph.runs[0]!.text = "Edited";
    const xml = await reexport(document);
    const parsed = new DOMParser().parseFromString(xml, "application/xml");
    const wrappers = parsed.getElementsByTagNameNS(W, "customXml");
    expect(wrappers).toHaveLength(1);
    expect(wrappers[0]!.getAttributeNS(W, "uri")).toBe("urn:oasis:test");
    expect(wrappers[0]!.getAttributeNS(W, "element")).toBe("clause");
    expect(wrappers[0]!.getAttributeNS(W15, "customAttr")).toBe("keep");
    expect(xml).toContain("StandardClause");
    expect(xml).toContain('<w:attr w:uri="urn:oasis:meta"');
    expect(xml).toContain("Edited");
  });

  it("round-trips inline w:customXml around edited runs", async () => {
    const document = await importBody(
      `<w:p><w:customXml w:uri="urn:oasis:test" w:element="term"><w:r><w:t>Term</w:t></w:r></w:customXml></w:p>`,
    );
    const paragraph = document.sections![0]!.blocks[0] as EditorParagraphNode;
    expect(paragraph.runs[0]!.customXmlWrappers?.[0]!.element).toBe("term");
    paragraph.runs[0]!.text = "Renamed";
    const xml = await reexport(document);
    const parsed = new DOMParser().parseFromString(xml, "application/xml");
    const wrappers = parsed.getElementsByTagNameNS(W, "customXml");
    expect(wrappers).toHaveLength(1);
    expect(wrappers[0]!.getAttributeNS(W, "element")).toBe("term");
    expect(xml).toContain("Renamed");
  });
});
