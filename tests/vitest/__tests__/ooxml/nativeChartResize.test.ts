import { describe, expect, it } from "vitest";
import type { EditorDocxSourcePackage, EditorOpaqueRunData } from "@/core/model.js";
import { inspectDocxOpaqueObjects } from "@/ooxml/word/opaqueObjects.js";
import { planNativeChartResize } from "@/ooxml/word/nativeChartResize.js";
import {
  projectFloatingNativeChart,
  placeFloatingNativeChart,
  orderFloatingChartLayer,
  floatingChartExclusions,
  collectParagraphChartPaint,
  collectBlockListChartPaint,
  collectPageChartPaint,
  buildCrossColumnChartSeeds,
  collectBodyFloatingCharts,
  applyChartPaintPreview,
  offsetPlacedChartPaint,
} from "@/layoutProjection/floatingNativeCharts.js";
import { projectBlocksLayout } from "@/layoutProjection/blocksPagination.js";
import { tracksClearChartExclusions } from "@/layoutProjection/columnFlow.js";
import { createEditorParagraphFromRuns } from "@/core/editorState.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { resolveLineFlowBox } from "@/core/geometry/lineFlow.js";
import { collectFloatingChartPlacements } from "@/ui/canvas/canvasChartPlacements.js";
import { buildObjectScene } from "@/layoutProjection/objectScene.js";
import { computeCanvasSelectionGeometry } from "@/ui/canvas/CanvasSelectionGeometry.js";
import { resolveCanvasSurfaceHitAtPoint } from "@/ui/canvas/CanvasHitTestService.js";
import type { CanvasLayoutSnapshot, CanvasSnapshotParagraph } from "@/ui/canvas/canvasSnapshotTypes.js";
import { getPageColumnRects } from "@/core/model.js";
import { planNativeChartAnchor, planNativeChartMove, planNativeChartAnchorEdit, readNativeChartAnchor, type NativeChartAnchorPlacement } from "@/ooxml/word/nativeChartAnchor.js";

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

import JSZip from "jszip";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { captureDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import { getParagraphs, paragraphOffsetToPosition } from "@/core/model.js";
import { resizeSelectedNativeChart } from "@/core/commands/nativeChartResize.js";
import { createNativeChartResizeAdapter } from "@/app/controllers/nativeChartResizeAdapter.js";
import { cloneEditorState } from "@/core/cloneState.js";
import { anchorSelectedNativeChart, moveSelectedNativeChart } from "@/core/commands/nativeChartAnchor.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";

async function docxFixture(): Promise<ArrayBuffer> {
  const { source } = fixture();
  const zip = new JSZip();
  const P = "http://schemas.openxmlformats.org/package/2006/relationships";
  const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
  const rel = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`;
  const rels = (body: string) => `<Relationships xmlns="${P}">${body}</Relationships>`;
  zip.file("[Content_Types].xml", `<Types xmlns="${CT}"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/><Override PartName="/word/embeddings/data.xlsx" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"/></Types>`);
  zip.file("_rels/.rels", rels(rel("rIdOffice", "officeDocument", "word/document.xml")));
  for (const part of Object.values(source.parts)) {
    zip.file(part.path, part.data, { base64: part.encoding === "base64" });
  }
  zip.file("word/_rels/document.xml.rels", rels(rel("rId1", "chart", "charts/chart1.xml")));
  zip.file("word/charts/_rels/chart1.xml.rels", rels(rel("rId2", "package", "../embeddings/data.xlsx")));
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("native chart transactional resize (OX-021 E2)", () => {
  it("preserves original source and persists dimensions through DOCX export/reimport", async () => {
    const doc = await importDocxInWorker(await docxFixture());
    const initial = createEditorStateFromDocument(doc);
    const p = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = p.runs.findIndex(r => r.kind === "opaque");
    const offset = p.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(p, offset), focus: paragraphOffsetToPosition(p, offset + 1) } };
    const before = JSON.stringify(state.document.sourcePackage);
    const next = resizeSelectedNativeChart(state, frame);
    expect(next).not.toBe(state);
    expect(next.document.nativeChartResizeIntent).toMatchObject({ cx: 4762500, cy: 3571875 });
    expect(JSON.stringify(next.document.sourcePackage)).toBe(before);
    const second = resizeSelectedNativeChart(next, { ...frame, width: 600, height: 450 });
    expect(second.document.nativeChartResizeIntent?.cx).toBe(5715000);
    const out = await exportEditorDocumentToDocxPreservingSource(second.document);
    const captured = await captureDocxSourcePackage(out);
    expect(captured.opaqueObjects![0]!.geometry).toMatchObject({ widthEmu: 5715000, heightEmu: 4286250 });
    for (const path of ["word/charts/chart1.xml", "word/embeddings/data.xlsx"]) {
      expect(captured.parts[path]!.data).toBe(doc.sourcePackage!.parts[path]!.data);
    }
    const reopened = createEditorStateFromDocument(await importDocxInWorker(out));
    const run = getParagraphs(reopened).flatMap(p => p.runs).find(r => r.kind === "opaque");
    expect(run?.kind === "opaque" && run.opaque.width).toBe(600);
    expect(reopened.document.nativeChartResizeIntent).toBeUndefined();
    expect(state.document.nativeChartResizeIntent).toBeUndefined();
    await expect(exportEditorDocumentToDocxPreservingSource({
      ...second.document,
      nativeChartResizeIntent: { ...second.document.nativeChartResizeIntent!, cx: 952500 },
    })).rejects.toThrow();
  });
});

