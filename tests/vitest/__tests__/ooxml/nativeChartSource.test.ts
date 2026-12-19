import { describe, expect, it } from "vitest";
import type {
  EditorDocxSourcePackage,
  EditorOpcPart,
} from "@/core/model/types/docxSourcePackage.js";
import { inspectDocxOpaqueObjects } from "@/ooxml/word/opaqueObjects.js";
import { resolveNativeChartRun, resolveNativeCharts } from "@/ooxml/word/nativeChartSource.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CT = "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const HEADER = "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml";

function story(root: string, ids: string[]): string {
  return `<w:${root} xmlns:w="${W}" xmlns:a="${A}" xmlns:c="${C}" xmlns:r="${R}">${ids.map(id => `<w:p><w:r><w:drawing><a:graphic><a:graphicData uri="${C}"><c:chart r:id="${id}"/></a:graphicData></a:graphic></w:drawing></w:r></w:p>`).join("")}</w:${root}>`;
}

function chart(value: number, workbook: boolean): string {
  return `<c:chartSpace xmlns:c="${C}" xmlns:r="${R}"><c:chart><c:plotArea><c:barChart><c:ser><c:idx val="0"/><c:order val="0"/><c:val><c:numLit><c:ptCount val="1"/><c:pt idx="0"><c:v>${value}</c:v></c:pt></c:numLit></c:val></c:ser></c:barChart></c:plotArea></c:chart>${workbook ? '<c:externalData r:id="rId1"/>' : ""}</c:chartSpace>`;
}

function part(path: string, data: string, contentType?: string): EditorOpcPart {
  return { path, data, contentType, kind: "xml", encoding: "utf8", originalHash: "fixture" };
}

function rel(id: string, type: string, target: string) {
  return { id, type: R + "/" + type, target, resolvedTarget: target };
}

function fixture(): EditorDocxSourcePackage {
  const main = part("stories/body.xml", story("document", ["rId1", "rId2"]));
  main.relationships = [rel("rId1", "chart", "graphs/a.xml"), rel("rId2", "chart", "graphs/b.xml")];
  const header = part("stories/header.xml", story("hdr", ["rId1"]), HEADER);
  header.relationships = [rel("rId1", "chart", "graphs/b.xml")];
  const a = part("graphs/a.xml", chart(11, true), CT);
  const b = part("graphs/b.xml", chart(22, true), CT);
  a.relationships = [rel("rId1", "package", "payloads/shared.xlsx")];
  b.relationships = [rel("rId1", "package", "payloads/shared.xlsx")];
  const workbook: EditorOpcPart = { path: "payloads/shared.xlsx", kind: "binary", encoding: "base64", data: "AA==", originalHash: "fixture", contentType: XLSX };
  const source: EditorDocxSourcePackage = {
    format: "docx",
    mainDocumentPart: main.path,
    contentTypes: { defaults: {}, overrides: {} },
    rootRelationships: [],
    parts: Object.fromEntries([main, header, a, b, workbook].map(p => [p.path, p])),
  };
  source.opaqueObjects = inspectDocxOpaqueObjects(source).objects;
  return source;
}

describe("native chart source graph (OX-021 B2)", () => {
  it("resolves multiple charts and owner-local IDs across stories", () => {
    const source = fixture();
    const before = JSON.stringify(source);
    const results = resolveNativeCharts(source);
    expect(results).toMatchObject([
      { kind: "projected", object: { ownerPath: "stories/body.xml", ordinal: 0, chartPath: "graphs/a.xml", chart: { series: [{ values: { points: [{ value: 11 }] } }] }, workbookPath: "payloads/shared.xlsx" } },
      { kind: "projected", object: { ownerPath: "stories/body.xml", ordinal: 1, chartPath: "graphs/b.xml", chart: { series: [{ values: { points: [{ value: 22 }] } }] }, workbookPath: "payloads/shared.xlsx" } },
      { kind: "projected", object: { ownerPath: "stories/header.xml", ordinal: 0, chartPath: "graphs/b.xml", workbookPath: "payloads/shared.xlsx" } },
    ]);
    expect(JSON.stringify(source)).toBe(before);
  });

  it("rejects external workbooks even when a cached target exists", () => {
    const source = fixture();
    source.parts["graphs/a.xml"]!.relationships![0]!.targetMode = "External";
    expect(resolveNativeCharts(source)[0]).toEqual({ kind: "opaque", reason: "external-relationship" });
  });

  it("rejects missing targets, duplicate IDs and incorrect relationship types", () => {
    const source = fixture();
    const a = source.parts["graphs/a.xml"]!;
    const original = a.relationships![0]!;
    a.relationships = [original, original];
    expect(resolveNativeCharts(source)[0]).toMatchObject({ kind: "opaque" });
    a.relationships = [{ ...original, type: R + "/image" }];
    expect(resolveNativeCharts(source)[0]).toMatchObject({ kind: "opaque" });
    a.relationships = [{ ...original, resolvedTarget: "missing.xlsx" }];
    expect(resolveNativeCharts(source)[0]).toMatchObject({ kind: "opaque" });
  });

  it("refuses unsupported workbook content types", () => {
    const source = fixture();
    source.parts["payloads/shared.xlsx"]!.contentType = "application/octet-stream";
    expect(resolveNativeCharts(source).every(result => result.kind === "opaque")).toBe(true);
  });
});

describe("native chart render identity", () => {
  it("refuses ambiguous story-local relationships rather than showing the wrong chart", () => {
    const source = fixture();
    const object = source.opaqueObjects![0]!;
    const run = {
      objectKind: object.kind,
      fragmentXml: object.fragmentXml,
      signature: object.signature,
      relationshipIds: object.relationshipIds,
      width: 400, height: 300, placement: "inline" as const,
    };
    expect(resolveNativeChartRun(source, run).kind).toBe("opaque");
    source.opaqueObjects = [object];
    expect(resolveNativeChartRun(source, run)).toMatchObject({
      kind: "projected",
      object: { chartPath: "graphs/a.xml" },
    });
    expect(resolveNativeChartRun(source, { ...run, placement: "anchor" }).kind).toBe("opaque");
  });
});
