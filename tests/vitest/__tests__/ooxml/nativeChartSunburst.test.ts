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
const labels =
  '<cx:dataLabels><cx:numFmt formatCode="0.0"/><cx:visibility categoryName="1" value="1"/></cx:dataLabels>';
const xml = `<cx:chartSpace xmlns:cx="${CX}">
  <cx:chartData><cx:data id="0">
    <cx:strDim type="cat">
      <cx:lvl ptCount="6">
        <cx:pt idx="0">Tea</cx:pt><cx:pt idx="1">Coffee</cx:pt>
        <cx:pt idx="2">Soda</cx:pt><cx:pt idx="3">Bread</cx:pt>
        <cx:pt idx="4">Apple</cx:pt><cx:pt idx="5">Pear</cx:pt>
      </cx:lvl>
      <cx:lvl ptCount="6">
        <cx:pt idx="0">Hot</cx:pt><cx:pt idx="1">Hot</cx:pt>
        <cx:pt idx="2">Cold</cx:pt><cx:pt idx="3">Bakery</cx:pt>
        <cx:pt idx="4">Produce</cx:pt><cx:pt idx="5">Produce</cx:pt>
      </cx:lvl>
      <cx:lvl ptCount="6">
        <cx:pt idx="0">Drinks</cx:pt><cx:pt idx="1">Drinks</cx:pt>
        <cx:pt idx="2">Drinks</cx:pt><cx:pt idx="3">Food</cx:pt>
        <cx:pt idx="4">Food</cx:pt><cx:pt idx="5">Food</cx:pt>
      </cx:lvl>
    </cx:strDim>
    <cx:numDim type="size"><cx:lvl ptCount="6">
      <cx:pt idx="0">6</cx:pt><cx:pt idx="1">2</cx:pt>
      <cx:pt idx="2">4</cx:pt><cx:pt idx="3">3</cx:pt>
      <cx:pt idx="4">2</cx:pt><cx:pt idx="5">1</cx:pt>
    </cx:lvl></cx:numDim>
  </cx:data></cx:chartData>
  <cx:chart><cx:title><cx:tx><cx:txData><cx:v>Breakdown</cx:v></cx:txData></cx:tx></cx:title>
    <cx:plotArea><cx:plotAreaRegion><cx:series layoutId="sunburst">
      ${labels}<cx:dataId val="0"/>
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

describe("ChartEx sunburst", () => {
  it("draws hierarchy rings with proportional angles and matching legend colors", () => {
    const model = parse();
    expect(model.kind).toBe("sunburstChart");
    expect(model.sunburst?.parents).toHaveLength(2);
    const scene = decorated();
    const sectors = scene.primitives.filter(
      (primitive) => primitive.kind === "sector",
    );
    expect(sectors).toHaveLength(12);
    expect(scene.rules).toEqual([]);
    expect(scene.legend.map((entry) => entry.text)).toEqual([
      "Drinks",
      "Food",
    ]);

    const radii = [...new Set(sectors.map((s) => Math.round(s.radius)))].sort(
      (a, b) => a - b,
    );
    expect(radii).toHaveLength(3);
    const outer = radii[2]!;
    expect(radii[1]! / outer).toBeCloseTo(2 / 3, 1);
    expect(radii[0]! / outer).toBeCloseTo(1 / 3, 1);
    const roots = sectors.filter((s) => s.innerRadius === 0);
    expect(roots).toHaveLength(2);
    expect((roots[0]!.endAngle - roots[0]!.startAngle) / (Math.PI * 2)).toBeCloseTo(
      12 / 18,
    );
    expect((roots[1]!.endAngle - roots[1]!.startAngle) / (Math.PI * 2)).toBeCloseTo(
      6 / 18,
    );
    const leaves = sectors.filter((s) => Math.abs(s.radius - outer) < 1e-6);
    expect(leaves.map((s) => s.point)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(
      leaves.map((s) => (s.endAngle - s.startAngle) / (Math.PI * 2)),
    ).toEqual(
      [6, 2, 4, 3, 2, 1].map((value) => expect.closeTo(value / 18)),
    );
    for (const root of roots) {
      const key = scene.legendKeys.find((k) => k.point === root.point)!;
      expect(chartPreviewPrimitivePaint(root, scene.style).fill).toBe(
        chartPreviewLegendKeyPaint(key, scene.style).fill,
      );
    }
  });

  it("places formatted leaf and parent labels without collisions", () => {
    const scene = decorated();
    const runs = scene.textRuns.filter((run) => run.role === "dataLabel");
    expect(runs.map((run) => run.fullText)).toEqual(
      expect.arrayContaining([
        "Drinks",
        "Food",
        "Tea 6.0",
        "Coffee 2.0",
        "Soda 4.0",
        "Bread 3.0",
        "Apple 2.0",
        "Pear 1.0",
      ]),
    );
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
  });

  it("shows categories by default and honors value-only labels", () => {
    const categories = decorated(xml.replace(labels, ""));
    const categoryRuns = categories.textRuns.filter(
      (run) => run.role === "dataLabel",
    );
    expect(categoryRuns.find((run) => run.point === 0)?.text).toBe("Tea");
    expect(categoryRuns.some((run) => run.fullText.includes("6.0"))).toBe(
      false,
    );
    const values = decorated(
      xml.replace('categoryName="1" value="1"', 'categoryName="0" value="1"'),
    );
    const valueRuns = values.textRuns.filter(
      (run) => run.role === "dataLabel",
    );
    expect(valueRuns.every((run) => run.point !== undefined)).toBe(true);
    expect(valueRuns.find((run) => run.point === 0)?.text).toBe("6.0");
  });

  it("carries sparse parent levels forward across children", () => {
    const sparse = xml
      .replace(
        '<cx:pt idx="1">Hot</cx:pt>\n        <cx:pt idx="2">Cold</cx:pt>',
        '<cx:pt idx="2">Cold</cx:pt>',
      )
      .replace(
        '<cx:pt idx="1">Drinks</cx:pt>\n        <cx:pt idx="2">Drinks</cx:pt>',
        '<cx:pt idx="2">Drinks</cx:pt>',
      )
      .replace(
        '<cx:pt idx="4">Food</cx:pt><cx:pt idx="5">Food</cx:pt>',
        "",
      );
    const sectors = decorated(sparse).primitives.filter(
      (primitive) => primitive.kind === "sector",
    );
    expect(sectors).toHaveLength(12);
    expect(
      sectors
        .filter((sector) => sector.innerRadius === 0)
        .map((sector) => (sector.endAngle - sector.startAngle) / (Math.PI * 2)),
    ).toEqual([expect.closeTo(12 / 18), expect.closeTo(6 / 18)]);
  });

  it("draws a single-level hierarchy as one ring of leaves", () => {
    const single = xml.replace(
      /<cx:strDim type="cat">[\s\S]*?<\/cx:strDim>/,
      `<cx:strDim type="cat"><cx:lvl ptCount="6">
        <cx:pt idx="0">Tea</cx:pt><cx:pt idx="1">Coffee</cx:pt>
        <cx:pt idx="2">Soda</cx:pt><cx:pt idx="3">Bread</cx:pt>
        <cx:pt idx="4">Apple</cx:pt><cx:pt idx="5">Pear</cx:pt>
      </cx:lvl></cx:strDim>`,
    );
    const model = parse(single);
    expect(model.sunburst?.parents).toEqual([]);
    const scene = decorated(single);
    const sectors = scene.primitives.filter(
      (primitive) => primitive.kind === "sector",
    );
    expect(sectors).toHaveLength(6);
    expect(sectors.every((sector) => sector.innerRadius === 0)).toBe(true);
    expect(new Set(sectors.map((sector) => sector.radius)).size).toBe(1);
  });

  it("accepts ragged hierarchies that end at a parent level", () => {
    const scene = decorated(xml.replace(">Bread<", "><"));
    const sectors = scene.primitives.filter(
      (primitive) => primitive.kind === "sector",
    );
    expect(sectors).toHaveLength(11);
    const bakery = sectors
      .filter((s) => s.point === 3)
      .sort((a, b) => b.radius - a.radius)[0]!;
    expect((bakery.endAngle - bakery.startAngle) / (Math.PI * 2)).toBeCloseTo(
      3 / 18,
    );
    expect(
      scene.textRuns.find(
        (run) => run.role === "dataLabel" && run.point === 3,
      )?.fullText,
    ).toBe("Bakery 3.0");
  });

  it("keeps malformed hierarchies, unsupported properties, axes and point overrides opaque", () => {
    for (const input of [
      xml.replace(">6<", ">NaN<"),
      xml.replace('type="size"', 'type="val"'),
      xml.replace('ptCount="6"', 'ptCount="5"'),
      xml.replace(labels, `<cx:layoutPr/>${labels}`),
      xml.replace("</cx:plotArea>", "<cx:axis id='1'/></cx:plotArea>"),
      xml.replace(labels, "<cx:dataPt idx='1'/>"),
      xml.replace(
        "</cx:strDim>",
        `${'<cx:lvl ptCount="6"/>'.repeat(6)}</cx:strDim>`,
      ),
    ]) {
      expect(parseNativeChartEx(input).kind).toBe("opaque");
    }
    expect(
      layoutNativeChart(parse(xml.replace(">6<", ">-6<")), 400, 300),
    ).toEqual({ kind: "unsupported", reason: "invalid-sunburst-size" });
    const missing = xml
      .replace(">Tea<", "><")
      .replace(">Hot<", "><")
      .replace(">Drinks<", "><");
    expect(layoutNativeChart(parse(missing), 400, 300)).toEqual({
      kind: "unsupported",
      reason: "missing-sunburst-category",
    });
    const empty = xml.replace(/<cx:pt idx="\d+">\d+<\/cx:pt>/g, "");
    expect(layoutNativeChart(parse(empty), 400, 300)).toEqual({
      kind: "unsupported",
      reason: "empty-sunburst-data",
    });
    const ambiguous = xml.replace(">Coffee<", "><");
    expect(layoutNativeChart(parse(ambiguous), 400, 300)).toEqual({
      kind: "unsupported",
      reason: "ambiguous-sunburst-hierarchy",
    });
    expect(() => serializeNativeChartXml(parse())).toThrow(
      "sunburst-chart-is-not-authorable",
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
      object: { chart: { kind: "sunburstChart" } },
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
