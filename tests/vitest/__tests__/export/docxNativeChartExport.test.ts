import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { captureDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { insertNativeChartAtSelection } from "@/core/commands/nativeChart.js";
import { serializeNativeChartXml } from "@/export/docx/nativeChartXml.js";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import type { EditorState } from "@/core/model.js";

const CHART_NS = "http://schemas.openxmlformats.org/drawingml/2006/chart";

function authoredState(kind = "barChart"): EditorState {
  const paragraph = createEditorParagraphFromRuns([{ text: "Before" }]);
  const base = createEditorStateFromDocument(createEditorDocument([paragraph]));
  const selected: EditorState = {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 6),
      focus: paragraphOffsetToPosition(paragraph, 6),
    },
  };
  return insertNativeChartAtSelection(selected, { kind });
}

async function readZipText(buffer: ArrayBuffer, path: string): Promise<string> {
  const zip = await JSZip.loadAsync(buffer);
  const part = await zip.file(path)?.async("string");
  if (!part) throw new Error(`Missing ${path}`);
  return part;
}

describe("OX-021 F authored ChartML serializer", () => {
  it.each([
    "barChart",
    "lineChart",
    "areaChart",
    "pieChart",
    "doughnutChart",
    "scatterChart",
  ] as const)("emits schema-ordered literal-cache XML for %s", (kind) => {
    const state = authoredState(kind);
    const paragraph = state.document.sections![0]!.blocks[0]!;
    if (paragraph.type !== "paragraph") throw new Error("Expected paragraph");
    const chartRun = paragraph.runs.find((run) => run.kind === "nativeChart")!;
    if (chartRun.kind !== "nativeChart") throw new Error("Missing chart run");
    const xml = serializeNativeChartXml(chartRun.nativeChart.model);

    expect(xml).toContain(`xmlns:c="${CHART_NS}"`);
    expect(xml).not.toContain("externalData");
    expect(xml).not.toContain("<c:f>");
    if (kind === "scatterChart") {
      expect(xml).not.toContain("<c:strLit>");
    } else {
      expect(xml).toContain("<c:strLit>");
    }
    expect(xml).toContain("<c:numLit>");
    expect(xml).toContain('<c:dispBlanksAs val="gap"/>');
    expect(xml).toContain('<c:plotVisOnly val="1"/>');

    const parsed = parseNativeChart(xml);
    expect(parsed.kind).toBe("projected");

    // ChartML CT_ChartSpace order: date1904, lang, roundedCorners, chart.
    const rounded = xml.indexOf("<c:roundedCorners");
    const chart = xml.indexOf("<c:chart>");
    expect(rounded).toBeGreaterThan(0);
    expect(chart).toBeGreaterThan(rounded);

    if (kind === "barChart" || kind === "lineChart" || kind === "areaChart") {
      const catAx = xml.indexOf("<c:catAx>");
      const valAx = xml.indexOf("<c:valAx>");
      expect(catAx).toBeGreaterThan(0);
      expect(valAx).toBeGreaterThan(catAx);
    }
    if (kind === "scatterChart") {
      expect(xml).toContain('<c:scatterStyle val="lineMarker"/>');
      expect(xml.match(/<c:valAx>/g)?.length).toBe(2);
      expect(xml).not.toContain("<c:catAx>");
    }
    if (kind === "pieChart" || kind === "doughnutChart") {
      expect(xml).not.toContain("<c:catAx>");
      expect(xml).not.toContain("<c:valAx>");
    }
    if (kind === "doughnutChart") {
      expect(xml).toContain('<c:holeSize val="50"/>');
    }
  });

  it("escapes author text and formats data labels without series numFmt", () => {
    const state = authoredState("lineChart");
    const paragraph = state.document.sections![0]!.blocks[0]!;
    if (paragraph.type !== "paragraph") throw new Error("Expected paragraph");
    const chartRun = paragraph.runs.find((run) => run.kind === "nativeChart");
    if (!chartRun || chartRun.kind !== "nativeChart") {
      throw new Error("Missing chart run");
    }
    const model = chartRun.nativeChart.model;
    model.title = "A & <B>";
    model.numberFormat = "0.00%";
    model.dataLabels = {
      showValue: true,
      position: "t",
      formatCode: "0.0",
    };
    model.series[0]!.name = "R&D";
    const xml = serializeNativeChartXml(model);
    expect(xml).toContain("<a:t>A &amp; &lt;B&gt;</a:t>");
    expect(xml).toContain("<c:v>R&amp;D</c:v>");
    expect(xml).toContain('<c:numFmt formatCode="0.0" sourceLinked="0"/>');
    expect(xml).toContain('<c:dLblPos val="t"/>');
    expect(xml).toContain('<c:valAx><c:axId val="50000002"/>');
    expect(xml.match(/<c:numFmt/g)?.length).toBe(2);
    const parsed = new DOMParser().parseFromString(xml, "application/xml");
    expect(parsed.getElementsByTagName("parsererror").length).toBe(0);
  });
});

