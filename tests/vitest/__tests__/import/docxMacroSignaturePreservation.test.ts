import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { getDocumentParagraphs, getParagraphText } from "@/core/model.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL =
  "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "http://schemas.openxmlformats.org/package/2006/content-types";

async function buildMacroPackage(
  flavor: "docm" | "dotm" | "dotx",
): Promise<ArrayBuffer> {
  const mainContentType =
    flavor === "docm"
      ? "application/vnd.ms-word.document.macroEnabled.main+xml"
      : flavor === "dotm"
        ? "application/vnd.ms-word.template.macroEnabledTemplate.main+xml"
        : "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml";
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="${CT}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${mainContentType}"/><Override PartName="/word/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/><Override PartName="/word/vbaProjectSignature.bin" ContentType="application/vnd.ms-office.vbaProjectSignature"/><Override PartName="/word/vbaData.xml" ContentType="application/vnd.ms-word.vbaData+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<Relationships xmlns="${PKG_REL}"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `<Relationships xmlns="${PKG_REL}"><Relationship Id="rIdVba" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/><Relationship Id="rIdVbaData" Type="http://schemas.microsoft.com/office/2006/relationships/wordVbaData" Target="vbaData.xml"/></Relationships>`,
  );
  zip.file(
    "word/_rels/vbaProject.bin.rels",
    `<Relationships xmlns="${PKG_REL}"><Relationship Id="rIdSig" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProjectSignature" Target="vbaProjectSignature.bin"/></Relationships>`,
  );
  zip.file("word/vbaProject.bin", new Uint8Array([0, 1, 2, 3, 255, 254]));
  zip.file(
    "word/vbaProjectSignature.bin",
    new Uint8Array([9, 8, 7, 6]),
  );
  zip.file(
    "word/vbaData.xml",
    `<w:wordDocument xmlns:w="${W}"><w:attachedTemplate/></w:wordDocument>`,
  );
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${W}"><w:body><w:p><w:r><w:t>Macro document</w:t></w:r></w:p><w:sectPr/></w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("macro-enabled packages and VBA signatures", () => {
  it.each(["docm", "dotm", "dotx"] as const)(
    "detects the %s flavor and inventories macro payloads",
    async (flavor) => {
      const document = await importDocxInWorker(
        await buildMacroPackage(flavor),
      );
      expect(document.sourcePackage?.flavor).toBe(flavor);
      expect(document.sourcePackage?.macroInspection).toMatchObject({
        flavor,
        macroEnabled: true,
        vbaProjectPaths: ["word/vbaProject.bin"],
        vbaSignaturePaths: ["word/vbaProjectSignature.bin"],
      });
    },
  );

  it("preserves macro bytes, flavor content type and signatures after editing", async () => {
    const original = await buildMacroPackage("docm");
    const document = await importDocxInWorker(original);
    getDocumentParagraphs(document)[0]!.runs[0]!.text = "Edited macro document";
    const output = await exportEditorDocumentToDocxPreservingSource(document);
    const zip = await JSZip.loadAsync(output);

    const contentTypes =
      (await zip.file("[Content_Types].xml")?.async("string")) ?? "";
    expect(contentTypes).toContain(
      'ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"',
    );
    expect(contentTypes).not.toContain(
      'PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"',
    );
    expect(
      Array.from(
        await zip.file("word/vbaProject.bin")!.async("uint8array"),
      ),
    ).toEqual([0, 1, 2, 3, 255, 254]);
    expect(
      Array.from(
        await zip.file("word/vbaProjectSignature.bin")!.async("uint8array"),
      ),
    ).toEqual([9, 8, 7, 6]);
    const documentRels =
      (await zip.file("word/_rels/document.xml.rels")?.async("string")) ?? "";
    expect(documentRels).toContain("vbaProject.bin");
    const vbaRels =
      (await zip
        .file("word/_rels/vbaProject.bin.rels")
        ?.async("string")) ?? "";
    expect(vbaRels).toContain("vbaProjectSignature.bin");
    const reopened = await importDocxInWorker(output);
    expect(getDocumentParagraphs(reopened).map(getParagraphText)[0]).toBe(
      "Edited macro document",
    );
    expect(reopened.sourcePackage?.macroInspection?.vbaSignaturePaths).toEqual([
      "word/vbaProjectSignature.bin",
    ]);
  });
});
