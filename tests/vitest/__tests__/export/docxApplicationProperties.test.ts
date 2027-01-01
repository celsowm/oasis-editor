import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
} from "@/core/editorState.js";
import { getDocumentSections } from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import {
  parseOpcContentTypes,
  parseOpcRelationships,
  serializeOpcContentTypes,
  serializeOpcRelationships,
} from "@/ooxml/opc/packageXml.js";

const appPath = "docProps/app.xml";
const type =
  "application/vnd.openxmlformats-officedocument.extended-properties+xml";
const relationship =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties";

describe("DOCX application properties", () => {
  it("registers a single extended properties part on a new document", async () => {
    const document = createEditorDocument([createEditorParagraph("Olá mundo")]);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(document),
    );
    const rels = parseOpcRelationships(
      await zip.file("_rels/.rels")!.async("string"),
    );
    expect(rels.filter((r) => r.type === relationship)).toEqual([
      expect.objectContaining({ target: appPath }),
    ]);
    const types = parseOpcContentTypes(
      await zip.file("[Content_Types].xml")!.async("string"),
    );
    expect(types.overrides[appPath]).toBe(type);
    const xml = await zip.file(appPath)!.async("string");
    expect(xml).toContain("<Application>Oasis Editor</Application>");
    expect(xml).toContain("<Words>2</Words>");
    expect(xml).toContain("<Paragraphs>1</Paragraphs>");
  });

  it("refreshes a relocated part after editing and respects personal information removal", async () => {
    const original = createEditorDocument([createEditorParagraph("Um")]);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(original),
    );
    const path = "meta/extended.xml";
    const rels = parseOpcRelationships(
      await zip.file("_rels/.rels")!.async("string"),
    );
    rels.find((r) => r.type === relationship)!.target = path;
    zip.file("_rels/.rels", serializeOpcRelationships(rels));
    const types = parseOpcContentTypes(
      await zip.file("[Content_Types].xml")!.async("string"),
    );
    delete types.overrides[appPath];
    types.overrides[path] = type;
    zip.file("[Content_Types].xml", serializeOpcContentTypes(types));
    zip.remove(appPath);
    zip.file(
      path,
      `<ep:Properties xmlns:ep="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:ext="urn:example"><ep:Application>Word</ep:Application><ep:Words>100</ep:Words><ep:Pages>10</ep:Pages><ep:Company>ACME</ep:Company><ep:Manager>Maria</ep:Manager><ep:Template>Normal.dotm</ep:Template><ext:Words>Keep</ext:Words></ep:Properties>`,
    );
    const document = await importDocxInWorker(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
    getDocumentSections(document)[0]!.blocks.push(
      createEditorParagraph("Dois três"),
    );
    const saved = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    expect(saved.file(appPath)).toBeNull();
    const xml = await saved.file(path)!.async("string");
    expect(xml).toContain("<ep:Application>Oasis Editor</ep:Application>");
    expect(xml).toContain("<ep:Words>3</ep:Words>");
    expect(xml).toContain("<ep:Paragraphs>2</ep:Paragraphs>");
    expect(xml).toContain("<ep:Company>ACME</ep:Company>");
    expect(xml).toContain("<ext:Words>Keep</ext:Words>");
    expect(xml).not.toContain("ep:Pages");
    document.settings = {
      ...document.settings,
      removePersonalInformation: true,
    };
    const redacted = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(document),
    );
    const privateXml = await redacted.file(path)!.async("string");
    expect(privateXml).not.toContain("ACME");
    expect(privateXml).not.toContain("Maria");
    expect(privateXml).toContain("<ep:Template>Normal.dotm</ep:Template>");
  });
});
