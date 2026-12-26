import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import { layoutNativeSmartArt } from "@/ooxml/word/nativeSmartArtLayout.js";
import {
  DIAGRAM_NS,
  DRAWING_NS,
  DIAGRAM_DRAWING_NS,
  DIAGRAM_DRAWING_REL,
  DIAGRAM_DRAWING_CONTENT,
} from "@/ooxml/word/smartArtDiagramData.js";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { insertNativeSmartArtAtSelection } from "@/core/commands/nativeSmartArt.js";
import {
  editHeaderFooter,
  exitHeaderFooter,
} from "@/core/commands/headerFooter.js";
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
    const dataXml = await zip.file("word/diagrams/data1.xml")!.async("string");
    const model = parseSmartArtData(dataXml);
    const drawing = await zip
      .file("word/diagrams/drawing1.xml")!
      .async("string");
    expect(document).not.toContain("r:drawing=");
    expect(relationships).toContain(
      `Type="${DIAGRAM_DRAWING_REL}" Target="diagrams/drawing1.xml"`,
    );
    expect(types).toContain(
      `PartName="/word/diagrams/drawing1.xml" ContentType="${DIAGRAM_DRAWING_CONTENT}"`,
    );
    const parser = new DOMParser();
    const graph = parser.parseFromString(dataXml, "application/xml");
    const cache = parser.parseFromString(drawing, "application/xml");
    const points = Array.from(graph.getElementsByTagNameNS(DIAGRAM_NS, "pt"));
    const edges = Array.from(graph.getElementsByTagNameNS(DIAGRAM_NS, "cxn"));
    const allIds = [...points, ...edges].map((e) => e.getAttribute("modelId"));
    expect(new Set(allIds).size).toBe(allIds.length);
    const pointById = new Map(
      points.map((e) => [e.getAttribute("modelId"), e]),
    );
    for (const edge of edges) {
      expect(pointById.has(edge.getAttribute("srcId"))).toBe(true);
      expect(pointById.has(edge.getAttribute("destId"))).toBe(true);
      if (edge.getAttribute("type") === "parOf") {
        for (const [attribute, type] of [
          ["parTransId", "parTrans"],
          ["sibTransId", "sibTrans"],
        ]) {
          const point = pointById.get(edge.getAttribute(attribute!));
          expect(point?.getAttribute("type")).toBe(type);
          expect(point?.getAttribute("cxnId")).toBe(
            edge.getAttribute("modelId"),
          );
        }
      }
    }
    const scene = layoutNativeSmartArt(model!, 480, 288);
    const shapes = Array.from(
      cache.getElementsByTagNameNS(DIAGRAM_DRAWING_NS, "sp"),
    );
    expect(shapes).toHaveLength(scene.nodes.length + scene.connectors.length);
    expect(
      graph
        .getElementsByTagNameNS(DIAGRAM_DRAWING_NS, "dataModelExt")[0]
        ?.getAttribute("relId"),
    ).toBe("rIdOasisDiagram1drawing");
    expect(
      shapes
        .map((s) => s.getAttribute("modelId"))
        .every((id) => pointById.get(id)?.getAttribute("type") === "pres"),
    ).toBe(true);
    for (const [i, shape] of shapes.slice(scene.connectors.length).entries()) {
      const expected = scene.nodes[i]!;
      const pres = pointById.get(shape.getAttribute("modelId"))!;
      expect(
        pres
          .getElementsByTagNameNS(DIAGRAM_NS, "prSet")[0]
          ?.getAttribute("presAssocID"),
      ).toBe(expected.id);
      const off = shape.getElementsByTagNameNS(DRAWING_NS, "off")[0]!;
      const path = shape.getElementsByTagNameNS(DRAWING_NS, "path")[0]!;
      expect(Number(off.getAttribute("x"))).toBe(
        Math.round(expected.box.x * 9525),
      );
      expect(Number(off.getAttribute("y"))).toBe(
        Math.round(expected.box.y * 9525),
      );
      expect(Number(path.getAttribute("w"))).toBe(
        Math.round((expected.box.x + expected.box.width) * 9525) -
          Number(off.getAttribute("x")),
      );
      expect(path.getElementsByTagNameNS(DRAWING_NS, "pt")).toHaveLength(
        expected.polygon.length,
      );
      expect(
        shape.getElementsByTagNameNS(DRAWING_NS, "t")[0]?.textContent,
      ).toBe(model!.nodes.get(expected.id)?.text ?? "");
    }
    const source = await captureDocxSourcePackage(buffer);
    expect(source.opaqueObjects?.[0]?.issues).toEqual([]);
    expect(source.opaqueObjects?.[0]?.partPaths).toHaveLength(5);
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

  it("keeps the persisted extension on the main story, not on a header", async () => {
    let state = editHeaderFooter(
      createEditorStateFromDocument(
        createEditorDocument([
          createEditorParagraphFromRuns([{ text: "Body" }]),
        ]),
      ),
      "header",
    );
    state = insertNativeSmartArtAtSelection(state, { layout: "cycle" });
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(exitHeaderFooter(state).document),
    );
    expect(await zip.file("word/header1.xml")?.async("string")).toContain(
      "dgm:relIds",
    );
    expect(zip.file("word/diagrams/drawing1.xml")).toBeNull();
    expect(
      await zip.file("word/_rels/header1.xml.rels")?.async("string"),
    ).not.toContain(DIAGRAM_DRAWING_REL);
    expect(
      await zip.file("word/diagrams/data1.xml")?.async("string"),
    ).not.toContain("dataModelExt");
  });

  it("audits an authored cache inserted into a previously plain source document", async () => {
    const original = await exportEditorDocumentToDocx(
      createEditorDocument([
        createEditorParagraphFromRuns([{ text: "Original" }]),
      ]),
    );
    const sourcePackage = await captureDocxSourcePackage(original);
    expect(sourcePackage.opaqueObjects ?? []).toHaveLength(0);
    const imported = await importDocxToEditorDocument(original);
    const edited = insertNativeSmartArtAtSelection(
      createEditorStateFromDocument({ ...imported, sourcePackage }),
      { layout: "pyramid" },
    );
    const output = await exportEditorDocumentToDocxPreservingSource(
      edited.document,
    );
    const result = await captureDocxSourcePackage(output);
    expect(result.opaqueObjects?.[0]?.partPaths).toHaveLength(5);
    expect(result.opaqueObjects?.[0]?.issues).toEqual([]);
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
    for (const name of ["data", "layout", "style", "colors", "drawing"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await zip.file(path)?.async("string")).toBe(
        await original.file(path)?.async("string"),
      );
      expect(zip.file(`word/diagrams/${name}2.xml`)).toBeTruthy();
    }
  });

  it("reimports as a source-backed opaque diagram and preserves all five parts exactly", async () => {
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
    for (const name of ["data", "layout", "style", "colors", "drawing"]) {
      const path = `word/diagrams/${name}1.xml`;
      expect(await rebuilt.file(path)?.async("string")).toBe(
        await original.file(path)?.async("string"),
      );
    }
  });
});