describe("native chart resize gesture adapter (OX-021 E3b)", () => {
  it("qualifies the selected chart, rejects invalid candidates and keeps the history snapshot immutable", async () => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const paragraph = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = paragraph.runs.findIndex(r => r.kind === "opaque");
    const offset = paragraph.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = {
      ...initial,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, offset),
        focus: paragraphOffsetToPosition(paragraph, offset + 1),
      },
    };
    const adapter = createNativeChartResizeAdapter(() => 700);
    const history = cloneEditorState(state);
    expect(adapter.getSelected(state)).toEqual({ width: 400, height: 300 });
    expect(adapter.canPreviewResize?.(state, 500, 375)).toBe(true);
    expect(adapter.canPreviewResize?.(state, 0, 375)).toBe(false);
    expect(adapter.canPreviewResize?.(state, 500, Infinity)).toBe(false);
    expect(adapter.applyResize(state, 400, 300, "se", undefined, { width: 0, height: 0 })).toBe(state);
    const next = adapter.applyResize(state, 500, 375, "se", undefined, { width: 100, height: 75 });
    expect(adapter.getSelected(next)).toEqual({ width: 500, height: 375 });
    expect(next.document.nativeChartResizeIntent?.cx).toBe(4762500);
    expect(adapter.getSelected(history)).toEqual({ width: 400, height: 300 });
    expect(history.document.nativeChartResizeIntent).toBeUndefined();
    const collapsed = { ...state, selection: { anchor: state.selection.anchor, focus: state.selection.anchor } };
    expect(adapter.getSelected(collapsed)).toBeNull();
    expect(adapter.canPreviewResize?.(collapsed, 500, 375)).toBe(false);
    expect(adapter.applyResize(collapsed, 500, 375, "se", undefined, { width: 100, height: 75 })).toBe(collapsed);
  });
});

describe("native chart anchor planning (OX-021 E4a)", () => {
  const placement: NativeChartAnchorPlacement = {
    horizontal: "column", vertical: "paragraph", x: 12, y: -8,
    wrap: "square", relativeHeight: 4,
    distances: { top: 2, right: 4, bottom: 2, left: 4 },
    locked: false, allowOverlap: true,
  };

  it("converts an inline container without changing the chart or workbook", () => {
    const { source, run } = fixture();
    const before = JSON.stringify({ source, run });
    const result = planNativeChartAnchor(source, run, placement);
    if (result.kind !== "planned") throw Error(result.reason);
    expect(result.plan.anchoredRun).toMatchObject({
      placement: "anchor", width: 400, height: 300, relationshipIds: ["rId1"],
    });
    expect(result.plan.placement).toEqual(placement);
    expect(readNativeChartAnchor(result.plan.anchoredRun)).toEqual(placement);
    expect(result.plan.anchoredRun.fragmentXml).toContain('r:id="rId1"');
    expect(result.plan.chartPath).toBe("word/charts/chart1.xml");
    expect(result.plan.workbookPath).toBe("word/embeddings/data.xlsx");
    expect(JSON.stringify({ source, run })).toBe(before);
  });

  it("round trips the four rectangular wrap modes", () => {
    const { source, run } = fixture();
    for (const wrap of ["square", "topAndBottom", "front", "behind"] as const) {
      const result = planNativeChartAnchor(source, run, { ...placement, wrap });
      expect(result.kind).toBe("planned");
      if (result.kind === "planned") {
        expect(readNativeChartAnchor(result.plan.anchoredRun)?.wrap).toBe(wrap);
      }
    }
  });

  it("rejects invalid offsets and movement-locked or ambiguous source objects", () => {
    const { source, run } = fixture();
    expect(planNativeChartAnchor(source, run, { ...placement, x: Infinity }).kind).toBe("unsupported");
    expect(planNativeChartAnchor(source, run, { ...placement, distances: { ...placement.distances, left: -1 } }).kind).toBe("unsupported");
    const locked = fixture('noMove="1"');
    expect(planNativeChartAnchor(locked.source, locked.run, placement)).toEqual({ kind: "unsupported", reason: "chart-move-locked" });
    source.opaqueObjects!.push({ ...source.opaqueObjects![0]!, ordinal: 1 });
    expect(planNativeChartAnchor(source, run, placement).kind).toBe("unsupported");
  });

  it("does not infer an anchor for an inline or stale fragment", () => {
    const { run } = fixture();
    expect(readNativeChartAnchor(run)).toBeUndefined();
    expect(readNativeChartAnchor({ ...run, signature: "stale" })).toBeUndefined();
  });
});

describe("native chart anchor export transaction (OX-021 E4b1)", () => {
  it("persists an authorized anchor and preserves chart dependencies", async () => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const paragraph = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = paragraph.runs.findIndex(r => r.kind === "opaque");
    const offset = paragraph.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(paragraph, offset), focus: paragraphOffsetToPosition(paragraph, offset + 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "column", vertical: "paragraph", x: 12, y: 8,
      wrap: "square", relativeHeight: 4,
      distances: { top: 2, right: 4, bottom: 2, left: 4 },
      locked: false, allowOverlap: true,
    };
    const before = JSON.stringify(state.document.sourcePackage);
    const next = anchorSelectedNativeChart(state, placement);
    expect(next.document.nativeChartAnchorIntent?.placement).toEqual(placement);
    expect(JSON.stringify(next.document.sourcePackage)).toBe(before);
    expect(resizeSelectedNativeChart(next, frame)).toBe(next);
    const output = await exportEditorDocumentToDocxPreservingSource(next.document);
    const captured = await captureDocxSourcePackage(output);
    expect(captured.opaqueObjects![0]!.geometry).toMatchObject({
      placement: "anchor", wrap: "wrapSquare", widthEmu: 3810000, heightEmu: 2857500,
    });
    for (const path of ["word/charts/chart1.xml", "word/embeddings/data.xlsx"]) {
      expect(captured.parts[path]!.data).toBe(state.document.sourcePackage!.parts[path]!.data);
      expect(captured.parts[path]!.relationships).toEqual(state.document.sourcePackage!.parts[path]!.relationships);
    }
    const reopened = createEditorStateFromDocument(await importDocxInWorker(output));
    const run = getParagraphs(reopened).flatMap(p => p.runs).find(r => r.kind === "opaque");
    expect(run?.kind === "opaque" && readNativeChartAnchor(run.opaque)).toEqual(placement);
    expect(reopened.document.nativeChartAnchorIntent).toBeUndefined();
    expect(state.document.nativeChartAnchorIntent).toBeUndefined();
    await expect(exportEditorDocumentToDocxPreservingSource({
      ...next.document,
      nativeChartAnchorIntent: { ...next.document.nativeChartAnchorIntent!, runId: "stale" },
    })).rejects.toThrow();
    await expect(exportEditorDocumentToDocxPreservingSource({
      ...next.document,
      nativeChartAnchorIntent: { ...next.document.nativeChartAnchorIntent!, placement: { ...placement, x: Infinity } },
    })).rejects.toThrow();
  });
});

