import { describe, expect, it } from "vitest";
import type { EditorDocxSourcePackage, EditorOpaqueRunData } from "@/core/model.js";
import { inspectDocxOpaqueObjects } from "@/ooxml/word/opaqueObjects.js";
import { planNativeChartResize } from "@/ooxml/word/nativeChartResize.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

function fixture(lock = "") {
  const main = "word/document.xml";
  const chart = "word/charts/chart1.xml";
  const workbook = "word/embeddings/data.xlsx";
  const xml = `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:c="${C}" xmlns:r="${R}"><w:body><w:p><w:r><w:drawing><wp:inline><wp:extent cx="3810000" cy="2857500"/><wp:docPr id="1" name="Chart"/><wp:cNvGraphicFramePr><a:graphicFrameLocks ${lock}/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="${C}"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>`;
  const source: EditorDocxSourcePackage = {
    format: "docx", mainDocumentPart: main,
    contentTypes: { defaults: {}, overrides: {} }, rootRelationships: [],
    parts: {
      [main]: { path: main, kind: "xml", encoding: "utf8", data: xml, originalHash: "main", relationships: [{ id: "rId1", type: R + "/chart", target: "charts/chart1.xml", resolvedTarget: chart }] },
      [chart]: { path: chart, kind: "xml", encoding: "utf8", data: `<c:chartSpace xmlns:c="${C}" xmlns:r="${R}"><c:chart><c:plotArea><c:barChart><c:ser><c:idx val="0"/><c:order val="0"/><c:val><c:numLit><c:pt idx="0"><c:v>10</c:v></c:pt></c:numLit></c:val></c:ser></c:barChart></c:plotArea></c:chart><c:externalData r:id="rId2"/></c:chartSpace>`, originalHash: "chart", contentType: "application/vnd.openxmlformats-officedocument.drawingml.chart+xml", relationships: [{ id: "rId2", type: R + "/package", target: "../embeddings/data.xlsx", resolvedTarget: workbook }] },
      [workbook]: { path: workbook, kind: "binary", encoding: "base64", data: "AA==", originalHash: "workbook", contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    },
  };
  source.opaqueObjects = inspectDocxOpaqueObjects(source).objects;
  const original = source.opaqueObjects[0]!;
  const run: EditorOpaqueRunData = {
    objectKind: original.kind, signature: original.signature, fragmentXml: original.fragmentXml, relationshipIds: original.relationshipIds,
    placement: "inline", width: 400, height: 300,
  };
  return { source, run };
}

const frame = { center: { x: 250, y: 150 }, width: 500, height: 375, rotationDeg: 0 };

describe("native chart resize plan (OX-021 E1)", () => {
  it("plans only an extent change and retains the source/workbook identity", () => {
    const { source, run } = fixture();
    const before = JSON.stringify({ source, run });
    const result = planNativeChartResize(source, run, frame);
    expect(result.kind).toBe("planned");
    if (result.kind !== "planned") throw Error(result.reason);
    expect(result.plan.extentEmu).toEqual({ cx: 4762500, cy: 3571875 });
    expect(result.plan.resizedRun).toMatchObject({ width: 500, height: 375, relationshipIds: ["rId1"] });
    expect(result.plan.resizedRun.fragmentXml).toContain('cx="4762500"');
    expect(result.plan.resizedRun.signature).not.toBe(run.signature);
    expect(result.plan.chartPath).toBe("word/charts/chart1.xml");
    expect(result.plan.workbookPath).toBe("word/embeddings/data.xlsx");
    expect(JSON.stringify({ source, run })).toBe(before);
  });

  it("refuses rotations, flips, invalid sizes and non-finite centers", () => {
    const { source, run } = fixture();
    for (const change of [{ rotationDeg: 90 }, { flipX: true }, { width: 0 }, { height: Infinity }, { center: { x: NaN, y: 0 } }]) {
      expect(planNativeChartResize(source, run, { ...frame, ...change }).kind).toBe("unsupported");
    }
  });

  it("honors noResize and noChangeAspect", () => {
    const locked = fixture('noResize="1"');
    expect(planNativeChartResize(locked.source, locked.run, frame)).toEqual({ kind: "unsupported", reason: "chart-resize-locked" });
    const aspect = fixture('noChangeAspect="1"');
    expect(planNativeChartResize(aspect.source, aspect.run, frame).kind).toBe("planned");
    expect(planNativeChartResize(aspect.source, aspect.run, { ...frame, height: 300 })).toEqual({ kind: "unsupported", reason: "chart-aspect-locked" });
  });

  it("fails closed on ambiguous provenance and anchored runs", () => {
    const { source, run } = fixture();
    expect(planNativeChartResize(source, { ...run, placement: "anchor" }, frame).kind).toBe("unsupported");
    source.opaqueObjects!.push({ ...source.opaqueObjects![0]!, ordinal: 1 });
    expect(planNativeChartResize(source, run, frame).kind).toBe("unsupported");
  });
});