describe("OX-021 F DOCX chart export closure", () => {
  it("writes chart parts, relationships, content types and drawing references", async () => {
    const buffer = await exportEditorDocumentToDocx(
      authoredState("barChart").document,
    );
    const documentXml = await readZipText(buffer, "word/document.xml");
    const relsXml = await readZipText(buffer, "word/_rels/document.xml.rels");
    const contentTypes = await readZipText(buffer, "[Content_Types].xml");
    const chartXml = await readZipText(buffer, "word/charts/chart1.xml");

    expect(documentXml).toContain(
      '<c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"',
    );
    expect(documentXml).toContain('r:id="rIdOasisChart1"');
    expect(documentXml).toContain("<wp:extent");
    expect(relsXml).toContain(
      '<Relationship Id="rIdOasisChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/>',
    );
    expect(contentTypes).toContain(
      '<Override PartName="/word/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>',
    );
    expect(chartXml).toContain("<c:chartSpace");
    expect(chartXml).toContain("<c:numLit>");
  });

  it("allocates one chart part per authored run and references each distinct id", async () => {
    const first = authoredState("barChart");
    const paragraph = first.document.sections![0]!.blocks[0]!;
    if (paragraph.type !== "paragraph") throw new Error("Expected paragraph");
    const second = insertNativeChartAtSelection(
      {
        ...first,
        selection: {
          anchor: paragraphOffsetToPosition(paragraph, 0),
          focus: paragraphOffsetToPosition(paragraph, 0),
        },
      },
      { kind: "pieChart" },
    );
    const buffer = await exportEditorDocumentToDocx(second.document);
    const zip = await JSZip.loadAsync(buffer);
    const chartFiles = Object.keys(zip.files).filter((path) =>
      /^word\/charts\/chart\d+\.xml$/.test(path),
    );
    expect(chartFiles.sort()).toEqual([
      "word/charts/chart1.xml",
      "word/charts/chart2.xml",
    ]);
    const documentXml = await readZipText(buffer, "word/document.xml");
    expect(documentXml).toContain("rIdOasisChart1");
    expect(documentXml).toContain("rIdOasisChart2");
  });

  it("re-imports the exported DOCX without repair and projects the chart occurrence", async () => {
    const buffer = await exportEditorDocumentToDocx(
      authoredState("scatterChart").document,
    );
    const imported = await importDocxToEditorDocument(buffer);
    const parsed = await captureDocxSourcePackage(buffer);
    const chartPart = parsed.parts["word/charts/chart1.xml"];
    expect(chartPart?.contentType).toBe(
      "application/vnd.openxmlformats-officedocument.drawingml.chart+xml",
    );
    expect(imported.sections?.[0]?.blocks.length).toBeGreaterThan(0);
    const paragraph = imported.sections![0]!.blocks[0]!;
    if (paragraph.type !== "paragraph") throw new Error("Expected paragraph");
    const opaque = paragraph.runs.find(
      (run) => run.kind === "opaque" && run.opaque.objectKind === "chart",
    );
    // Re-import preserves source-backed DOCX charts as the qualified opaque
    // source path; authored model editing does not survive the round trip.
    expect(opaque).toBeDefined();
    expect(
      parsed.opaqueObjects?.some((object) => object.kind === "chart"),
    ).toBe(true);
  });

  it("avoids collision with source-package chart paths and relationship ids in source-backed export", async () => {
    // Build a plain source document whose package already owns chart1.xml and
    // rIdOasisChart1, then add an authored chart to the editable model.
    const plainParagraph = createEditorParagraphFromRuns([{ text: "Source" }]);
    const plainDoc = createEditorDocument([plainParagraph]);
    const sourceZip = await JSZip.loadAsync(
      await exportEditorDocumentToDocx(plainDoc),
    );
    sourceZip.file(
      "word/charts/chart1.xml",
      '<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"/>',
    );
    const relsPath = "word/_rels/document.xml.rels";
    const sourceRels = await sourceZip.file(relsPath)?.async("string");
    sourceZip.file(
      relsPath,
      sourceRels!.replace(
        "</Relationships>",
        '<Relationship Id="rIdOasisChart1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="charts/chart1.xml"/></Relationships>',
      ),
    );
    const typesXml = await sourceZip
      .file("[Content_Types].xml")
      ?.async("string");
    sourceZip.file(
      "[Content_Types].xml",
      typesXml!.replace(
        "</Types>",
        '<Override PartName="/word/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/></Types>',
      ),
    );
    const sourcePackage = await captureDocxSourcePackage(
      await sourceZip.generateAsync({ type: "arraybuffer" }),
    );

    const state = authoredState("lineChart");
    const document = { ...state.document, sourcePackage };
    const output = await exportEditorDocumentToDocxPreservingSource(document);
    const zip = await JSZip.loadAsync(output);
    const documentXml = await zip.file("word/document.xml")!.async("string");
    const rels = await zip.file(relsPath)!.async("string");
    // chart1.xml and rIdOasisChart1 were occupied by source; new part is chart2.
    expect(documentXml).toContain("rIdOasisChart2");
    expect(rels).toContain("rIdOasisChart2");
    expect(rels).toContain("charts/chart2.xml");
    expect(zip.file("word/charts/chart2.xml")).toBeTruthy();
    // Original source part remains present.
    expect(zip.file("word/charts/chart1.xml")).toBeTruthy();
  });
});