describe("floating chart layout projection (OX-021 E4b2a)", () => {
  const origins = {
    pageLeft: 100, pageTop: 200, marginLeft: 150, marginTop: 250,
    columnLeft: 450, paragraphTop: 350,
  };
  const occurrence = {
    paragraphId: "p", sourceRunId: "r", startOffset: 4,
    pageIndex: 1, columnIndex: 1,
  };
  const placement: NativeChartAnchorPlacement = {
    horizontal: "column", vertical: "paragraph", x: 10, y: 20,
    wrap: "square", relativeHeight: 4,
    distances: { top: 2, right: 4, bottom: 6, left: 8 },
    locked: false, allowOverlap: true,
  };

  function projected() {
    const { source, run } = fixture();
    const plan = planNativeChartAnchor(source, run, placement);
    if (plan.kind !== "planned") throw Error(plan.reason);
    const original = source.opaqueObjects![0]!;
    const anchored = plan.plan.anchoredRun;
    source.opaqueObjects = [{
      ...original, signature: anchored.signature, fragmentXml: anchored.fragmentXml,
      geometry: { ...original.geometry!, placement: "anchor", wrap: "wrapSquare" },
    }];
    const chart = projectFloatingNativeChart(source, anchored);
    if (!chart) throw Error("Unresolved chart anchor");
    return { chart, source, run: anchored };
  }

  it("resolves chart provenance and distinguishes column, margin and page", () => {
    const { chart } = projected();
    const column = placeFloatingNativeChart(chart, origins, occurrence)!;
    expect(column.object.bounds).toEqual({ left: 460, top: 370, width: 400, height: 300 });
    const margin = placeFloatingNativeChart({
      ...chart, placement: { ...placement, horizontal: "margin", vertical: "margin" },
    }, origins, occurrence)!;
    expect(margin.object.bounds).toMatchObject({ left: 160, top: 270 });
    const page = placeFloatingNativeChart({
      ...chart, placement: { ...placement, horizontal: "page", vertical: "page" },
    }, origins, occurrence)!;
    expect(page.object.bounds).toMatchObject({ left: 110, top: 220 });
    expect(column.object.kind).toBe("chart");
    expect(column.object.floating).toBe(true);
  });

  it("projects wrapping distances into paragraph-local exclusions", () => {
    const { chart } = projected();
    const entry = placeFloatingNativeChart(chart, origins, occurrence)!;
    const context = { pageIndex: 1, columnIndex: 1, left: 450, top: 350, contentWidth: 600 };
    const exclusions = floatingChartExclusions([entry], context);
    expect(exclusions).toEqual([{ x: 2, y: 18, width: 412, height: 308, wrap: "square", sourceRunId: "r" }]);
    expect(floatingChartExclusions([entry], { ...context, pageIndex: 2 })).toEqual([]);
    expect(floatingChartExclusions([entry], { ...context, columnIndex: 0 })).toEqual([]);
    // Reuse the actual paragraph flow solver with a plain paragraph.
    const paragraph = { id: "p", type: "paragraph" as const, runs: [] };
    const flow = resolveLineFlowBox({ paragraph, contentWidth: 600, isFirstLine: false, lineTop: 30, lineHeight: 20, exclusions });
    expect(flow.left).toBe(414);
    expect(flow.width).toBe(186);
  });

  it("forces a full-width exclusion below the chart and isolates paint layers", () => {
    const { chart } = projected();
    const wide = placeFloatingNativeChart({ ...chart, width: 800, placement: { ...placement, x: 0 } }, origins, occurrence)!;
    const behind = placeFloatingNativeChart({ ...chart, placement: { ...placement, wrap: "behind" } }, origins, occurrence)!;
    const front = placeFloatingNativeChart({ ...chart, placement: { ...placement, wrap: "front", relativeHeight: 2 } }, origins, occurrence)!;
    const context = { pageIndex: 1, columnIndex: 1, left: 450, top: 350, contentWidth: 600 };
    expect(floatingChartExclusions([wide, behind, front], context)).toEqual([
      { x: -8, y: 18, width: 812, height: 308, wrap: "topAndBottom", sourceRunId: "r" },
    ]);
    expect(orderFloatingChartLayer([wide, behind, front], true)).toEqual([behind]);
    expect(orderFloatingChartLayer([wide, behind, front], false)).toEqual([front, wide]);
  });

  it("refuses ambiguous sources and nonfinite geometry", () => {
    const { source, run, chart } = projected();
    source.opaqueObjects!.push({ ...source.opaqueObjects![0]!, ordinal: 1 });
    expect(projectFloatingNativeChart(source, run)).toBeUndefined();
    expect(placeFloatingNativeChart(chart, { ...origins, pageTop: NaN }, occurrence)).toBeUndefined();
  });
});

