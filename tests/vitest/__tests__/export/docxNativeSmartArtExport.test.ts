import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertNativeSmartArtAtSelection } from "@/core/commands/nativeSmartArt.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { parseSmartArtData } from "@/ooxml/word/smartArtModel.js";
import { captureDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";

function authored(layout: string = "orgChart") {
  const paragraph = createEditorParagraphFromRuns([{ text: "Before" }]);
  return insertNativeSmartArtAtSelection(
    createEditorStateFromDocument(createEditorDocument([paragraph])),
    { layout, width: 480, height: 288 },
  ).document;
}

describe("authored SmartArt DiagramML export", () => {
  it.each([
    "orgChart",
    "process",
    "cycle",
    "pyramid",
    "list",
    "matrix",
    "hierarchy",
    "relationship",
  ])("exports a complete native diagram package for %s", async (layout) => {
    const buffer = await exportEditorDocumentToDocx(authored(layout));
    const zip = await JSZip.loadAsync(buffer);
    const document = await zip.file("word/document.xml")!.async("string");
    const relationships = await zip
      .file("word/_rels/document.xml.rels")!
      .async("string");
    const types = await zip.file("[Content_Types].xml")!.async("string");
    expect(document).toContain("<dgm:relIds");
    expect(document).toContain('cx="4572000" cy="2743200"');
    expect(document).not.toContain("\uFFFC");
    for (const [name, attribute, rel, mime] of [
      ["data", "dm", "diagramData", "diagramData"],
      ["layout", "lo", "diagramLayout", "diagramLayout"],
      ["style", "qs", "diagramQuickStyle", "diagramStyle"],
      ["colors", "cs", "diagramColors", "diagramColors"],
    ]) {
      expect(document).toContain(
        `r:${attribute}="rIdOasisDiagram1${attribute}"`,
      );
      expect(relationships).toContain(
        `Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${rel}" Target="diagrams/${name}1.xml"`,
      );
      expect(types).toContain(
        `PartName="/word/diagrams/${name}1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.${mime}+xml"`,
      );
      expect(zip.file(`word/diagrams/${name}1.xml`)).toBeTruthy();
    }
    const model = parseSmartArtData(
      await zip.file("word/diagrams/data1.xml")!.async("string"),
    );
    expect(model?.layout).toBe(layout);
    expect(model?.roots).toEqual(["1"]);
    expect(model?.nodes.get("1")?.children).toEqual(["2", "3", "4"]);
    expect(model?.nodes.get("3")?.text).toBe("Second");
  });

  it("allocates distinct packages for two diagrams", async () => {
    const first = createEditorStateFromDocument(authored("process"));
    const doc = insertNativeSmartArtAtSelection(first, {
      layout: "cycle",
    }).document;
    const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(doc));
    expect(zip.file("word/diagrams/data1.xml")).toBeTruthy();
    expect(zip.file("word/diagrams/data2.xml")).toBeTruthy();
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).toContain('r:dm="rIdOasisDiagram1dm"');
    expect(xml).toContain('r:dm="rIdOasisDiagram2dm"');
  });

  it("adds a diagram to an existing source without overwriting its parts", async () => {
    const buffer = await exportEditorDocumentToDocx(authored());
    const original = await JSZip.loadAsync(buffer);
    const sourcePackage = await captureDocxSourcePackage(buffer);
    const imported = await importDocxToEditorDocument(buffer);
    const state = createEditorStateFromDocument({ ...imported, sourcePackage });
    const edited = insertNativeSmartArtAtSelection(state, { layout: "cycle" });
    const output = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const zip = await JSZip.loadAsync(output);
    for (const name of ["data", "layout", "style", "colors"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await zip.file(path)?.async("string")).toBe(
        await original.file(path)?.async("string"),
      );
      expect(zip.file(`word/diagrams/${name}2.xml`)).toBeTruthy();
    }
  });

  it("reimports as a source-backed opaque diagram and preserves all four parts exactly", async () => {
    const buffer = await exportEditorDocumentToDocx(authored());
    const original = await JSZip.loadAsync(buffer);
    const imported = await importDocxToEditorDocument(buffer);
    const source = await captureDocxSourcePackage(buffer);
    expect(
      source.opaqueObjects?.some((object) => object.kind === "diagram"),
    ).toBe(true);
    const output = await exportEditorDocumentToDocxPreservingSource({
      ...imported,
      sourcePackage: source,
    });
    const rebuilt = await JSZip.loadAsync(output);
    for (const name of ["data", "layout", "style", "colors"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await rebuilt.file(path)?.async("string")).toBe(
        await original.file(path)?.async("string"),
      );
    }
  });
});
