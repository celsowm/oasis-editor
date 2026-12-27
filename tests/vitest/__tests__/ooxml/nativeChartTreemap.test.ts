import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { createDefaultNativeChartData } from "@/core/commands/nativeChart.js";
import {
  createEditorStateFromDocument,
  createEditorDocument,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { getDocumentParagraphs } from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { serializeNativeChartXml } from "@/export/docx/nativeChartXml.js";
import { exportEditorDocumentToPdfBlob } from "@/export/pdf/exportEditorDocumentToPdf.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { attachDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { inspectNativeChartDataSourceSupport } from "@/ooxml/word/nativeChartDataEdit.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import { parseNativeChartEx } from "@/ooxml/word/nativeChartExModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";
import {
  chartPreviewLegendKeyPaint,
  chartPreviewPrimitivePaint,
  resolveChartStyle,
} from "@/ooxml/word/nativeChartPreviewStyle.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import { tryPaintNativeChart } from "@/ui/canvas/canvasNativeChartPainter.js";
import { extractPdfPages } from "../../../../scripts/extract-pdf-lines.mjs";

const CX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const groups =
  '<cx:lvl ptCount="4"><cx:pt idx="0">North</cx:pt><cx:pt idx="2">South</cx:pt></cx:lvl>';
const labels =
  '<cx:dataLabels><cx:numFmt formatCode="0.0"/><cx:visibility categoryName="1" value="1"/></cx:dataLabels>';
const xml = `<cx:chartSpace xmlns:cx="${CX}">
  <cx:chartData><cx:data id="0">
    <cx:strDim type="cat"><cx:lvl ptCount="4">
      <cx:pt idx="0">Tea</cx:pt><cx:pt idx="1">Coffee</cx:pt>
      <cx:pt idx="2">Tea</cx:pt><cx:pt idx="3">Water</cx:pt>
    </cx:lvl>${groups}</cx:strDim>
    <cx:numDim type="size"><cx:lvl ptCount="4">
      <cx:pt idx="2">6</cx:pt><cx:pt idx="0">3</cx:pt>
      <cx:pt idx="3">0</cx:pt><cx:pt idx="1">1</cx:pt>
    </cx:lvl></cx:numDim>
  </cx:data></cx:chartData>
  <cx:chart><cx:title><cx:tx><cx:txData><cx:v>Sales</cx:v></cx:txData></cx:tx></cx:title>
    <cx:plotArea><cx:plotAreaRegion><cx:series layoutId="treemap">
      ${labels}<cx:dataId val="0"/><cx:layoutPr><cx:parentLabelLayout val="banner"/></cx:layoutPr>
    </cx:series></cx:plotAreaRegion></cx:plotArea>
    <cx:legend pos="b"/>
  </cx:chart>
</cx:chartSpace>`;

function parse(input = xml) {
  const result = parseNativeChartEx(input);
  if (result.kind !== "projected") throw Error(result.reason);
  return result.chart;
}

function decorated(input = xml) {
  const model = parse(input);
  const result = layoutDecoratedChart(model, 520, 360, {
    measure: (text) => ({ width: text.length * 6, ascent: 9, descent: 3 }),
    style: resolveChartStyle(undefined, model),
  });
  if (result.kind !== "scene") throw Error(result.reason);
  return result.scene;
}

describe("ChartEx treemap", () => {
  it("partitions by indexed size, keeps siblings together and matches the legend colors", () => {
    const scene = decorated(xml.replace('val="banner"', 'val="none"'));
    const tiles = scene.primitives.filter((p) => p.kind === "rect");
    expect(tiles.map((p) => p.point)).toEqual([2, 0, 1]);
    expect(scene.rules).toEqual([]);
    expect(scene.legend.map((entry) => entry.text)).toEqual(["North", "South"]);
    const area = scene.plot.height * scene.plot.width;
    for (const tile of tiles) {
      expect((tile.box.width * tile.box.height) / area).toBeCloseTo(
        [0.3, 0.1, 0.6][tile.point]!,
      );
      const key = scene.legendKeys[tile.point === 2 ? 1 : 0]!;
      expect(chartPreviewPrimitivePaint(tile, scene.style).fill).toBe(
        chartPreviewLegendKeyPaint(key, scene.style).fill,
      );
    }
    expect(tiles[0]!.box.x + tiles[0]!.box.width).toBeCloseTo(tiles[1]!.box.x);
    expect(tiles[1]!.box.y + tiles[1]!.box.height).toBeCloseTo(tiles[2]!.box.y);
  });

  it.each(["banner", "overlapping"])(
    "fits %s parent and formatted leaf labels without collisions",
    (mode) => {
      const scene = decorated(xml.replace('val="banner"', `val="${mode}"`));
      const runs = scene.textRuns.filter((run) => run.role === "dataLabel");
      expect(runs.map((run) => run.text)).toEqual([
        "South",
        "Tea 6.0",
        "North",
        "Tea 3.0",
        "Coffee 1.0",
      ]);
      for (const [index, { box }] of runs.entries()) {
        for (const { box: other } of runs.slice(index + 1)) {
          expect(
            box.x + box.width <= other.x ||
              other.x + other.width <= box.x ||
              box.y + box.height <= other.y ||
              other.y + other.height <= box.y,
          ).toBe(true);
        }
      }
    },
  );

  it("keeps identical group names distinct under different parents", () => {
    const inner = '<cx:lvl ptCount="4"><cx:pt idx="0">Drinks</cx:pt></cx:lvl>';
    const scene = decorated(xml.replace(groups, inner + groups));
    const headers = scene.textRuns.filter(
      (r) => r.role === "dataLabel" && r.point === undefined,
    );
    expect(headers.map((r) => r.text)).toEqual([
      "South",
      "Drinks",
      "North",
      "Drinks",
    ]);
    expect(scene.legendKeys.map((key) => key.point)).toEqual([0, 2]);
  });

  it("shows categories by default and honors value-only labels", () => {
    const flat = decorated(xml.replace(groups, "").replace(labels, ""));
    expect(flat.legend.map((entry) => entry.text)).toEqual([
      "Tea",
      "Coffee",
      "Tea",
    ]);
    expect(
      flat.textRuns.filter((r) => r.role === "dataLabel").map((r) => r.text),
    ).toEqual(["Tea", "Tea", "Coffee"]);
    const values = decorated(
      xml.replace('categoryName="1"', 'categoryName="0"'),
    );
    expect(
      values.textRuns.find((r) => r.point === 2 && r.role === "dataLabel")
        ?.text,
    ).toBe("6.0");
  });

  it("keeps malformed hierarchies, unsupported dimensions, axes and point overrides opaque", () => {
    for (const input of [
      xml.replace(">6<", ">NaN<"),
      xml.replace('type="size"', 'type="val"'),
      xml.replace('ptCount="4"', 'ptCount="3"'),
      xml.replace('val="banner"', 'val="unknown"'),
      xml.replace("</cx:plotArea>", "<cx:axis id='1'/></cx:plotArea>"),
      xml.replace(labels, "<cx:dataPt idx='1'/>"),
      xml.replace(groups, groups.repeat(8)),
    ])
      expect(parseNativeChartEx(input).kind).toBe("opaque");
    expect(
      layoutNativeChart(parse(xml.replace(">6<", ">-6<")), 400, 300),
    ).toEqual({ kind: "unsupported", reason: "invalid-treemap-size" });
    expect(
      layoutNativeChart(parse(xml.replace(">Tea<", "><")), 400, 300),
    ).toEqual({ kind: "unsupported", reason: "missing-treemap-category" });
    expect(() => serializeNativeChartXml(parse())).toThrow(
      "treemap-chart-is-not-authorable",
    );
  });

  it("imports a source chart, paints Canvas and PDF and preserves its ChartEx part on export", async () => {
    const authored = createEditorDocument([
      createEditorParagraphFromRuns([
        {
          text: "￼",
          nativeChart: createDefaultNativeChartData({
            width: 520,
            height: 360,
          }),
        },
      ]),
    ]);
    const zip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(authored),
    );
    const path = "word/charts/chart1.xml";
    zip.file(path, xml);
    for (const [part, from, to] of [
      ["word/document.xml", C, CX],
      [
        "word/_rels/document.xml.rels",
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart",
        "http://schemas.microsoft.com/office/2014/relationships/chartEx",
      ],
      [
        "[Content_Types].xml",
        "application/vnd.openxmlformats-officedocument.drawingml.chart+xml",
        "application/vnd.ms-office.chartex+xml",
      ],
    ] as const) {
      const original = await zip.file(part)!.async("string");
      zip.file(
        part,
        original
          .replaceAll(from, to)
          .replaceAll("c:chart", "cx:chart")
          .replaceAll("xmlns:c=", "xmlns:cx="),
      );
    }
    const input = await zip.generateAsync({ type: "arraybuffer" });
    const doc = await attachDocxSourcePackage(
      await importDocxToEditorDocument(input),
      input,
    );
    const paragraph = getDocumentParagraphs(doc)[0]!;
    const run = paragraph.runs.find((r) => r.kind === "opaque");
    if (run?.kind !== "opaque" || !doc.sourcePackage)
      throw Error("Missing chart");
    expect(resolveNativeChartRun(doc.sourcePackage, run.opaque)).toMatchObject({
      kind: "projected",
      object: { chart: { kind: "treemapChart" } },
    });
    expect(
      inspectNativeChartDataSourceSupport(doc.sourcePackage, run.opaque),
    ).toEqual({ kind: "unsupported", reason: "chartex-data-edit-unsupported" });
    const fillText = vi.fn();
    const ctx = new Proxy({} as CanvasRenderingContext2D, {
      get: (_target, key) => (key === "fillText" ? fillText : () => undefined),
      set: () => true,
    });
    expect(
      tryPaintNativeChart(
        ctx,
        createEditorStateFromDocument(doc),
        run.opaque,
        { left: 0, top: 0, width: 520, height: 360 },
        paragraph.id,
      ),
    ).toBe(true);
    expect(fillText.mock.calls.map((call) => call[0])).toContain("Tea 6.0");
    const pdf = await exportEditorDocumentToPdfBlob(doc);
    const text = extractPdfPages(Buffer.from(await pdf.arrayBuffer()))
      .flatMap((p) => p.lines.map((l) => l.text))
      .join(" ");
    expect(text).toContain("Tea 6.0");
    const output = await JSZip.loadAsync(
      await exportEditorDocumentToDocxPreservingSource(doc),
    );
    expect(await output.file(path)!.async("string")).toBe(xml);
  }, 20000);
});