describe("production floating chart body projection (OX-021 E4b2b1)", () => {
  it("keeps native inline opaque fragments in paginated lines", async () => {
    const doc = await importDocxInWorker(await docxFixture());
    const layout = projectDocumentLayout(doc);
    const fragments = layout.pages.flatMap(p => p.blocks.flatMap(b => b.layout?.lines.flatMap(l => l.fragments) ?? []));
    expect(fragments.some(f => f.opaque?.objectKind === "chart")).toBe(true);
  });

  it("projects a reopened qualified anchor into a zero-advance fragment and shared paint geometry", async () => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const paragraph = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = paragraph.runs.findIndex(r => r.kind === "opaque");
    const offset = paragraph.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(paragraph, offset), focus: paragraphOffsetToPosition(paragraph, offset + 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "column", vertical: "paragraph", x: 12, y: 8,
      wrap: "square", relativeHeight: 4,
      distances: { top: 2, right: 4, bottom: 2, left: 4 },
      locked: false, allowOverlap: true,
    };
    const next = anchorSelectedNativeChart(state, placement);
    const out = await exportEditorDocumentToDocxPreservingSource(next.document);
    const doc = await importDocxInWorker(out);
    const layout = projectDocumentLayout(doc);
    const blocks = layout.pages.flatMap(p => p.blocks);
    const block = blocks.find(b => b.layout?.lines.some(l => l.fragments.some(f => f.floatingChart)));
    expect(block).toBeDefined();
    const line = block!.layout!.lines.find(l => l.fragments.some(f => f.floatingChart))!;
    const fragment = line.fragments.find(f => f.floatingChart)!;
    const a = line.slots.find(s => s.offset === fragment.startOffset)!;
    const b = line.slots.find(s => s.offset === fragment.endOffset)!;
    expect(b.left).toBeCloseTo(a.left);
    const paint = collectParagraphChartPaint(block!.layout!.lines, 100, 200, 0, doc);
    expect(paint).toHaveLength(1);
    expect(paint[0]!.entry.object.bounds).toEqual({ left: 112, top: 208, width: 400, height: 300 });
  });
});

describe("floating chart block-list layers (OX-021 E4b2b2a)", () => {
  const placement: NativeChartAnchorPlacement = {
    horizontal: "column", vertical: "paragraph", x: 12, y: 8,
    wrap: "front", relativeHeight: 4,
    distances: { top: 2, right: 4, bottom: 2, left: 4 },
    locked: false, allowOverlap: true,
  };

  async function reopen(wrap: NativeChartAnchorPlacement["wrap"]) {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const paragraph = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = paragraph.runs.findIndex(r => r.kind === "opaque");
    const offset = paragraph.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(paragraph, offset), focus: paragraphOffsetToPosition(paragraph, offset + 1) } };
    const next = anchorSelectedNativeChart(state, { ...placement, wrap });
    return importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(next.document));
  }

  it.each(["front", "behind"] as const)("projects %s charts without text exclusions", async (wrap) => {
    const doc = await reopen(wrap);
    const layout = projectDocumentLayout(doc);
    const page = layout.pages.find(p => p.blocks.some(b => b.layout?.fragments.some(f => f.floatingChart)))!;
    expect(page).toBeDefined();
    const layers = collectBlockListChartPaint(page.blocks, doc, 100, 200, page.index);
    expect(layers[wrap]).toHaveLength(1);
    expect(layers[wrap === "front" ? "behind" : "front"]).toHaveLength(0);
    const paint = layers[wrap][0]!;
    expect(paint.entry.object.behindDoc).toBe(wrap === "behind");
    expect(floatingChartExclusions([paint.entry], {
      pageIndex: page.index, left: 100, top: 200, contentWidth: 600,
    })).toEqual([]);
  });

  it("sorts front charts by z-order across different blocks, without losing origins", async () => {
    const doc = await reopen("front");
    const layout = projectDocumentLayout(doc);
    const block = layout.pages.flatMap(p => p.blocks).find(b => b.layout?.fragments.some(f => f.floatingChart))!;
    expect(block).toBeDefined();
    const clone = (id: string, relativeHeight: number, estimatedHeight: number) => ({
      ...block,
      blockId: id,
      estimatedHeight,
      layout: {
        ...block.layout!,
        lines: block.layout!.lines.map(l => ({
          ...l, fragments: l.fragments.map(f => ({
            ...f, paragraphId: id, runId: id,
            floatingChart: f.floatingChart ? {
              ...f.floatingChart,
              placement: { ...f.floatingChart.placement, relativeHeight },
            } : undefined,
          })),
        })),
      },
    });
    const layers = collectBlockListChartPaint([
      clone("high", 10, 50), clone("low", 1, 60),
    ], doc, 100, 200, 0);
    expect(layers.front.map(p => p.entry.sourceRunId)).toEqual(["low", "high"]);
    expect(layers.front[0]!.entry.object.bounds.top - layers.front[1]!.entry.object.bounds.top).toBeCloseTo(50);
  });
});

describe("bounded top-and-bottom chart wrapping (OX-021 E4b2b2b)", () => {
  it("keeps the exclusion gap in the paginated anchor-only paragraph", async () => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const paragraph = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = paragraph.runs.findIndex(r => r.kind === "opaque");
    const offset = paragraph.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(paragraph, offset), focus: paragraphOffsetToPosition(paragraph, offset + 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "column", vertical: "paragraph", x: 12, y: 2,
      wrap: "topAndBottom", relativeHeight: 4,
      distances: { top: 2, right: 4, bottom: 6, left: 4 },
      locked: false, allowOverlap: true,
    };
    const next = anchorSelectedNativeChart(state, placement);
    const reopened = await importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(next.document));
    const layout = projectDocumentLayout(reopened);
    const page = layout.pages.find(p => p.blocks.some(b => b.layout?.fragments.some(f => f.floatingChart)))!;
    expect(page).toBeDefined();
    const block = page.blocks.find(b => b.layout?.fragments.some(f => f.floatingChart))!;
    expect(block.layout!.lines[0]!.top).toBe(308);
    expect(block.estimatedHeight).toBeGreaterThanOrEqual(308 + block.layout!.lines[0]!.height);
    const layers = collectBlockListChartPaint(page.blocks, reopened, 100, 200, page.index);
    expect(layers.front).toHaveLength(1);
    expect(layers.front[0]!.entry.object.bounds.height).toBe(300);
    expect(layers.front[0]!.entry.chart.placement.wrap).toBe("topAndBottom");
  });
});

describe("physical page chart references (OX-021 E4b3a)", () => {
  it("renders page and margin relative anchors in the reopened document", async () => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const paragraph = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = paragraph.runs.findIndex(r => r.kind === "opaque");
    const offset = paragraph.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(paragraph, offset), focus: paragraphOffsetToPosition(paragraph, offset + 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "page", vertical: "margin", x: 40, y: 20,
      wrap: "front", relativeHeight: 4,
      distances: { top: 0, right: 0, bottom: 0, left: 0 },
      locked: false, allowOverlap: true,
    };
    const next = anchorSelectedNativeChart(state, placement);
    const reopened = await importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(next.document));
    const layout = projectDocumentLayout(reopened);
    const page = layout.pages.find(p => p.blocks.some(b => b.layout?.fragments.some(f => f.floatingChart)))!;
    expect(page).toBeDefined();
    const scene = collectPageChartPaint(page, reopened);
    expect(scene.front).toHaveLength(1);
    expect(scene.front[0]!.entry.object.bounds.left).toBe(40);
    expect(scene.front[0]!.entry.object.bounds.top).toBe(page.pageSettings.margins.top + 20);

    // Exercise a physical two-column page independently of track balancing.
    // Keep the imported anchor and clone only derived layout fragments.
    const block = page.blocks.find(b => b.layout?.fragments.some(f => f.floatingChart))!;
    const settings = { ...page.pageSettings, width: 1400, columns: { count: 2, space: 40 } };
    const copy = (id: string, columnIndex: number, horizontal: NativeChartAnchorPlacement["horizontal"], relativeHeight: number) => ({
      ...block, blockId: id, columnIndex,
      layout: {
        ...block.layout!,
        lines: block.layout!.lines.map(line => ({
          ...line, fragments: line.fragments.map(f => ({
            ...f, paragraphId: id, runId: id,
            floatingChart: f.floatingChart ? {
              ...f.floatingChart, placement: { ...f.floatingChart.placement, horizontal, relativeHeight },
            } : undefined,
          })),
        })),
      },
    });
    const physical = {
      ...page, pageSettings: settings, bodyTop: settings.margins.top + 50,
      blocks: [copy("first", 0, "margin", 9), copy("second", 1, "column", 1)],
    };
    const layers = collectPageChartPaint(physical, reopened);
    expect(layers.front.map(p => p.entry.sourceRunId)).toEqual(["second", "first"]);
    expect(layers.front.map(p => p.entry.object.columnIndex)).toEqual([1, 0]);
    expect(layers.front[0]!.entry.object.bounds.left).toBe(getPageColumnRects(settings)[1]!.left + 40);
    expect(layers.front[1]!.entry.object.bounds.left).toBe(settings.margins.left + settings.margins.gutter + 40);
    expect(layers.front[0]!.entry.object.bounds.top).toBe(settings.margins.top + 20);
    expect(layers.front[1]!.entry.object.bounds.top).toBe(settings.margins.top + 20);
  });
});

describe("fixed-page cross-column chart wrapping (OX-021 E4b3b)", () => {
  it("seeds both columns, reflows the text and refuses an unstable layout", async () => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const p = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = p.runs.findIndex(r => r.kind === "opaque");
    const offset = p.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const selected = { ...initial, selection: { anchor: paragraphOffsetToPosition(p, offset), focus: paragraphOffsetToPosition(p, offset + 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "page", vertical: "margin", x: 350, y: 0,
      wrap: "square", relativeHeight: 4,
      distances: { top: 0, right: 0, bottom: 0, left: 0 },
      locked: false, allowOverlap: true,
    };
    const next = anchorSelectedNativeChart(selected, placement);
    const reopened = createEditorStateFromDocument(await importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(next.document)));
    const paragraph = getParagraphs(reopened).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const run = paragraph.runs.find(r => r.kind === "opaque")!;
    if (run.kind !== "opaque") throw Error("Missing chart");
    const chart = projectFloatingNativeChart(reopened.document.sourcePackage, run.opaque)!;
    expect(chart).toBeDefined();
    const text = createEditorParagraphFromRuns([{ text: "short text" }]);
    text.style = { ...text.style, pageBreakBefore: true, spacingBefore: 0, spacingAfter: 0 };
    const settings = {
      width: 1000, height: 1000,
      margins: { top: 96, bottom: 96, left: 96, right: 96, header: 48, footer: 48, gutter: 0 },
      columns: { count: 2, space: 40 },
    };
    const context = {
      blocks: [paragraph, text],
      pageSettings: settings,
      maxPageHeight: 800,
      balanceTrailingColumns: false,
      projectionContext: {
        hyphenationSignature: "",
        floatingCharts: new Map([[paragraph.id, new Map([[run.id, chart]])]]),
      },
    };
    const pages = projectBlocksLayout(context);
    expect(pages).toHaveLength(1);
    const page = pages[0]!;
    const anchor = page.blocks.find(b => b.sourceBlock.id === paragraph.id)!;
    const second = page.blocks.find(b => b.sourceBlock.id === text.id)!;
    expect(anchor.layout?.fragments.some(f => f.floatingChart)).toBe(true);
    expect(second.columnIndex).toBe(1);
    const tracks = [0, 1].map(columnIndex => ({
      ...page, blocks: page.blocks.filter(b => b.columnIndex === columnIndex),
    }));
    const seed = buildCrossColumnChartSeeds(tracks, settings)!;
    expect(seed.seeds.size).toBe(2);
    expect(seed.seeds.get(0)![0]!.x).toBe(254);
    expect(seed.seeds.get(1)![0]!.x).toBe(-170);
    expect(second.layout!.lines[0]!.slots[0]!.left).toBeGreaterThanOrEqual(230);
    expect(tracksClearChartExclusions(tracks, seed.seeds, undefined)).toBe(true);
    const refused = projectBlocksLayout({ ...context, balanceTrailingColumns: true });
    expect(refused.flatMap(p => p.blocks).flatMap(b => b.layout?.fragments ?? []).some(f => f.floatingChart)).toBe(false);
  });
});

describe("floating chart selection (OX-021 E4c1)", () => {
  it.each(["front", "behind"] as const)("uses page paint geometry and %s hit priority at 150% zoom", async (wrap) => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const p = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = p.runs.findIndex(r => r.kind === "opaque");
    const offset = p.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(p, offset), focus: paragraphOffsetToPosition(p, offset + 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "page", vertical: "page", x: 40, y: 20,
      wrap, relativeHeight: 4,
      distances: { top: 0, right: 0, bottom: 0, left: 0 },
      locked: false, allowOverlap: true,
    };
    const next = anchorSelectedNativeChart(state, placement);
    const reopened = createEditorStateFromDocument(await importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(next.document)));
    const layout = projectDocumentLayout(reopened.document);
    const page = layout.pages.find(p => p.blocks.some(b => b.layout?.fragments.some(f => f.floatingChart)))!;
    const block = page.blocks.find(b => b.layout?.fragments.some(f => f.floatingChart))!;
    if (block.sourceBlock.type !== "paragraph") throw Error("Expected paragraph");
    const origin = { left: 150, top: 300 };
    const floatingCharts = buildObjectScene(collectFloatingChartPlacements(page, reopened.document, origin));
    expect(floatingCharts).toHaveLength(1);
    expect(floatingCharts[0]!.bounds).toEqual({ left: 190, top: 320, width: 400, height: 300 });
    const paragraph: CanvasSnapshotParagraph = {
      paragraph: block.sourceBlock, paragraphId: block.sourceBlock.id, paragraphIndex: 0,
      zone: "main", pageIndex: page.index, columnIndex: block.columnIndex,
      startOffset: 0, endOffset: 1, textLength: 1,
      left: 246, top: 396, width: 624, height: 20, lines: [],
    };
    const snapshot: CanvasLayoutSnapshot = {
      surfaceRect: { left: 100, top: 100 } as DOMRect,
      pages: [{ index: page.index, ...origin, width: page.pageSettings.width, height: page.pageSettings.height, bodyTop: 96, bodyBottom: 960, footerTop: 960 }],
      paragraphs: [paragraph], paragraphsById: new Map([[paragraph.paragraphId, [paragraph]]]),
      inlineCharts: [], floatingCharts, inlineImages: [], floatingImages: [],
      inlineTextBoxes: [], floatingTextBoxes: [], floatingTables: [], unsupportedRegions: [],
    };
    const input = {
      snapshot, state: reopened, zoomFactor: 1.5,
      clientX: 100 + (200 - 100) * 1.5,
      clientY: 100 + (330 - 100) * 1.5,
    };
    const ordinary = resolveCanvasSurfaceHitAtPoint(input);
    expect(Boolean(ordinary?.chart)).toBe(wrap === "front");
    const pierced = resolveCanvasSurfaceHitAtPoint({ ...input, pierce: true });
    expect(pierced?.zone).toBe("main");
    expect(pierced?.chart?.paragraphId).toBe(paragraph.paragraphId);
    expect(pierced?.chart?.pageIndex).toBe(page.index);
    expect(pierced?.chart?.top).toBe(320);
    expect(pierced?.chart?.startOffset).toBe(0);
    expect(pierced?.chart?.endOffset).toBe(1);
  });
});

describe("floating chart anchor marker (OX-021 E4c2)", () => {
  it.each([false, true])("uses the owner line and preserves locked=%s", async (locked) => {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const p = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const index = p.runs.findIndex(r => r.kind === "opaque");
    const offset = p.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
    const selected = { ...initial, selection: { anchor: paragraphOffsetToPosition(p, offset), focus: paragraphOffsetToPosition(p, offset + 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "page", vertical: "page", x: 40, y: 20,
      wrap: "front", relativeHeight: 4,
      distances: { top: 0, right: 0, bottom: 0, left: 0 },
      locked, allowOverlap: true,
    };
    const next = anchorSelectedNativeChart(selected, placement);
    const reopened = createEditorStateFromDocument(await importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(next.document)));
    const layout = projectDocumentLayout(reopened.document);
    const page = layout.pages.find(p => p.blocks.some(b => b.layout?.fragments.some(f => f.floatingChart)))!;
    const block = page.blocks.find(b => b.layout?.fragments.some(f => f.floatingChart))!;
    if (block.sourceBlock.type !== "paragraph") throw Error("Expected owner paragraph");
    const paragraph = block.sourceBlock;
    const charts = buildObjectScene(collectFloatingChartPlacements(page, reopened.document, { left: 150, top: 300 }));
    expect(charts).toHaveLength(1);
    const entry = charts[0]!;
    const state = { ...reopened, selection: { anchor: paragraphOffsetToPosition(paragraph, entry.startOffset), focus: paragraphOffsetToPosition(paragraph, entry.endOffset) } };
    const segment: CanvasSnapshotParagraph = {
      paragraph, paragraphId: paragraph.id, paragraphIndex: 0,
      zone: "main", pageIndex: page.index, columnIndex: entry.columnIndex,
      startOffset: 0, endOffset: 1, textLength: 1,
      left: 246, top: 396, width: 624, height: 20,
      lines: [{ startOffset: 0, endOffset: 1, top: 396, height: 20,
        slots: [{ offset: 0, left: 250, top: 396, height: 20 },
                { offset: 1, left: 250, top: 396, height: 20 }] }],
    };
    const snapshot: CanvasLayoutSnapshot = {
      surfaceRect: { left: 100, top: 100 } as DOMRect,
      pages: [{ index: page.index, left: 150, top: 300, width: page.pageSettings.width, height: page.pageSettings.height, bodyTop: 96, bodyBottom: 960 }],
      paragraphs: [segment], paragraphsById: new Map([[paragraph.id, [segment]]]),
      inlineCharts: [], floatingCharts: charts, inlineImages: [], floatingImages: [],
      inlineTextBoxes: [], floatingTextBoxes: [], floatingTables: [], unsupportedRegions: [],
    };
    const marker = computeCanvasSelectionGeometry(snapshot, state).floatingAnchor;
    expect(marker).toEqual({
      paragraphId: paragraph.id, pageIndex: page.index, zone: "main",
      left: 150, top: 296, height: 20, textBox: false, chart: true, locked,
    });
    expect(computeCanvasSelectionGeometry({
      ...snapshot, paragraphsById: new Map([[paragraph.id, [{ ...segment, pageIndex: page.index + 1 }]]]),
    }, state).floatingAnchor).toBeNull();
    expect(computeCanvasSelectionGeometry({
      ...snapshot, floatingCharts: [],
    }, state).floatingAnchor).toBeNull();
    expect(computeCanvasSelectionGeometry(snapshot, {
      ...state, selection: { anchor: state.selection.anchor, focus: state.selection.anchor },
    }).floatingAnchor).toBeNull();
  });
});

describe("native chart movement transaction (OX-021 E4c3a)", () => {
  async function reopenAnchor() {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const p = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const selected = { ...initial, selection: { anchor: paragraphOffsetToPosition(p, 0), focus: paragraphOffsetToPosition(p, 1) } };
    const placement: NativeChartAnchorPlacement = {
      horizontal: "page", vertical: "margin", x: 40, y: 20,
      wrap: "front", relativeHeight: 4,
      distances: { top: 2, right: 4, bottom: 6, left: 8 },
      locked: true, allowOverlap: true,
    };
    const anchored = anchorSelectedNativeChart(selected, placement);
    const reopened = createEditorStateFromDocument(await importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(anchored.document)));
    const paragraph = getParagraphs(reopened).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const run = paragraph.runs.find(r => r.kind === "opaque")!;
    if (run.kind !== "opaque") throw Error("Expected chart");
    return { state: { ...reopened, selection: { anchor: paragraphOffsetToPosition(paragraph, 0), focus: paragraphOffsetToPosition(paragraph, 1) } }, run: run.opaque, placement };
  }

  it("changes only offsets, preserves lock and package bytes, and stages repeat moves immutably", async () => {
    const { state, run, placement } = await reopenAnchor();
    const snapshot = JSON.stringify(state.document);
    const plan = planNativeChartMove(state.document.sourcePackage, run, 120, 75);
    expect(plan.kind).toBe("planned");
    if (plan.kind !== "planned") throw Error(plan.reason);
    expect(plan.plan.placement).toEqual({ ...placement, x: 120, y: 75 });
    expect(plan.plan.anchoredRun.fragmentXml).toBe(run.fragmentXml
      .replace(">381000</wp:posOffset>", ">1143000</wp:posOffset>")
      .replace(">190500</wp:posOffset>", ">714375</wp:posOffset>"));
    const moved = moveSelectedNativeChart(state, 120, 75);
    expect(moved.document.nativeChartAnchorIntent?.placement).toEqual(plan.plan.placement);
    const movedAgain = moveSelectedNativeChart(moved, 135, 90);
    expect(movedAgain.document.nativeChartAnchorIntent?.placement).toMatchObject({ x: 135, y: 90 });
    expect(JSON.stringify(state.document)).toBe(snapshot);
    expect(moveSelectedNativeChart(movedAgain, 40, 20).document.nativeChartAnchorIntent).toBeUndefined();
    expect(cloneEditorState(movedAgain).document.nativeChartAnchorIntent).toEqual(movedAgain.document.nativeChartAnchorIntent);
    const out = await exportEditorDocumentToDocxPreservingSource(movedAgain.document);
    const reopened = await importDocxInWorker(out);
    const nextRun = getParagraphs(createEditorStateFromDocument(reopened)).flatMap(p => p.runs).find(r => r.kind === "opaque");
    if (nextRun?.kind !== "opaque") throw Error("Expected moved chart");
    expect(readNativeChartAnchor(nextRun.opaque)).toEqual({ ...placement, x: 135, y: 90 });
    for (const path of ["word/charts/chart1.xml", "word/embeddings/data.xlsx"]) {
      expect(reopened.sourcePackage!.parts[path]!.data).toBe(state.document.sourcePackage!.parts[path]!.data);
    }
  });

  it("rejects no-op, non-finite offsets, changed properties and ambiguous source", async () => {
    const { state, run, placement } = await reopenAnchor();
    expect(moveSelectedNativeChart(state, 40, 20)).toBe(state);
    expect(moveSelectedNativeChart(state, Infinity, 20)).toBe(state);
    expect(planNativeChartAnchorEdit(state.document.sourcePackage, run, { ...placement, wrap: "behind", x: 50 }).kind).toBe("unsupported");
    const source = state.document.sourcePackage!;
    expect(planNativeChartMove({ ...source, opaqueObjects: [...source.opaqueObjects!, { ...source.opaqueObjects![0]!, ordinal: 99 }] }, run, 50, 20).kind).toBe("unsupported");
    const moved = moveSelectedNativeChart(state, 50, 20);
    await expect(exportEditorDocumentToDocxPreservingSource({
      ...moved.document,
      nativeChartAnchorIntent: { ...moved.document.nativeChartAnchorIntent!, placement: { ...placement, horizontal: "column", x: 50 } },
    })).rejects.toThrow();
  });
});

describe("floating chart move gesture (OX-021 E4c3b)", () => {
  async function reopenMove(x: number, y: number) {
    const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
    const p = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const placement: NativeChartAnchorPlacement = {
      horizontal: "page", vertical: "margin", x: 40, y: 20,
      wrap: "front", relativeHeight: 4,
      distances: { top: 0, right: 0, bottom: 0, left: 0 },
      locked: false, allowOverlap: true,
    };
    const selected = { ...initial, selection: { anchor: paragraphOffsetToPosition(p, 0), focus: paragraphOffsetToPosition(p, 1) } };
    const anchored = anchorSelectedNativeChart(selected, placement);
    const reopened = createEditorStateFromDocument(await importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(anchored.document)));
    const paragraph = getParagraphs(reopened).find(p => p.runs.some(r => r.kind === "opaque"))!;
    const run = paragraph.runs.find(r => r.kind === "opaque")!;
    if (run.kind !== "opaque") throw Error("Expected chart");
    const state = { ...reopened, selection: { anchor: paragraphOffsetToPosition(paragraph, 0), focus: paragraphOffsetToPosition(paragraph, 1) } };
    return { moved: moveSelectedNativeChart(state, x, y), fragmentXml: run.opaque.fragmentXml, placement };
  }

  it("repaints a staged move at the new offsets and keeps the run XML immutable", async () => {
    const { moved, fragmentXml, placement } = await reopenMove(120, 75);
    const projected = collectBodyFloatingCharts(moved.document);
    const chart = [...projected.values()][0]?.values().next().value;
    expect(chart?.placement).toMatchObject({ x: 120, y: 75 });
    // The staged intent, not a mutated fragment, drives the layout.
    const run = getParagraphs(moved).find(p => p.runs.some(r => r.kind === "opaque"))!
      .runs.find(r => r.kind === "opaque")!;
    if (run.kind !== "opaque") throw Error("Expected chart");
    expect(run.opaque.fragmentXml).toBe(fragmentXml);
    const exported = await exportEditorDocumentToDocxPreservingSource(moved.document);
    const reopened = await importDocxInWorker(exported);
    const movedRun = getParagraphs(createEditorStateFromDocument(reopened)).flatMap(p => p.runs).find(r => r.kind === "opaque");
    if (movedRun?.kind !== "opaque") throw Error("Expected moved chart");
    expect(readNativeChartAnchor(movedRun.opaque)).toEqual({ ...placement, x: 120, y: 75 });
  });

  it("shifts only the previewed chart paint", async () => {
    const doc = await (async () => {
      const initial = createEditorStateFromDocument(await importDocxInWorker(await docxFixture()));
      const paragraph = getParagraphs(initial).find(p => p.runs.some(r => r.kind === "opaque"))!;
      const index = paragraph.runs.findIndex(r => r.kind === "opaque");
      const offset = paragraph.runs.slice(0, index).reduce((n, r) => n + r.text.length, 0);
      const state = { ...initial, selection: { anchor: paragraphOffsetToPosition(paragraph, offset), focus: paragraphOffsetToPosition(paragraph, offset + 1) } };
      const next = anchorSelectedNativeChart(state, {
        horizontal: "column", vertical: "paragraph", x: 12, y: 8,
        wrap: "front", relativeHeight: 4,
        distances: { top: 2, right: 4, bottom: 2, left: 4 },
        locked: false, allowOverlap: true,
      });
      return importDocxInWorker(await exportEditorDocumentToDocxPreservingSource(next.document));
    })();
    const page = projectDocumentLayout(doc).pages.find(p => p.blocks.some(b => b.layout?.fragments.some(f => f.floatingChart)))!;
    const paints = collectBlockListChartPaint(page.blocks, doc, 100, 200, page.index).front;
    expect(paints).toHaveLength(1);
    const paint = paints[0]!;
    const identity = { paragraphId: paint.entry.object.paragraphId, startOffset: paint.entry.object.startOffset };
    const bounds = paint.entry.object.bounds;
    // No preview leaves geometry untouched.
    expect(applyChartPaintPreview(paints, null)[0]!.entry.object.bounds).toEqual(bounds);
    // A non-matching run never shifts.
    expect(applyChartPaintPreview(paints, { ...identity, startOffset: identity.startOffset + 1, dx: 10, dy: 10 })[0]!.entry.object.bounds).toEqual(bounds);
    // The matching run shifts and the original paint is not mutated.
    const shifted = applyChartPaintPreview(paints, { ...identity, dx: 32, dy: -12 })[0]!;
    expect(shifted.entry.object.bounds).toEqual({ ...bounds, left: bounds.left + 32, top: bounds.top - 12 });
    expect(paint.entry.object.bounds).toEqual(bounds);
    expect(offsetPlacedChartPaint(paint, 0, 0)).toBe(paint);
  });
});
