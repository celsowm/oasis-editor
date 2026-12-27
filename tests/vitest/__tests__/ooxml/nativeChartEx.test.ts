import { describe, expect, it } from "vitest";
import type {
  EditorDocxSourcePackage,
  EditorOpcPart,
} from "@/core/model/types/docxSourcePackage.js";
import { parseNativeChartEx } from "@/ooxml/word/nativeChartExModel.js";
import {
  boxWhiskerGroups,
  boxWhiskerStatistics,
  layoutNativeChart,
  quartileOf,
} from "@/ooxml/word/nativeChartLayout.js";
import {
  chartPreviewLegendKeyPaint,
  chartPreviewPrimitivePaint,
  resolveChartStyle,
} from "@/ooxml/word/nativeChartPreviewStyle.js";
import { layoutDecoratedChart } from "@/ooxml/word/nativeChartDecorations.js";
import { inspectDocxOpaqueObjects } from "@/ooxml/word/opaqueObjects.js";
import {
  resolveNativeChartRun,
  resolveNativeCharts,
} from "@/ooxml/word/nativeChartSource.js";
import { serializeNativeChartXml } from "@/export/docx/nativeChartXml.js";
import { inventoryDrawingScene } from "@/ooxml/word/drawingSceneInventory.js";
import {
  findChartOrDiagramReference,
  projectCachedChart,
} from "@/ooxml/word/chartDiagramProjection.js";
import {
  inspectNativeChartDataSourceSupport,
  planNativeChartDataEdit,
} from "@/ooxml/word/nativeChartDataEdit.js";
import { planNativeChartResize } from "@/ooxml/word/nativeChartResize.js";
import { planNativeChartAnchor } from "@/ooxml/word/nativeChartAnchor.js";
import { captureOpaqueTransferManifest } from "@/ooxml/word/opaqueTransferManifest.js";

const CX = "http://schemas.microsoft.com/office/drawing/2014/chartex";
const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MC = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const CX_REL = "http://schemas.microsoft.com/office/2014/relationships/chartEx";
const CX_TYPE = "application/vnd.ms-office.chartex+xml";
const XLSX_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const values = [100, 20, 50, -40, 130, -60, 70, 140];
const categories = [
  "Start",
  "New",
  "Upsell",
  "Churn",
  "Subtotal 1",
  "Costs",
  "Recovery",
  "Total",
];

function chartExXml(
  options: {
    layoutId?: string;
    order?: "data-first" | "chart-first";
    subtotals?: number[];
    seriesCount?: number;
    values?: number[];
  } = {},
): string {
  const layoutId = options.layoutId ?? "waterfall";
  const subtotals = options.subtotals ?? [0, 4, 7];
  const dataValues = options.values ?? values;
  const dataCategories = categories.slice(0, dataValues.length);
  const points = (tag: string, items: (string | number)[]) =>
    `<cx:${tag} type="cat"><cx:f>Sheet1!$A$2:$A$9</cx:f><cx:lvl ptCount="${items.length}">${items
      .map((item, index) => `<cx:pt idx="${index}">${item}</cx:pt>`)
      .join("")}</cx:lvl></cx:${tag}>`;
  const valueDimension = `<cx:numDim type="val"><cx:f>Sheet1!$B$2:$B$9</cx:f><cx:lvl ptCount="${dataValues.length}" formatCode="#,##0">${dataValues
    .map((value, index) => `<cx:pt idx="${index}">${value}</cx:pt>`)
    .join("")}</cx:lvl></cx:numDim>`;
  const series = (index: number) =>
    `<cx:series layoutId="${layoutId}">` +
    `<cx:tx><cx:txData><cx:v>${index === 0 ? "Amount" : `Amount ${index + 1}`}</cx:v></cx:txData></cx:tx>` +
    '<cx:dataLabels pos="outEnd"><cx:numFmt formatCode="#,##0" sourceLinked="0"/><cx:visibility value="1" seriesName="0" categoryName="0"/></cx:dataLabels>' +
    `<cx:dataId val="${index}"/>` +
    `<cx:layoutPr><cx:subtotals>${subtotals
      .map((value) => `<cx:idx val="${value}"/>`)
      .join("")}</cx:subtotals></cx:layoutPr>` +
    "<cx:axisId>0</cx:axisId><cx:axisId>1</cx:axisId></cx:series>";
  const count = options.seriesCount ?? 1;
  const data = Array.from(
    { length: count },
    (_, index) =>
      `<cx:data id="${index}">${points("strDim", dataCategories)}${valueDimension.replace(
        "Sheet1!$B$2:$B$9",
        `Sheet1!$${String.fromCharCode(66 + index)}$2:$${String.fromCharCode(66 + index)}$9`,
      )}</cx:data>`,
  ).join("");
  const chartData = `<cx:chartData><cx:externalData r:id="rIdWorkbook"/>${data}</cx:chartData>`;
  const chart =
    `<cx:chart><cx:title><cx:tx><cx:txData><cx:v>Sales Bridge</cx:v></cx:txData></cx:tx></cx:title>` +
    "<cx:plotArea><cx:plotAreaRegion>" +
    Array.from({ length: count }, (_, index) => series(index)).join("") +
    "</cx:plotAreaRegion>" +
    '<cx:axis id="0"><cx:catScaling gapWidth="0.5"/><cx:tickLabels/></cx:axis>' +
    '<cx:axis id="1"><cx:valScaling min="0" max="180" majorUnit="30"/><cx:majorGridlines/><cx:tickLabels/><cx:numFmt formatCode="#,##0" sourceLinked="0"/></cx:axis>' +
    '</cx:plotArea><cx:legend pos="b"/></cx:chart>';
  const body =
    options.order === "chart-first" ? chart + chartData : chartData + chart;
  return (
    `<?xml version="1.0"?><cx:chartSpace xmlns:cx="${CX}" xmlns:a="${A}" xmlns:r="${R}" version="1.0">` +
    body +
    '<cx:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></cx:spPr>' +
    "</cx:chartSpace>"
  );
}

const funnelCategories = [
  "Visitors",
  "Leads",
  "Opportunities",
  "Quotes",
  "Customers",
];
const funnelValues = [500, 400, 300, 100, 25];

function funnelXml(
  options: {
    categories?: string[];
    values?: number[];
    valueAxis?: boolean;
    layoutPr?: string;
  } = {},
): string {
  const dataValues = options.values ?? funnelValues;
  const dataCategories = (options.categories ?? funnelCategories).slice(
    0,
    dataValues.length,
  );
  const categoriesXml = `<cx:strDim type="cat"><cx:f>Sheet1!$A$2:$A$6</cx:f><cx:lvl ptCount="${dataCategories.length}">${dataCategories
    .map((item, index) => `<cx:pt idx="${index}">${item}</cx:pt>`)
    .join("")}</cx:lvl></cx:strDim>`;
  const valuesXml = `<cx:numDim type="val"><cx:f>Sheet1!$B$2:$B$6</cx:f><cx:lvl ptCount="${dataValues.length}" formatCode="#,##0">${dataValues
    .map((value, index) => `<cx:pt idx="${index}">${value}</cx:pt>`)
    .join("")}</cx:lvl></cx:numDim>`;
  return (
    `<?xml version="1.0"?><cx:chartSpace xmlns:cx="${CX}" xmlns:a="${A}" xmlns:r="${R}" version="1.0">` +
    `<cx:chartData><cx:externalData r:id="rIdWorkbook"/><cx:data id="0">${categoriesXml}${valuesXml}</cx:data></cx:chartData>` +
    "<cx:chart><cx:title><cx:tx><cx:txData><cx:v>Conversion Funnel</cx:v></cx:txData></cx:tx></cx:title>" +
    "<cx:plotArea><cx:plotAreaRegion>" +
    '<cx:series layoutId="funnel"><cx:tx><cx:txData><cx:v>Stages</cx:v></cx:txData></cx:tx>' +
    '<cx:dataLabels pos="ctr"><cx:numFmt formatCode="#,##0" sourceLinked="0"/><cx:visibility value="1" seriesName="0" categoryName="0"/></cx:dataLabels>' +
    (options.layoutPr ?? "") +
    '<cx:dataId val="0"/></cx:series>' +
    "</cx:plotAreaRegion>" +
    '<cx:axis id="1"><cx:catScaling gapWidth="0.06"/><cx:tickLabels/></cx:axis>' +
    (options.valueAxis
      ? '<cx:axis id="2"><cx:valScaling/><cx:tickLabels/></cx:axis>'
      : "") +
    "</cx:plotArea></cx:chart>" +
    '<cx:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></cx:spPr>' +
    "</cx:chartSpace>"
  );
}

const histogramValues = [10, 20, 30, 40, 50, 60, 70, 80];

function histogramXml(
  options: {
    values?: (number | null)[];
    binning?: string | null;
    categories?: boolean;
    axis?: "both" | "category" | "value" | "none";
    dataLabels?: boolean;
  } = {},
): string {
  const dataValues = options.values ?? histogramValues;
  const categoriesXml = options.categories
    ? `<cx:strDim type="cat"><cx:f>Sheet1!$A$2:$A$9</cx:f><cx:lvl ptCount="${dataValues.length}">${dataValues
        .map((_, index) => `<cx:pt idx="${index}">Cat ${index + 1}</cx:pt>`)
        .join("")}</cx:lvl></cx:strDim>`
    : "";
  const valuesXml = `<cx:numDim type="val"><cx:f>Sheet1!$B$2:$B$9</cx:f><cx:lvl ptCount="${dataValues.length}" formatCode="General">${dataValues
    .map((value, index) =>
      value === null
        ? `<cx:pt idx="${index}"></cx:pt>`
        : `<cx:pt idx="${index}">${value}</cx:pt>`,
    )
    .join("")}</cx:lvl></cx:numDim>`;
  const binning =
    options.binning === undefined
      ? '<cx:binning intervalClosed="r"><cx:binCount val="4"/></cx:binning>'
      : options.binning;
  const layoutPr = binning ? `<cx:layoutPr>${binning}</cx:layoutPr>` : "";
  const labels =
    options.dataLabels === false
      ? ""
      : '<cx:dataLabels pos="outEnd"><cx:numFmt formatCode="0" sourceLinked="0"/><cx:visibility value="1" seriesName="0" categoryName="0"/></cx:dataLabels>';
  const axis = options.axis ?? "both";
  const categoryAxis =
    axis === "both" || axis === "category"
      ? '<cx:axis id="0"><cx:catScaling gapWidth="0"/><cx:tickLabels/></cx:axis>'
      : "";
  const valueAxis =
    axis === "both" || axis === "value"
      ? '<cx:axis id="1"><cx:valScaling/><cx:majorGridlines/><cx:tickLabels/><cx:numFmt formatCode="#,##0" sourceLinked="0"/></cx:axis>'
      : "";
  return (
    `<?xml version="1.0"?><cx:chartSpace xmlns:cx="${CX}" xmlns:a="${A}" xmlns:r="${R}" version="1.0">` +
    `<cx:chartData><cx:externalData r:id="rIdWorkbook"/><cx:data id="0">${categoriesXml}${valuesXml}</cx:data></cx:chartData>` +
    "<cx:chart><cx:title><cx:tx><cx:txData><cx:v>Distribution</cx:v></cx:txData></cx:tx></cx:title>" +
    "<cx:plotArea><cx:plotAreaRegion>" +
    '<cx:series layoutId="clusteredColumn"><cx:tx><cx:txData><cx:v>Values</cx:v></cx:txData></cx:tx>' +
    labels +
    layoutPr +
    '<cx:dataId val="0"/></cx:series>' +
    "</cx:plotAreaRegion>" +
    categoryAxis +
    valueAxis +
    "</cx:plotArea></cx:chart>" +
    '<cx:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></cx:spPr>' +
    "</cx:chartSpace>"
  );
}

const paretoCategories = [
  "Late",
  "Damaged",
  "Wrong item",
  "Missing",
  "Other",
  "Billing",
];
const paretoValues = [12, 30, 7, 18, 3, 9];

function paretoXml(
  options: {
    categories?: string[] | null;
    values?: (number | null)[];
    layoutPr?: string | null;
    gap?: string | null;
    legend?: boolean;
    title?: string | null;
    dataLabels?: boolean;
    formatCode?: string;
    percentAxis?: string | null;
    primaryAxis?: string | null;
    categoryAxis?: string | null;
    extraAxis?: string;
    columnAxisIds?: string[];
    lineAxisIds?: string[];
    lineOwner?: string | null;
    lineSpPr?: string;
    lineExtra?: string;
    columnExtra?: string;
    extraSeries?: string;
    line?: boolean;
  } = {},
): string {
  const dataValues = options.values ?? paretoValues;
  const dataCategories =
    options.categories === undefined ? paretoCategories : options.categories;
  const points = (items: (string | number | null)[]) =>
    items
      .map((item, index) =>
        item === null
          ? `<cx:pt idx="${index}"></cx:pt>`
          : `<cx:pt idx="${index}">${item}</cx:pt>`,
      )
      .join("");
  const categoriesXml =
    dataCategories === null
      ? ""
      : `<cx:strDim type="cat"><cx:f>Sheet1!$A$2:$A$9</cx:f><cx:lvl ptCount="${dataCategories.length}">${points(dataCategories)}</cx:lvl></cx:strDim>`;
  const valuesXml = `<cx:numDim type="val"><cx:f>Sheet1!$B$2:$B$9</cx:f><cx:lvl ptCount="${dataValues.length}" formatCode="${options.formatCode ?? "General"}">${points(dataValues)}</cx:lvl></cx:numDim>`;
  const layoutPr =
    options.layoutPr === null
      ? ""
      : `<cx:layoutPr>${options.layoutPr ?? "<cx:aggregation/>"}</cx:layoutPr>`;
  const labels =
    options.dataLabels === false
      ? ""
      : '<cx:dataLabels pos="outEnd"><cx:numFmt formatCode="#,##0" sourceLinked="0"/><cx:visibility value="1" seriesName="0" categoryName="0"/></cx:dataLabels>';
  const columnSeries =
    '<cx:series layoutId="clusteredColumn">' +
    "<cx:tx><cx:txData><cx:v>Values</cx:v></cx:txData></cx:tx>" +
    labels +
    (options.columnExtra ?? "") +
    '<cx:dataId val="0"/>' +
    layoutPr +
    (options.columnAxisIds ?? ["1"])
      .map((id) => `<cx:axisId>${id}</cx:axisId>`)
      .join("") +
    "</cx:series>";
  const lineSeries =
    options.line === false
      ? ""
      : '<cx:series layoutId="paretoLine"' +
        (options.lineOwner === null
          ? ""
          : ` ownerIdx="${options.lineOwner ?? "0"}"`) +
        ">" +
        (options.lineSpPr ?? "") +
        (options.lineExtra ?? "") +
        (options.lineAxisIds ?? ["2"])
          .map((id) => `<cx:axisId>${id}</cx:axisId>`)
          .join("") +
        "</cx:series>";
  const gap = options.gap === null ? "" : ` gapWidth="${options.gap ?? "0"}"`;
  const categoryAxis =
    options.categoryAxis === null
      ? ""
      : (options.categoryAxis ??
        `<cx:axis id="0"><cx:catScaling${gap}/><cx:tickLabels/></cx:axis>`);
  const primaryAxis =
    options.primaryAxis === null
      ? ""
      : (options.primaryAxis ??
        '<cx:axis id="1"><cx:valScaling/><cx:majorGridlines/><cx:tickLabels/></cx:axis>');
  const percentAxis =
    options.percentAxis === null
      ? ""
      : (options.percentAxis ??
        '<cx:axis id="2"><cx:valScaling max="1" min="0"/><cx:units unit="percentage"/><cx:tickLabels/></cx:axis>');
  const title =
    options.title === null
      ? ""
      : `<cx:title><cx:tx><cx:txData><cx:v>${options.title ?? "Pareto"}</cx:v></cx:txData></cx:tx></cx:title>`;
  const legend = options.legend === false ? "" : '<cx:legend pos="b"/>';
  return (
    `<?xml version="1.0"?><cx:chartSpace xmlns:cx="${CX}" xmlns:a="${A}" xmlns:r="${R}" version="1.0">` +
    `<cx:chartData><cx:externalData r:id="rIdWorkbook"/><cx:data id="0">${categoriesXml}${valuesXml}</cx:data></cx:chartData>` +
    `<cx:chart>${title}<cx:plotArea><cx:plotAreaRegion>` +
    columnSeries +
    lineSeries +
    (options.extraSeries ?? "") +
    `</cx:plotAreaRegion>${categoryAxis}${primaryAxis}${percentAxis}${options.extraAxis ?? ""}</cx:plotArea>${legend}</cx:chart>` +
    '<cx:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></cx:spPr>' +
    "</cx:chartSpace>"
  );
}

function scene(xml: string) {
  const parsed = parseNativeChartEx(xml);
  if (parsed.kind !== "projected") throw Error(parsed.reason);
  const layout = layoutNativeChart(parsed.chart, 480, 300);
  if (layout.kind !== "scene") throw Error(layout.reason);
  return { model: parsed.chart, scene: layout.scene };
}

describe("OX-021 W chartEx waterfall projection", () => {
  it("projects waterfall data, labels, legend, axes, scale and subtotals", () => {
    const parsed = parseNativeChartEx(chartExXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const model = parsed.chart;
    expect(model).toMatchObject({
      kind: "waterfallChart",
      title: "Sales Bridge",
      legendPosition: "b",
      externalDataRelationshipId: "rIdWorkbook",
      numberFormat: "#,##0",
      dataLabels: {
        showValue: true,
        formatCode: "#,##0",
      },
      valueAxisScale: { min: 0, max: 180, majorUnit: 30 },
      axisIds: ["0", "1"],
      waterfall: { subtotals: [0, 4, 7] },
      style: {
        areaFill: "#FFFFFF",
        title: { visible: true, text: "Sales Bridge" },
        legend: { visible: true, position: "b" },
        axes: {
          category: { visible: true },
          value: { visible: true },
          gridlines: { visible: true },
        },
      },
    });
    expect(model.series).toHaveLength(1);
    expect(model.series[0]).toMatchObject({
      index: 0,
      order: 0,
      name: "Amount",
      values: {
        count: 8,
        formatCode: "#,##0",
        points: values.map((value, index) => ({ index, value })),
      },
    });
    expect(model.series[0]!.categories?.points.map((p) => p.value)).toEqual(
      categories,
    );
  });

  it("lays out subtotal bars from zero and deltas from the running total", () => {
    const { model, scene: s } = scene(chartExXml());
    const withoutScale = { ...model };
    delete withoutScale.valueAxisScale;
    const layout = layoutNativeChart(withoutScale, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const chartScene = layout.scene;
    const rects = chartScene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    expect(rects).toHaveLength(8);
    const max = 170;
    const y = (value: number): number =>
      chartScene.plot.y + (1 - value / max) * chartScene.plot.height;
    const spans: Array<[number, number]> = [
      [0, 100],
      [100, 120],
      [120, 170],
      [130, 170],
      [0, 130],
      [70, 130],
      [70, 140],
      [0, 140],
    ];
    rects.forEach((rect, index) => {
      const [low, high] = spans[index]!;
      expect(rect.point).toBe(index);
      expect(rect.box.y).toBeCloseTo(y(high), 4);
      expect(rect.box.y + rect.box.height).toBeCloseTo(y(low), 4);
    });
    expect(chartScene.dataLabels.map((label) => label.value)).toEqual(values);
    expect(chartScene.dataLabels.map((label) => label.position)).toEqual([
      "t",
      "t",
      "t",
      "b",
      "t",
      "b",
      "t",
      "t",
    ]);
    expect(chartScene.ticks.map((tick) => tick.value)).toEqual([
      0, 42.5, 85, 127.5, 170,
    ]);
    expect(s.ticks.map((tick) => tick.value)).toEqual([
      0, 30, 60, 90, 120, 150, 180,
    ]);
  });

  it("draws negative deltas and negative subtotal bars downward from zero", () => {
    const parsed = parseNativeChartEx(
      chartExXml({
        values: [-60, -20, -100],
        subtotals: [0, 2],
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const model = parsed.chart;
    delete model.valueAxisScale;
    const layout = layoutNativeChart(model, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const rects = layout.scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    expect(rects).toHaveLength(3);
    const max = 100;
    const y = (value: number): number =>
      layout.scene.plot.y + ((0 - value) / max) * layout.scene.plot.height;
    const spans: Array<[number, number]> = [
      [0, -60],
      [-60, -80],
      [0, -100],
    ];
    rects.forEach((rect, index) => {
      const [start, end] = spans[index]!;
      expect(rect.box.y).toBeCloseTo(y(Math.max(start, end)), 4);
      expect(rect.box.y + rect.box.height).toBeCloseTo(
        y(Math.min(start, end)),
        4,
      );
    });
    expect(layout.scene.dataLabels.map((label) => label.value)).toEqual([
      -60, -20, -100,
    ]);
  });

  it("paints category labels, title, legend and formatted data labels", () => {
    const parsed = parseNativeChartEx(chartExXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(parsed.chart, 520, 340, { measure });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const texts = decorated.scene.textRuns.map((run) => run.text);
    expect(texts).toContain("Sales Bridge");
    expect(texts).toContain("Start");
    expect(texts).toContain("Total");
    expect(texts).toContain("Amount");
    expect(texts).toContain("100");
    expect(texts).toContain("-40");
    expect(texts).toContain("130");
  });

  it("stays opaque for unsupported chartEx layouts and invalid structure", () => {
    expect(parseNativeChartEx(chartExXml({ layoutId: "clusteredArea" }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout",
    });
    expect(parseNativeChartEx(chartExXml({ order: "chart-first" }))).toEqual({
      kind: "opaque",
      reason: "invalid-chartex-section-order",
    });
    expect(parseNativeChartEx(chartExXml({ subtotals: [8] }))).toEqual({
      kind: "opaque",
      reason: "invalid-chartex-subtotal-index",
    });
    expect(parseNativeChartEx(chartExXml({ seriesCount: 2 }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-multiple-series",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          '<cx:numDim type="val">',
          '<cx:numDim type="size">',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-data-dimension",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          "<cx:plotAreaRegion>",
          "<cx:plotAreaRegion><cx:plotSurface/>",
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-plot-surface",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          '<cx:dataLabels pos="outEnd">',
          '<cx:dataLabels pos="outEnd"><cx:dataLabel idx="0"/>',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-data-label-overrides",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          "<cx:chartData><cx:externalData",
          '<cx:externalData r:id="rIdWorkbook"/><cx:chartData><cx:externalData',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "invalid-chartex-external-data-placement",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          '<cx:dataId val="0"/>',
          '<cx:valueColors><cx:minColor><a:srgbClr val="FF0000"/></cx:minColor></cx:valueColors><cx:dataId val="0"/>',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-series-styling",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          '<cx:dataId val="0"/>',
          '<cx:valueColorPositions count="2"/><cx:dataId val="0"/>',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-series-styling",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          '<cx:dataId val="0"/>',
          '<cx:dataPt idx="0"><cx:spPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></cx:spPr></cx:dataPt><cx:dataId val="0"/>',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-series-styling",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          "<cx:subtotals>",
          '<cx:visibility connectorLines="1"/><cx:subtotals>',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-connector-lines",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          "<cx:subtotals>",
          '<cx:visibility connectorLines="0"/><cx:subtotals>',
        ),
      ).kind,
    ).toBe("projected");
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          "<cx:subtotals>",
          '<cx:statistics quartileMethod="inclusive"/><cx:subtotals>',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    expect(
      parseNativeChartEx(
        chartExXml().replace(
          'seriesName="0" categoryName="0"',
          'seriesName="1" categoryName="0"',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-data-label-content",
    });
    expect(
      parseNativeChartEx(chartExXml().replace('pos="outEnd"', 'pos="bestFit"')),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-data-label-position",
    });
    expect(
      parseNativeChartEx(
        `<cx:chartSpace xmlns:cx="${CX}"><cx:chartData><cx:data id="0"/></cx:chartData><cx:dashboard/></cx:chartSpace>`,
      ),
    ).toEqual({ kind: "opaque", reason: "unsupported-chartex-dashboard" });
    expect(
      parseNativeChartEx(
        `<c:chartSpace xmlns:c="${C}"><c:chart/></c:chartSpace>`,
      ),
    ).toEqual({ kind: "opaque", reason: "not-chartex-space" });
  });

  it("refuses authoring a waterfall chart", () => {
    const parsed = parseNativeChartEx(chartExXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(() => serializeNativeChartXml(parsed.chart)).toThrow(
      "waterfall-chart-is-not-authorable",
    );
  });
});

describe("OX-021 W chartEx funnel projection", () => {
  it("projects funnel data, category axis and labels", () => {
    const parsed = parseNativeChartEx(funnelXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const model = parsed.chart;
    expect(model).toMatchObject({
      kind: "funnelChart",
      title: "Conversion Funnel",
      externalDataRelationshipId: "rIdWorkbook",
      numberFormat: "#,##0",
      dataLabels: { showValue: true, position: "ctr", formatCode: "#,##0" },
      axisIds: ["1"],
      style: {
        areaFill: "#FFFFFF",
        title: { visible: true, text: "Conversion Funnel" },
        axes: { category: { visible: true } },
      },
    });
    expect(model.waterfall).toBeUndefined();
    expect(model.valueAxisScale).toBeUndefined();
    expect(model.series).toHaveLength(1);
    expect(model.series[0]).toMatchObject({
      index: 0,
      order: 0,
      name: "Stages",
      values: {
        count: 5,
        formatCode: "#,##0",
        points: funnelValues.map((value, index) => ({ index, value })),
      },
    });
    expect(
      model.series[0]!.categories?.points.map((point) => point.value),
    ).toEqual(funnelCategories);
  });

  it("lays out centered horizontal bars in source row order", () => {
    const parsed = parseNativeChartEx(funnelXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const plot = { x: 80, y: 20, width: 320, height: 250 };
    const layout = layoutNativeChart(parsed.chart, 480, 300, plot);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const chartScene = layout.scene;
    expect(chartScene.orientation).toBe("horizontal");
    expect(chartScene.ticks).toEqual([]);
    expect(chartScene.categories.map((item) => item.text)).toEqual(
      funnelCategories,
    );
    expect(chartScene.categories.map((item) => item.position)).toEqual([
      45, 95, 145, 195, 245,
    ]);
    const rects = chartScene.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    );
    expect(rects).toHaveLength(5);
    const widths = [320, 256, 192, 64, 16];
    rects.forEach((rect, index) => {
      expect(rect.point).toBe(index);
      expect(rect.box.width).toBeCloseTo(widths[index]!, 4);
      expect(rect.box.x).toBeCloseTo(240 - widths[index]! / 2, 4);
      expect(rect.box.height).toBeCloseTo(43, 4);
      expect(rect.box.y).toBeCloseTo(45 + index * 50 - 21.5, 4);
    });
    expect(chartScene.dataLabels.map((label) => label.value)).toEqual(
      funnelValues,
    );
    expect(chartScene.dataLabels.map((label) => label.position)).toEqual(
      Array(5).fill("ctr"),
    );
    expect(chartScene.dataLabels.every((label) => label.inside)).toBe(true);
  });

  it("paints category labels, title and centered value labels", () => {
    const parsed = parseNativeChartEx(funnelXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(parsed.chart, 520, 340, { measure });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const texts = decorated.scene.textRuns.map((run) => run.text);
    expect(texts).toContain("Conversion Funnel");
    expect(texts).toContain("Visitors");
    expect(texts).toContain("Customers");
    expect(texts).toContain("500");
    expect(texts).toContain("25");
  });

  it("keeps invalid funnel structures and negative values unsupported", () => {
    expect(parseNativeChartEx(funnelXml({ valueAxis: true }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-funnel-value-axis",
    });
    expect(
      parseNativeChartEx(
        funnelXml({ layoutPr: "<cx:layoutPr><cx:subtotals/></cx:layoutPr>" }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    const negative = parseNativeChartEx(funnelXml({ values: [50, -10, 20] }));
    if (negative.kind !== "projected") throw Error(negative.reason);
    expect(layoutNativeChart(negative.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "funnel-negative-value",
    });
    const zero = parseNativeChartEx(funnelXml({ values: [0, 0, 0] }));
    if (zero.kind !== "projected") throw Error(zero.reason);
    expect(layoutNativeChart(zero.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "empty-funnel-data",
    });
  });

  it("refuses authoring, data edits and opaque transfer for funnels", () => {
    const parsed = parseNativeChartEx(funnelXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(() => serializeNativeChartXml(parsed.chart)).toThrow(
      "funnel-chart-is-not-authorable",
    );
    const source = chartExSource(funnelXml());
    const results = resolveNativeCharts(source);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      kind: "projected",
      object: {
        chartPath: "word/charts/chartEx1.xml",
        chart: { kind: "funnelChart" },
      },
    });
    const run = chartExRun(source);
    expect(inspectNativeChartDataSourceSupport(source, run)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(planNativeChartDataEdit(source, run, parsed.chart)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(
      planNativeChartResize(source, run, {
        center: { x: 250, y: 150 },
        width: 400,
        height: 300,
        rotationDeg: 0,
      }).kind,
    ).toBe("unsupported");
    expect(
      planNativeChartAnchor(source, run, {
        horizontal: "column",
        vertical: "paragraph",
        x: 0,
        y: 0,
        wrap: "front",
        relativeHeight: 0,
        distances: { top: 0, right: 0, bottom: 0, left: 0 },
        locked: false,
        allowOverlap: true,
      }).kind,
    ).toBe("unsupported");
    expect(() =>
      captureOpaqueTransferManifest(source, source.opaqueObjects![0]!),
    ).toThrow(/Opaque transfer rejected/);
  });
});

describe("OX-021 W chartEx histogram projection", () => {
  it("projects histogram data, binning metadata, axes and labels", () => {
    const parsed = parseNativeChartEx(histogramXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const model = parsed.chart;
    expect(model).toMatchObject({
      kind: "histogramChart",
      title: "Distribution",
      externalDataRelationshipId: "rIdWorkbook",
      numberFormat: "#,##0",
      dataLabels: { showValue: true, formatCode: "0" },
      axisIds: ["0", "1"],
      histogram: { intervalClosed: "r", binCount: 4 },
      style: {
        areaFill: "#FFFFFF",
        title: { visible: true, text: "Distribution" },
        axes: {
          category: { visible: true },
          value: { visible: true },
          gridlines: { visible: true },
        },
      },
    });
    expect(model.waterfall).toBeUndefined();
    expect(model.valueAxisScale).toBeUndefined();
    expect(model.series).toHaveLength(1);
    expect(model.series[0]).toMatchObject({
      index: 0,
      order: 0,
      name: "Values",
      values: {
        count: 8,
        formatCode: "General",
        points: histogramValues.map((value, index) => ({ index, value })),
      },
    });
    expect(model.series[0]!.categories).toBeUndefined();
  });

  it("lays out bin counts as contiguous columns with interval labels", () => {
    const parsed = parseNativeChartEx(histogramXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const plot = { x: 80, y: 20, width: 320, height: 250 };
    const layout = layoutNativeChart(parsed.chart, 480, 300, plot);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const chartScene = layout.scene;
    expect(chartScene.orientation).toBe("vertical");
    expect(chartScene.categories.map((item) => item.text)).toEqual([
      "[10, 27.5]",
      "(27.5, 45]",
      "(45, 62.5]",
      "(62.5, 80]",
    ]);
    expect(chartScene.categories.map((item) => item.position)).toEqual([
      120, 200, 280, 360,
    ]);
    const rects = chartScene.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    );
    expect(rects).toHaveLength(4);
    rects.forEach((rect, index) => {
      expect(rect.point).toBe(index);
      expect(rect.box.x).toBeCloseTo(80 + index * 80, 4);
      expect(rect.box.y).toBeCloseTo(20, 4);
      expect(rect.box.width).toBeCloseTo(80, 4);
      expect(rect.box.height).toBeCloseTo(250, 4);
    });
    expect(chartScene.dataLabels.map((label) => label.value)).toEqual([
      2, 2, 2, 2,
    ]);
    expect(chartScene.dataLabels.map((label) => label.position)).toEqual([
      "t",
      "t",
      "t",
      "t",
    ]);
    expect(chartScene.ticks.map((tick) => tick.value)).toEqual([
      0, 0.5, 1, 1.5, 2,
    ]);
  });

  it("applies binSize, cutoff bins and right/left closed intervals", () => {
    const values = [5, 10, 15, 20, 25, 30, 35];
    const right = parseNativeChartEx(
      histogramXml({
        values,
        binning:
          '<cx:binning intervalClosed="r" underflow="10" overflow="30"><cx:binSize val="10"/></cx:binning>',
      }),
    );
    if (right.kind !== "projected") throw Error(right.reason);
    expect(right.chart.histogram).toEqual({
      intervalClosed: "r",
      underflow: 10,
      overflow: 30,
      binSize: 10,
    });
    const rightLayout = layoutNativeChart(right.chart, 480, 300);
    if (rightLayout.kind !== "scene") throw Error(rightLayout.reason);
    expect(rightLayout.scene.categories.map((item) => item.text)).toEqual([
      "≤ 10",
      "(10, 20]",
      "(20, 30]",
      "> 30",
    ]);
    expect(rightLayout.scene.dataLabels.map((label) => label.value)).toEqual([
      2, 2, 2, 1,
    ]);

    const left = parseNativeChartEx(
      histogramXml({
        values,
        binning:
          '<cx:binning intervalClosed="l" underflow="10" overflow="30"><cx:binSize val="10"/></cx:binning>',
      }),
    );
    if (left.kind !== "projected") throw Error(left.reason);
    const leftLayout = layoutNativeChart(left.chart, 480, 300);
    if (leftLayout.kind !== "scene") throw Error(leftLayout.reason);
    expect(leftLayout.scene.categories.map((item) => item.text)).toEqual([
      "< 10",
      "[10, 20)",
      "[20, 30)",
      "≥ 30",
    ]);
    expect(leftLayout.scene.dataLabels.map((label) => label.value)).toEqual([
      1, 2, 2, 2,
    ]);
  });

  it("closes the last left-closed bin at the maximum value", () => {
    const parsed = parseNativeChartEx(
      histogramXml({
        values: [10, 20, 30, 40],
        binning:
          '<cx:binning intervalClosed="l"><cx:binCount val="2"/></cx:binning>',
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    expect(layout.scene.categories.map((item) => item.text)).toEqual([
      "[10, 25)",
      "[25, 40]",
    ]);
    expect(layout.scene.dataLabels.map((label) => label.value)).toEqual([2, 2]);
  });

  it("uses Scott's rule for automatic binning and ignores auto cutoffs", () => {
    const parsed = parseNativeChartEx(
      histogramXml({
        values: [10, 20, 30, 40],
        binning:
          '<cx:binning intervalClosed="r" underflow="auto" overflow="auto"/>',
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.histogram).toEqual({ intervalClosed: "r" });
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    expect(layout.scene.categories.map((item) => item.text)).toEqual([
      "[10, 38]",
      "(38, 66]",
    ]);
    expect(layout.scene.dataLabels.map((label) => label.value)).toEqual([3, 1]);
  });

  it("skips empty points, paints text and rejects constant or empty data", () => {
    const sparse = parseNativeChartEx(
      histogramXml({ values: [10, null, 20, 30, 40] }),
    );
    if (sparse.kind !== "projected") throw Error(sparse.reason);
    const sparseLayout = layoutNativeChart(sparse.chart, 480, 300);
    if (sparseLayout.kind !== "scene") throw Error(sparseLayout.reason);
    expect(
      sparseLayout.scene.dataLabels.reduce(
        (sum, label) => sum + label.value,
        0,
      ),
    ).toBe(4);

    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(sparse.chart, 640, 360, { measure });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const texts = decorated.scene.textRuns.map((run) => run.text);
    expect(texts).toContain("Distribution");
    expect(texts).toContain("[10, 17.5]");

    const constant = parseNativeChartEx(histogramXml({ values: [5, 5, 5] }));
    if (constant.kind !== "projected") throw Error(constant.reason);
    expect(layoutNativeChart(constant.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "constant-histogram-data",
    });

    const empty = parseNativeChartEx(histogramXml({ values: [] }));
    if (empty.kind !== "projected") throw Error(empty.reason);
    expect(layoutNativeChart(empty.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "empty-histogram-data",
    });

    const tooMany = parseNativeChartEx(
      histogramXml({
        binning:
          '<cx:binning intervalClosed="r"><cx:binCount val="1001"/></cx:binning>',
      }),
    );
    if (tooMany.kind !== "projected") throw Error(tooMany.reason);
    expect(layoutNativeChart(tooMany.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "histogram-too-many-bins",
    });
  });

  it("keeps unsupported binning and invalid histogram structures opaque", () => {
    expect(parseNativeChartEx(histogramXml({ binning: null }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout",
    });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="r"><cx:binCount val="2"/><cx:binSize val="10"/></cx:binning>',
        }),
      ),
    ).toEqual({ kind: "opaque", reason: "invalid-chartex-binning" });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="r"><cx:binCount val="0"/></cx:binning>',
        }),
      ),
    ).toEqual({ kind: "opaque", reason: "invalid-chartex-binning" });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="r"><cx:binSize val="0"/></cx:binning>',
        }),
      ),
    ).toEqual({ kind: "opaque", reason: "invalid-chartex-binning" });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="x"><cx:binCount val="4"/></cx:binning>',
        }),
      ),
    ).toEqual({ kind: "opaque", reason: "invalid-chartex-binning" });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="r" underflow="bogus"><cx:binCount val="4"/></cx:binning>',
        }),
      ),
    ).toEqual({ kind: "opaque", reason: "invalid-chartex-binning" });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="r"><cx:binCount val="4"/><cx:unknown/></cx:binning>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="r" unknown="1"><cx:binCount val="4"/></cx:binning>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    expect(
      parseNativeChartEx(
        histogramXml({
          binning:
            '<cx:binning intervalClosed="r"><cx:binCount val="4"/></cx:binning><cx:visibility connectorLines="0"/>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    expect(parseNativeChartEx(histogramXml({ categories: true }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-histogram-categories",
    });
    expect(parseNativeChartEx(histogramXml({ axis: "category" }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-histogram-axes",
    });
    expect(parseNativeChartEx(histogramXml({ axis: "value" }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-histogram-axes",
    });
    expect(parseNativeChartEx(histogramXml({ axis: "none" }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-histogram-axes",
    });
  });

  it("refuses authoring, data edits and opaque transfer for histograms", () => {
    const parsed = parseNativeChartEx(histogramXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(() => serializeNativeChartXml(parsed.chart)).toThrow(
      "histogram-chart-is-not-authorable",
    );
    const source = chartExSource(histogramXml());
    const results = resolveNativeCharts(source);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      kind: "projected",
      object: {
        chartPath: "word/charts/chartEx1.xml",
        chart: { kind: "histogramChart" },
      },
    });
    const run = chartExRun(source);
    expect(inspectNativeChartDataSourceSupport(source, run)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(planNativeChartDataEdit(source, run, parsed.chart)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(
      planNativeChartResize(source, run, {
        center: { x: 250, y: 150 },
        width: 400,
        height: 300,
        rotationDeg: 0,
      }).kind,
    ).toBe("unsupported");
    expect(
      planNativeChartAnchor(source, run, {
        horizontal: "column",
        vertical: "paragraph",
        x: 0,
        y: 0,
        wrap: "front",
        relativeHeight: 0,
        distances: { top: 0, right: 0, bottom: 0, left: 0 },
        locked: false,
        allowOverlap: true,
      }).kind,
    ).toBe("unsupported");
    expect(() =>
      captureOpaqueTransferManifest(source, source.opaqueObjects![0]!),
    ).toThrow(/Opaque transfer rejected/);
  });
});

describe("OX-021 W chartEx Pareto projection", () => {
  function paretoScene(
    xml: string,
    plot = { x: 80, y: 20, width: 320, height: 250 },
  ) {
    const parsed = parseNativeChartEx(xml);
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const layout = layoutNativeChart(parsed.chart, 480, 300, plot);
    if (layout.kind !== "scene") throw Error(layout.reason);
    return { model: parsed.chart, scene: layout.scene, plot };
  }

  it("projects category aggregation, secondary percent axis and labels", () => {
    const parsed = parseNativeChartEx(paretoXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const model = parsed.chart;
    expect(model).toMatchObject({
      kind: "paretoChart",
      title: "Pareto",
      legendPosition: "b",
      externalDataRelationshipId: "rIdWorkbook",
      dataLabels: { showValue: true, formatCode: "#,##0" },
      pareto: { source: "categories", gapWidth: 0 },
      axisIds: ["0", "1", "2"],
      secondaryAxis: { scale: { min: 0, max: 1 }, numberFormat: "0%" },
      style: {
        areaFill: "#FFFFFF",
        title: { visible: true, text: "Pareto" },
        legend: { visible: true, position: "b" },
        axes: {
          category: { visible: true },
          value: { visible: true },
          gridlines: { visible: true },
        },
      },
    });
    expect(model.histogram).toBeUndefined();
    expect(model.waterfall).toBeUndefined();
    expect(model.numberFormat).toBeUndefined();
    expect(model.series).toHaveLength(1);
    expect(model.series[0]).toMatchObject({
      index: 0,
      order: 0,
      name: "Values",
      values: {
        count: paretoValues.length,
        formatCode: "General",
        points: paretoValues.map((value, index) => ({ index, value })),
      },
    });
    expect(
      model.series[0]!.categories?.points.map((point) => point.value),
    ).toEqual(paretoCategories);
  });

  it("sorts columns largest first and joins cumulative shares on the percent axis", () => {
    const { scene: s, plot } = paretoScene(paretoXml());
    const sortedValues = [30, 18, 12, 9, 7, 3];
    const sortedLabels = [
      "Damaged",
      "Missing",
      "Late",
      "Billing",
      "Wrong item",
      "Other",
    ];
    expect(s.categories.map((item) => item.text)).toEqual(sortedLabels);
    const slot = plot.width / sortedValues.length;
    const centers = sortedValues.map(
      (_, index) => plot.x + (index + 0.5) * slot,
    );
    s.categories.forEach((category, index) => {
      expect(category.index).toBe(index);
      expect(category.position).toBeCloseTo(centers[index]!, 6);
    });
    const rects = s.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    );
    expect(rects).toHaveLength(sortedValues.length);
    rects.forEach((rect, index) => {
      const expectedHeight = (sortedValues[index]! / 30) * plot.height;
      expect(rect.series).toBe(0);
      expect(rect.point).toBe(index);
      expect(rect.box.x).toBeCloseTo(plot.x + index * slot, 6);
      expect(rect.box.width).toBeCloseTo(slot, 6);
      expect(rect.box.height).toBeCloseTo(expectedHeight, 6);
      expect(rect.box.y + rect.box.height).toBeCloseTo(plot.y + plot.height, 6);
    });
    expect(s.dataLabels.map((label) => label.value)).toEqual(sortedValues);
    expect(s.dataLabels.map((label) => label.position)).toEqual(
      Array(sortedValues.length).fill("t"),
    );
    s.dataLabels.forEach((label, index) => {
      expect(label.series).toBe(0);
      expect(label.point).toBe(index);
      expect(label.x).toBeCloseTo(centers[index]!, 6);
    });
    expect(s.secondaryTicks?.map((tick) => tick.value)).toEqual([
      0, 0.25, 0.5, 0.75, 1,
    ]);
    expect(s.legend).toEqual([{ series: 0, text: "Values" }]);
    expect(s.primitives.some((primitive) => primitive.kind === "marker")).toBe(
      false,
    );
    const lines = s.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "line" }> =>
        primitive.kind === "line",
    );
    expect(lines).toHaveLength(sortedValues.length - 1);
    const total = sortedValues.reduce((sum, value) => sum + value, 0);
    const shareY = (share: number): number =>
      plot.y + (1 - share) * plot.height;
    const shares: number[] = [];
    let running = 0;
    for (const value of sortedValues) {
      running += value;
      shares.push(running / total);
    }
    for (let index = 1; index < sortedValues.length; index += 1) {
      const line = lines[index - 1]!;
      expect(line.series).toBe(1);
      expect(line.from.x).toBeCloseTo(centers[index - 1]!, 6);
      expect(line.from.y).toBeCloseTo(shareY(shares[index - 1]!), 6);
      expect(line.to.x).toBeCloseTo(centers[index]!, 6);
      expect(line.to.y).toBeCloseTo(shareY(shares[index]!), 6);
    }
  });

  it("aggregates duplicate categories stably, omits negatives and zero columns", () => {
    const { scene: s } = paretoScene(
      paretoXml({
        categories: ["A", "B", "C", "B", "D", "E", "E"],
        values: [6, 5, 0, -2, 4, -3, 1],
      }),
    );
    expect(s.categories.map((item) => item.text)).toEqual(["A", "D", "B", "C"]);
    const rects = s.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    );
    expect(rects).toHaveLength(3);
    expect(rects.map((rect) => rect.point)).toEqual([0, 1, 2]);
    expect(s.dataLabels.map((label) => label.value)).toEqual([6, 4, 3, 0]);
    const lines = s.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "line" }> =>
        primitive.kind === "line",
    );
    expect(lines).toHaveLength(3);
    expect(lines[2]!.from.y).toBeCloseTo(lines[2]!.to.y, 6);
  });

  it("bins values for Pareto columns and orders the bins by count", () => {
    const parsed = parseNativeChartEx(
      paretoXml({
        categories: null,
        values: [1, 2, 9, 10],
        layoutPr:
          '<cx:binning intervalClosed="r"><cx:binSize val="3"/></cx:binning>',
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.pareto).toEqual({ source: "bins", gapWidth: 0 });
    expect(parsed.chart.histogram).toEqual({
      intervalClosed: "r",
      binSize: 3,
    });
    const plot = { x: 80, y: 20, width: 320, height: 250 };
    const layout = layoutNativeChart(parsed.chart, 480, 300, plot);
    if (layout.kind !== "scene") throw Error(layout.reason);
    const s = layout.scene;
    expect(s.categories.map((item) => item.text)).toEqual([
      "[1, 4]",
      "(7, 10]",
      "(4, 7]",
    ]);
    const rects = s.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    );
    expect(rects.map((rect) => rect.point)).toEqual([0, 1]);
    expect(rects.every((rect) => rect.box.height > 0)).toBe(true);
    expect(s.dataLabels.map((label) => label.value)).toEqual([2, 2, 0]);
    const lines = s.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "line" }> =>
        primitive.kind === "line",
    );
    expect(lines).toHaveLength(2);
    expect(lines[1]!.from.y).toBeCloseTo(lines[1]!.to.y, 6);
  });

  it("falls back to automatic binning when layoutPr and categories are absent", () => {
    const parsed = parseNativeChartEx(
      paretoXml({
        categories: null,
        values: [1, 2, 3, 4],
        layoutPr: null,
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.pareto).toEqual({ source: "bins", gapWidth: 0 });
    expect(parsed.chart.histogram).toEqual({ intervalClosed: "r" });
    const layout = layoutNativeChart(parsed.chart, 480, 300);
    if (layout.kind !== "scene") throw Error(layout.reason);
    expect(layout.scene.dataLabels.map((label) => label.value)).toEqual([3, 1]);
  });

  it("uses the default category gap and clamps explicit gap widths", () => {
    const defaultScene = paretoScene(paretoXml({ gap: null }));
    const slot = defaultScene.plot.width / paretoValues.length;
    const defaultRect = defaultScene.scene.primitives.find(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    )!;
    expect(defaultRect.box.width).toBeCloseTo(slot / (4 / 3), 6);
    const wide = paretoScene(paretoXml({ gap: "9" }));
    const wideRect = wide.scene.primitives.find(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    )!;
    expect(wideRect.box.width).toBeCloseTo(slot / 6, 6);
    const tight = paretoScene(paretoXml({ gap: "-2" }));
    const tightRect = tight.scene.primitives.find(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    )!;
    expect(tightRect.box.width).toBeCloseTo(slot, 6);
  });

  it("parses the Pareto line stroke and falls back to the next palette slot", async () => {
    const { resolveChartStyle } =
      await import("@/ooxml/word/nativeChartPreviewStyle.js");
    const parsed = parseNativeChartEx(
      paretoXml({
        lineSpPr:
          '<cx:spPr><a:ln><a:solidFill><a:srgbClr val="112233"/></a:solidFill></a:ln></cx:spPr>',
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(parsed.chart.pareto).toEqual({
      source: "categories",
      gapWidth: 0,
      lineColor: "#112233",
    });
    expect(resolveChartStyle(undefined, parsed.chart).seriesColors).toEqual([
      "#4472c4",
      "#112233",
    ]);
    const defaultStyle = resolveChartStyle(undefined, {
      ...parsed.chart,
      pareto: { source: "categories" },
    });
    expect(defaultStyle.seriesColors).toEqual(["#4472c4", "#ed7d31"]);
  });

  it("honours custom secondary axis formats and hides a hidden percent axis", () => {
    const custom = parseNativeChartEx(
      paretoXml({
        percentAxis:
          '<cx:axis id="2"><cx:valScaling min="0" max="1" majorUnit="0.5"/><cx:units unit="percentage"/><cx:tickLabels/><cx:numFmt formatCode="0.0%" sourceLinked="0"/></cx:axis>',
      }),
    );
    if (custom.kind !== "projected") throw Error(custom.reason);
    expect(custom.chart.secondaryAxis).toEqual({
      scale: { min: 0, max: 1, majorUnit: 0.5 },
      numberFormat: "0.0%",
    });
    const customLayout = layoutNativeChart(custom.chart, 520, 340);
    if (customLayout.kind !== "scene") throw Error(customLayout.reason);
    expect(
      customLayout.scene.secondaryTicks?.map((tick) => tick.value),
    ).toEqual([0, 0.5, 1]);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decoratedCustom = layoutDecoratedChart(custom.chart, 520, 340, {
      measure,
    });
    if (decoratedCustom.kind !== "scene") throw Error(decoratedCustom.reason);
    const customTexts = decoratedCustom.scene.textRuns.map((run) => run.text);
    expect(customTexts).toContain("0.0%");
    expect(customTexts).toContain("50.0%");
    expect(customTexts).toContain("100.0%");

    const hidden = parseNativeChartEx(
      paretoXml({
        percentAxis:
          '<cx:axis id="2" hidden="1"><cx:valScaling min="0" max="1"/><cx:units unit="percentage"/><cx:tickLabels/></cx:axis>',
      }),
    );
    if (hidden.kind !== "projected") throw Error(hidden.reason);
    expect(hidden.chart.secondaryAxis).toEqual({
      scale: { min: 0, max: 1 },
      numberFormat: "0%",
      visible: false,
    });
    const hiddenLayout = layoutNativeChart(hidden.chart, 520, 340);
    if (hiddenLayout.kind !== "scene") throw Error(hiddenLayout.reason);
    expect(hiddenLayout.scene.secondaryTicks).toBeUndefined();
    expect(
      hiddenLayout.scene.primitives.filter(
        (primitive) => primitive.kind === "line",
      ),
    ).toHaveLength(paretoValues.length - 1);
    const decoratedHidden = layoutDecoratedChart(hidden.chart, 520, 340, {
      measure,
    });
    if (decoratedHidden.kind !== "scene") throw Error(decoratedHidden.reason);
    const hiddenTexts = decoratedHidden.scene.textRuns.map((run) => run.text);
    expect(hiddenTexts).not.toContain("0%");
    expect(hiddenTexts).not.toContain("100%");
  });

  it("paints sorted category labels, percent ticks right of the plot and the columns legend once", () => {
    const parsed = parseNativeChartEx(paretoXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const measure = (text: string) => ({
      width: text.length * 6,
      ascent: 9,
      descent: 3,
    });
    const decorated = layoutDecoratedChart(parsed.chart, 640, 400, {
      measure,
    });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const s = decorated.scene;
    const categoryRuns = s.textRuns
      .filter((run) => run.role === "category")
      .map((run) => run.text);
    expect(categoryRuns).toEqual([
      "Damaged",
      "Missing",
      "Late",
      "Billing",
      "Wrong item",
      "Other",
    ]);
    const percentTicks = s.textRuns.filter(
      (run) => run.role === "tick" && run.text.endsWith("%"),
    );
    expect(percentTicks.map((run) => run.text)).toEqual([
      "0%",
      "25%",
      "50%",
      "75%",
      "100%",
    ]);
    const zero = percentTicks.find((run) => run.text === "0%")!;
    const full = percentTicks.find((run) => run.text === "100%")!;
    expect(full.box.x).toBeCloseTo(zero.box.x, 6);
    const rects = s.primitives.filter(
      (primitive): primitive is Extract<typeof primitive, { kind: "rect" }> =>
        primitive.kind === "rect",
    );
    const lastRect = rects[rects.length - 1]!;
    expect(zero.box.x).toBeGreaterThan(lastRect.box.x + lastRect.box.width);
    expect(s.legendKeys).toEqual([expect.objectContaining({ series: 0 })]);
    expect(s.textRuns.filter((run) => run.text === "Values")).toHaveLength(1);
    const labelTexts = s.textRuns
      .filter((run) => run.role === "dataLabel")
      .map((run) => run.text);
    expect(labelTexts).toEqual(["30", "18", "12", "9", "7", "3"]);
  });

  it("keeps unsupported structures and invalid Pareto inputs opaque", () => {
    expect(parseNativeChartEx(paretoXml({ lineOwner: "1" }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-owner",
    });
    expect(parseNativeChartEx(paretoXml({ lineOwner: "bad" }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-owner",
    });
    expect(
      parseNativeChartEx(
        paretoXml({
          lineExtra: "<cx:tx><cx:txData><cx:v>Line</cx:v></cx:txData></cx:tx>",
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-line-series",
    });
    expect(
      parseNativeChartEx(
        paretoXml({
          lineExtra: '<cx:dataPt idx="0"><cx:spPr/></cx:dataPt>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-series-styling",
    });
    expect(
      parseNativeChartEx(paretoXml({ percentAxis: null, lineAxisIds: ["1"] })),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-axes",
    });
    expect(
      parseNativeChartEx(
        paretoXml({
          extraAxis:
            '<cx:axis id="3"><cx:valScaling/><cx:tickLabels/></cx:axis>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-axes",
    });
    expect(parseNativeChartEx(paretoXml({ lineAxisIds: ["1", "2"] }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-line-axis",
    });
    expect(parseNativeChartEx(paretoXml({ lineAxisIds: ["9"] }))).toEqual({
      kind: "opaque",
      reason: "unknown-chartex-axis-id",
    });
    expect(
      parseNativeChartEx(
        paretoXml({
          percentAxis:
            '<cx:axis id="2"><cx:valScaling min="0" max="1"/><cx:units unit="count"/><cx:tickLabels/></cx:axis>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-axis",
    });
    expect(
      parseNativeChartEx(
        paretoXml({
          layoutPr: '<cx:aggregation/><cx:binning intervalClosed="r"/>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    expect(
      parseNativeChartEx(
        paretoXml({ layoutPr: "<cx:aggregation><cx:x/></cx:aggregation>" }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    expect(
      parseNativeChartEx(
        paretoXml({
          extraSeries:
            '<cx:series layoutId="paretoLine"><cx:axisId>2</cx:axisId></cx:series>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-multiple-series",
    });
    expect(parseNativeChartEx(paretoXml({ line: false }))).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout",
    });
    expect(
      parseNativeChartEx(
        paretoXml({ categories: null, layoutPr: "<cx:aggregation/>" }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-pareto-categories",
    });
  });

  it("refuses empty, all-negative and constant binned Pareto layouts", () => {
    const negative = parseNativeChartEx(
      paretoXml({ categories: ["A", "B"], values: [-1, -2] }),
    );
    if (negative.kind !== "projected") throw Error(negative.reason);
    expect(layoutNativeChart(negative.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "empty-pareto-data",
    });
    const zero = parseNativeChartEx(
      paretoXml({ categories: ["A", "B"], values: [0, 0] }),
    );
    if (zero.kind !== "projected") throw Error(zero.reason);
    expect(layoutNativeChart(zero.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "empty-pareto-data",
    });
    const constant = parseNativeChartEx(
      paretoXml({
        categories: null,
        values: [5, 5, 5],
        layoutPr: '<cx:binning intervalClosed="r"/>',
      }),
    );
    if (constant.kind !== "projected") throw Error(constant.reason);
    expect(layoutNativeChart(constant.chart, 480, 300)).toEqual({
      kind: "unsupported",
      reason: "constant-histogram-data",
    });
  });

  it("refuses authoring, data edits and opaque transfer for Pareto charts", () => {
    const parsed = parseNativeChartEx(paretoXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(() => serializeNativeChartXml(parsed.chart)).toThrow(
      "pareto-chart-is-not-authorable",
    );
    const source = chartExSource(paretoXml());
    const results = resolveNativeCharts(source);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      kind: "projected",
      object: {
        chartPath: "word/charts/chartEx1.xml",
        chart: { kind: "paretoChart" },
      },
    });
    const run = chartExRun(source);
    expect(inspectNativeChartDataSourceSupport(source, run)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(planNativeChartDataEdit(source, run, parsed.chart)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(
      planNativeChartResize(source, run, {
        center: { x: 250, y: 150 },
        width: 400,
        height: 300,
        rotationDeg: 0,
      }).kind,
    ).toBe("unsupported");
    expect(
      planNativeChartAnchor(source, run, {
        horizontal: "column",
        vertical: "paragraph",
        x: 0,
        y: 0,
        wrap: "front",
        relativeHeight: 0,
        distances: { top: 0, right: 0, bottom: 0, left: 0 },
        locked: false,
        allowOverlap: true,
      }).kind,
    ).toBe("unsupported");
    expect(() =>
      captureOpaqueTransferManifest(source, source.opaqueObjects![0]!),
    ).toThrow(/Opaque transfer rejected/);
  });
});

type BoxPair = readonly [string | null, number | null];

const BOX_METHOD_DATA: readonly BoxPair[] = [
  ["Six", 2],
  ["Six", 4],
  ["Six", 7],
  ["Six", 11],
  ["Six", 16],
  ["Six", 22],
  ["Eight", 1],
  ["Eight", 3],
  ["Eight", 6],
  ["Eight", 10],
  ["Eight", 15],
  ["Eight", 21],
  ["Eight", 28],
  ["Eight", 36],
  ["Seven", 5],
  ["Seven", 6],
  ["Seven", 9],
  ["Seven", 13],
  ["Seven", 18],
  ["Seven", 24],
  ["Seven", 31],
];

const BOX_OUTLIER_DATA: readonly BoxPair[] = [
  ["North", -40],
  ["North", 10],
  ["North", 12],
  ["North", 13],
  ["North", 14],
  ["North", 15],
  ["North", 16],
  ["North", 17],
  ["North", 18],
  ["North", 60],
  ["North", 75],
  ["West", 15],
  ["West", 18],
  ["West", 20],
  ["West", 22],
  ["West", 24],
  ["West", 26],
];

function boxPairs(
  groups: readonly (readonly [string, readonly number[]])[],
): BoxPair[] {
  return groups.flatMap(([category, values]) =>
    values.map((value): BoxPair => [category, value]),
  );
}

const BOX_TEAMS: readonly (readonly BoxPair[])[] = [
  boxPairs([
    ["Q1", [12, 15, 18, 20, 22]],
    ["Q2", [14, 16, 19, 21, 24]],
  ]),
  boxPairs([
    ["Q1", [8, 11, 13, 16, 18]],
    ["Q2", [9, 10, 14, 15, 19]],
  ]),
  boxPairs([
    ["Q1", [16, 18, 21, 23, 25]],
    ["Q2", [2, 19, 22, 24, 27]],
  ]),
];

function boxWhiskerXml(
  options: {
    series?: readonly (readonly BoxPair[])[];
    method?: "exclusive" | "inclusive";
    meanLine?: boolean;
    meanMarker?: boolean;
    inner?: boolean;
    outliers?: boolean;
    gap?: number | string | null;
    legend?: boolean;
    title?: string | null;
    labels?: string | false;
    seriesSpPr?: string | ((index: number) => string);
    ptCount?: number;
    valueFormatCode?: string;
    valueAxisNumFmt?: string;
    formatIdx?: readonly number[];
    categories?: boolean;
    categoryAxis?: boolean;
    valueAxis?: boolean;
    layoutPr?: string | ((index: number) => string);
    seriesExtra?: string | ((index: number) => string);
    extraAxes?: string;
  } = {},
): string {
  const series = options.series ?? [BOX_METHOD_DATA];
  const valueFormat = options.valueFormatCode ?? "General";
  const points = (items: readonly (string | number | null)[]) =>
    items
      .map((item, index) =>
        item === null
          ? `<cx:pt idx="${index}"></cx:pt>`
          : `<cx:pt idx="${index}">${item}</cx:pt>`,
      )
      .join("");
  const data = series
    .map((list, index) => {
      const count =
        index === 0 && options.ptCount !== undefined
          ? options.ptCount
          : list.length;
      const categories =
        options.categories === false
          ? ""
          : `<cx:strDim type="cat"><cx:lvl ptCount="${count}">${points(list.map(([category]) => category))}</cx:lvl></cx:strDim>`;
      const values = `<cx:numDim type="val"><cx:lvl ptCount="${count}" formatCode="${valueFormat}">${points(list.map(([, value]) => value))}</cx:lvl></cx:numDim>`;
      return `<cx:data id="${index}">${categories}${values}</cx:data>`;
    })
    .join("");
  const flag = (value: boolean | undefined, fallback: boolean): string =>
    (value ?? fallback) ? "1" : "0";
  const spPr = (index: number): string => {
    const value = options.seriesSpPr;
    return typeof value === "function" ? value(index) : (value ?? "");
  };
  const layoutPr = (index: number): string => {
    const value = options.layoutPr;
    if (typeof value === "string") return value;
    if (typeof value === "function") return value(index);
    return (
      "<cx:layoutPr>" +
      `<cx:visibility meanLine="${flag(options.meanLine, false)}" ` +
      `meanMarker="${flag(options.meanMarker, true)}" ` +
      `nonoutliers="${flag(options.inner, false)}" ` +
      `outliers="${flag(options.outliers, true)}"/>` +
      `<cx:statistics quartileMethod="${options.method ?? "exclusive"}"/>` +
      "</cx:layoutPr>"
    );
  };
  const labels =
    options.labels === undefined || options.labels === false
      ? ""
      : options.labels;
  const seriesXml = series
    .map((_, index) => {
      const extra =
        typeof options.seriesExtra === "function"
          ? options.seriesExtra(index)
          : (options.seriesExtra ?? "");
      const format =
        options.formatIdx === undefined
          ? ""
          : ` formatIdx="${options.formatIdx[index] ?? index}"`;
      return (
        `<cx:series layoutId="boxWhisker"${format}>` +
        `<cx:tx><cx:txData><cx:v>Team ${index + 1}</cx:v></cx:txData></cx:tx>` +
        spPr(index) +
        labels +
        `<cx:dataId val="${index}"/>` +
        layoutPr(index) +
        extra +
        "</cx:series>"
      );
    })
    .join("");
  const gapAttr =
    options.gap === undefined || options.gap === null
      ? ""
      : ` gapWidth="${options.gap}"`;
  const categoryAxis =
    options.categoryAxis === false
      ? ""
      : `<cx:axis id="0"><cx:catScaling${gapAttr}/><cx:tickLabels/></cx:axis>`;
  const valueAxis =
    options.valueAxis === false
      ? ""
      : "<cx:axis id=\"1\"><cx:valScaling/><cx:majorGridlines/><cx:tickLabels/>" +
        (options.valueAxisNumFmt
          ? `<cx:numFmt formatCode="${options.valueAxisNumFmt}" sourceLinked="0"/>`
          : "") +
        "</cx:axis>";
  const title =
    options.title === null
      ? ""
      : `<cx:title><cx:tx><cx:txData><cx:v>${options.title ?? "Box Spread"}</cx:v></cx:txData></cx:tx></cx:title>`;
  const legend = options.legend ? '<cx:legend pos="t"/>' : "";
  return (
    `<?xml version="1.0"?><cx:chartSpace xmlns:cx="${CX}" xmlns:a="${A}" xmlns:r="${R}" version="1.0">` +
    `<cx:chartData><cx:externalData r:id="rIdWorkbook"/>${data}</cx:chartData>` +
    `<cx:chart>${title}<cx:plotArea><cx:plotAreaRegion>${seriesXml}</cx:plotAreaRegion>` +
    `${categoryAxis}${valueAxis}${options.extraAxes ?? ""}</cx:plotArea>${legend}</cx:chart>` +
    '<cx:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></cx:spPr>' +
    "</cx:chartSpace>"
  );
}

const BOX_PLOT = { x: 80, y: 20, width: 320, height: 250 };

function boxScene(xml: string, plot = BOX_PLOT) {
  const parsed = parseNativeChartEx(xml);
  if (parsed.kind !== "projected") throw Error(parsed.reason);
  const layout = layoutNativeChart(parsed.chart, 480, 300, plot);
  if (layout.kind !== "scene") throw Error(layout.reason);
  return { model: parsed.chart, scene: layout.scene };
}

describe("OX-021 W chartEx box-and-whisker projection", () => {
  it("projects series, settings, axes and style", () => {
    const parsed = parseNativeChartEx(
      boxWhiskerXml({
        legend: true,
        gap: 0.5,
        method: "inclusive",
        meanLine: true,
        meanMarker: false,
        inner: true,
        outliers: false,
        valueFormatCode: "#,##0",
        valueAxisNumFmt: "#,##0",
      }),
    );
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    const model = parsed.chart;
    expect(model).toMatchObject({
      kind: "boxWhiskerChart",
      title: "Box Spread",
      legendPosition: "t",
      externalDataRelationshipId: "rIdWorkbook",
      numberFormat: "#,##0",
      axisIds: ["0", "1"],
      boxWhisker: { gapWidth: 0.5 },
      style: {
        areaFill: "#FFFFFF",
        title: { visible: true, text: "Box Spread" },
        legend: { visible: true, position: "t" },
        axes: {
          category: { visible: true },
          value: { visible: true },
          gridlines: { visible: true },
        },
      },
    });
    expect(model.dataLabels).toBeUndefined();
    expect(model.series).toHaveLength(1);
    expect(model.series[0]).toMatchObject({
      index: 0,
      order: 0,
      formatIndex: 0,
      name: "Team 1",
      values: { count: 21, formatCode: "#,##0" },
      boxWhisker: {
        quartileMethod: "inclusive",
        meanLine: true,
        meanMarker: false,
        nonoutliers: true,
        outliers: false,
      },
    });
    expect(
      model.series[0]!.categories?.points.map((point) => point.value),
    ).toEqual(BOX_METHOD_DATA.map(([category]) => category));
    expect(
      model.series[0]!.values.points.map((point) => point.value),
    ).toEqual(BOX_METHOD_DATA.map(([, value]) => value));
  });

  it("computes quartiles, whiskers, outliers, inner points and means", () => {
    const six = [2, 4, 7, 11, 16, 22];
    expect(quartileOf(six, 0.25, "exclusive")).toBeCloseTo(3.5, 10);
    expect(quartileOf(six, 0.75, "exclusive")).toBeCloseTo(17.5, 10);
    expect(quartileOf(six, 0.25, "inclusive")).toBeCloseTo(4.75, 10);
    expect(quartileOf(six, 0.75, "inclusive")).toBeCloseTo(14.75, 10);
    expect(quartileOf(six, 0.5, "exclusive")).toBe(9);
    expect(quartileOf(six, 0.5, "inclusive")).toBe(9);
    expect(quartileOf([6, 14], 0.25, "exclusive")).toBe(6);
    expect(quartileOf([6, 14], 0.75, "exclusive")).toBe(14);
    expect(quartileOf([6, 14], 0.25, "inclusive")).toBe(8);
    expect(quartileOf([4, 9, 20], 0.25, "exclusive")).toBe(4);
    expect(quartileOf([4, 9, 20], 0.75, "exclusive")).toBe(20);
    expect(quartileOf([10], 0.25, "exclusive")).toBe(10);
    expect(quartileOf([10], 0.75, "inclusive")).toBe(10);
    expect(quartileOf([], 0.5, "inclusive")).toBeNaN();

    const north = [-40, 10, 12, 13, 14, 15, 16, 17, 18, 60, 75];
    const stats = boxWhiskerStatistics(north, "inclusive")!;
    expect(stats.firstQuartile).toBe(12.5);
    expect(stats.thirdQuartile).toBe(17.5);
    expect(stats.whiskerLow).toBe(10);
    expect(stats.whiskerHigh).toBe(18);
    expect(stats.outliers).toEqual([-40, 60, 75]);
    expect(stats.inner).toEqual([12, 13, 14, 15, 16, 17]);
    expect(boxWhiskerStatistics(north, "exclusive")!.mean).toBeCloseTo(
      210 / 11,
      10,
    );
    expect(boxWhiskerStatistics([10], "exclusive")).toEqual({
      count: 1,
      firstQuartile: 10,
      median: 10,
      thirdQuartile: 10,
      mean: 10,
      whiskerLow: 10,
      whiskerHigh: 10,
      outliers: [],
      inner: [],
    });
    expect(boxWhiskerStatistics([], "exclusive")).toBeNull();
    expect(
      boxWhiskerStatistics(
        [Number.NaN, Number.POSITIVE_INFINITY],
        "exclusive",
      ),
    ).toBeNull();
    const sparse = boxWhiskerStatistics(
      [Number.NaN, 4, 9, 20, Number.NEGATIVE_INFINITY],
      "exclusive",
    )!;
    expect(sparse.count).toBe(3);
    expect(sparse.median).toBe(9);
    const large = Array.from(
      { length: 4096 },
      (_, index) => (index * 7919) % 4096,
    );
    const largeStats = boxWhiskerStatistics(large, "inclusive")!;
    expect(largeStats.count).toBe(4096);
    expect(largeStats.median).toBeCloseTo(2047.5, 10);
    expect(largeStats.whiskerLow).toBe(0);
    expect(largeStats.whiskerHigh).toBe(4095);
  });

  it("groups values by category text in first-seen order across series", () => {
    const groups = boxWhiskerGroups([
      {
        index: 0,
        order: 0,
        categories: {
          points: [
            { index: 0, value: "b" },
            { index: 1, value: "a" },
            { index: 2, value: "b" },
            { index: 3, value: null },
          ],
        },
        values: {
          points: [
            { index: 0, value: 1 },
            { index: 1, value: 2 },
            { index: 2, value: 3 },
            { index: 3, value: 4 },
          ],
        },
      },
      {
        index: 1,
        order: 1,
        categories: {
          points: [
            { index: 0, value: "c" },
            { index: 1, value: "a" },
            { index: 2, value: "__proto__" },
          ],
        },
        values: {
          points: [
            { index: 0, value: 5 },
            { index: 1, value: null },
            { index: 2, value: 6 },
          ],
        },
      },
    ]);
    expect(groups.categories).toEqual(["b", "a", "", "c", "__proto__"]);
    expect(groups.values[0]).toEqual([[1, 3], [2], [4]]);
    expect(groups.values[1]![3]).toEqual([5]);
    expect(groups.values[1]![4]).toEqual([6]);
    expect(groups.values[1]![1]).toBeUndefined();
  });

  it("draws boxes from quartiles with median, whisker caps, stems and mean marks", () => {
    const { model, scene: s } = boxScene(boxWhiskerXml());
    const rects = s.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> => p.kind === "rect",
    );
    expect(rects).toHaveLength(3);
    const y = (value: number): number =>
      BOX_PLOT.y + (1 - value / 36) * BOX_PLOT.height;
    const slot = BOX_PLOT.width / 3;
    const width = slot * 0.75;
    const left = BOX_PLOT.x + slot / 2 - width / 2;
    expect(rects[0]!.point).toBe(0);
    expect(rects[0]!.box.x).toBeCloseTo(left, 6);
    expect(rects[0]!.box.width).toBeCloseTo(width, 6);
    expect(rects[0]!.box.y).toBeCloseTo(y(17.5), 6);
    expect(rects[0]!.box.height).toBeCloseTo(y(3.5) - y(17.5), 6);

    const style = resolveChartStyle(undefined, model);
    const paint = chartPreviewPrimitivePaint(rects[0]!, style);
    expect(paint.fill?.toLowerCase()).toBe("#4472c4");
    expect(paint.stroke?.toLowerCase()).toBe("#365b9d");
    expect(paint.strokeWidth).toBeCloseTo((0.75 * 96) / 72, 10);

    const median = s.primitives.find(
      (p) => p.kind === "line" && p.role === "median" && p.point === 0,
    );
    expect(median?.kind).toBe("line");
    if (median?.kind === "line") {
      expect(median.from.x).toBeCloseTo(left, 6);
      expect(median.to.x).toBeCloseTo(left + width, 6);
      expect(median.from.y).toBeCloseTo(y(9), 6);
    }
    const caps = s.primitives.filter(
      (p) => p.kind === "line" && p.role === "whisker-cap",
    );
    expect(caps).toHaveLength(6);
    const firstCap = caps.find((p) => p.kind === "line" && p.point === 0)!;
    if (firstCap.kind === "line") {
      const center = left + width / 2;
      expect(Math.abs(firstCap.to.x - firstCap.from.x)).toBeCloseTo(
        0.3 * width,
        6,
      );
      expect((firstCap.from.x + firstCap.to.x) / 2).toBeCloseTo(center, 6);
    }
    const stems = s.primitives.filter(
      (p) => p.kind === "line" && p.role === "whisker-stem",
    );
    expect(stems).toHaveLength(6);
    const means = s.primitives.filter(
      (p) => p.kind === "marker" && p.role === "mean",
    );
    expect(means).toHaveLength(3);
    const firstMean = means.find((p) => p.kind === "marker" && p.point === 0);
    expect(firstMean?.kind).toBe("marker");
    if (firstMean?.kind === "marker") {
      expect(firstMean.shape).toBe("x");
      expect(firstMean.radius).toBeCloseTo(4, 10);
      expect(firstMean.center.y).toBeCloseTo(y(62 / 6), 6);
      expect(firstMean.fillColor).toBeNull();
    }
  });

  it("lays out gap width, series spacing and palette slots", () => {
    const auto = boxScene(boxWhiskerXml());
    const autoBoxes = auto.scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    );
    const slot = autoBoxes[1]!.box.x - autoBoxes[0]!.box.x;
    expect(autoBoxes[0]!.box.width).toBeCloseTo(slot * 0.75, 4);
    const half = boxScene(boxWhiskerXml({ gap: 1 }));
    const halfBoxes = half.scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    );
    expect(halfBoxes[0]!.box.width).toBeCloseTo(slot / 2, 4);

    const teams = boxScene(
      boxWhiskerXml({ series: BOX_TEAMS, gap: 1, legend: true }),
    );
    expect(teams.model.series.map((series) => series.formatIndex)).toEqual([
      0, 1, 2,
    ]);
    expect(teams.scene.legend.map((entry) => entry.text)).toEqual([
      "Team 1",
      "Team 2",
      "Team 3",
    ]);
    const boxes = teams.scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    );
    expect(boxes).toHaveLength(6);
    const boxAt = (series: number, point: number) =>
      boxes.find((box) => box.series === series && box.point === point)!;
    const a = boxAt(0, 0);
    const b = boxAt(1, 0);
    const c = boxAt(2, 0);
    const width = a.box.width;
    const halfSlot = BOX_PLOT.width / 2;
    const room = halfSlot / 2;
    expect(width).toBeCloseTo((0.98 * room) / (3 + 0.1 * 2), 6);
    expect(b.box.x - (a.box.x + a.box.width)).toBeCloseTo(0.1 * width, 6);
    expect(c.box.x - (b.box.x + b.box.width)).toBeCloseTo(0.1 * width, 6);
    expect(c.box.x + c.box.width - a.box.x).toBeCloseTo(0.98 * room, 6);
    const style = resolveChartStyle(undefined, teams.model);
    const fills = [a, b, c].map(
      (box) => chartPreviewPrimitivePaint(box, style).fill?.toLowerCase(),
    );
    const strokes = [a, b, c].map(
      (box) => chartPreviewPrimitivePaint(box, style).stroke?.toLowerCase(),
    );
    expect(fills).toEqual(["#4472c4", "#ed7d31", "#a5a5a5"]);
    expect(strokes).toEqual(["#365b9d", "#be6427", "#848484"]);

    const decorated = layoutDecoratedChart(
      teams.model,
      640,
      420,
      {
        measure: (text) => ({
          width: text.length * 6,
          ascent: 9,
          descent: 3,
        }),
        style,
      },
    );
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    expect(decorated.scene.legendKeys).toHaveLength(3);
    decorated.scene.legendKeys.forEach((key, index) => {
      const keyPaint = chartPreviewLegendKeyPaint(key, decorated.scene.style);
      expect(keyPaint.fill?.toLowerCase()).toBe(
        ["#4472c4", "#ed7d31", "#a5a5a5"][index],
      );
      expect(keyPaint.stroke?.toLowerCase()).toBe(
        ["#365b9d", "#be6427", "#848484"][index],
      );
    });

    const swapped = boxScene(
      boxWhiskerXml({
        series: BOX_TEAMS,
        gap: 1,
        formatIdx: [1, 0, 2],
      }),
    );
    expect(swapped.model.series.map((series) => series.index)).toEqual([
      0, 1, 2,
    ]);
    expect(swapped.model.series.map((series) => series.formatIndex)).toEqual([
      1, 0, 2,
    ]);
    const swappedBoxes = swapped.scene.primitives.filter(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    );
    const swappedStyle = resolveChartStyle(undefined, swapped.model);
    const swappedAt = (series: number) =>
      swappedBoxes.find((box) => box.series === series && box.point === 0)!;
    expect(
      chartPreviewPrimitivePaint(swappedAt(0), swappedStyle).fill?.toLowerCase(),
    ).toBe("#ed7d31");
    expect(
      chartPreviewPrimitivePaint(swappedAt(0), swappedStyle).stroke?.toLowerCase(),
    ).toBe("#be6427");
    expect(
      chartPreviewPrimitivePaint(swappedAt(1), swappedStyle).fill?.toLowerCase(),
    ).toBe("#4472c4");
  });

  it("draws right-side value labels for each box mark and formats them per series", () => {
    const labelsXml =
      '<cx:dataLabels pos="r"><cx:numFmt formatCode="0.0" sourceLinked="0"/>' +
      '<cx:visibility value="1" seriesName="0" categoryName="0"/></cx:dataLabels>';
    const { model, scene: s } = boxScene(
      boxWhiskerXml({ labels: labelsXml }),
    );
    expect(s.dataLabels).toHaveLength(18);
    const first = s.dataLabels.filter((label) => label.point === 0);
    expect(first.map((label) => label.value)).toEqual([
      2, 22, 3.5, 9, 17.5, 62 / 6,
    ]);
    const box = s.primitives.find(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.point === 0 && p.role === "box",
    )!;
    const center = box.box.x + box.box.width / 2;
    const cap = 0.3 * box.box.width * 0.5;
    const width = box.box.width;
    const expectedAnchors = [
      center + cap,
      center + cap,
      box.box.x + width,
      box.box.x + width,
      box.box.x + width,
      center + 4,
    ];
    first.forEach((label, index) => {
      expect(label.position).toBe("r");
      expect(label.independent).toBe(true);
      expect(label.formatCode).toBe("0.0");
      expect(label.x).toBeCloseTo(expectedAnchors[index]!, 6);
      expect(label.gap).toBeCloseTo((0.08 * 96) / 72, 10);
      expect(label.maxBottom).toBeCloseTo(
        BOX_PLOT.y + BOX_PLOT.height + (1.1 * 96) / 72,
        6,
      );
    });

    const decorated = layoutDecoratedChart(
      model,
      800,
      400,
      {
        measure: (text) => ({
          width: text.length * 6,
          ascent: 9,
          descent: 3,
        }),
      },
    );
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    const runs = decorated.scene.textRuns.filter(
      (run) => run.role === "dataLabel" && run.series === 0,
    );
    expect(runs).toHaveLength(18);
    const texts = runs.map((run) => run.fullText);
    expect(texts).toContain("2.0");
    expect(texts).toContain("22.0");
    expect(texts).toContain("3.5");
    expect(texts).toContain("9.0");
    expect(texts).toContain("17.5");
    expect(texts).toContain("10.3");
    const low = runs.find((run) => run.fullText === "2.0")!;
    expect(low.box.y + 12).toBeLessThanOrEqual(
      decorated.scene.plot.y +
        decorated.scene.plot.height +
        (1.1 * 96) / 72 +
        1e-6,
    );
    const placedBox = decorated.scene.primitives.find(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.point === 0 && p.role === "box",
    )!;
    const placedCenter = placedBox.box.x + placedBox.box.width / 2;
    const placedCap = 0.3 * placedBox.box.width * 0.5;
    expect(low.box.x).toBeCloseTo(
      placedCenter + placedCap + (0.08 * 96) / 72,
      6,
    );

    const bottomModel = parseNativeChartEx(
      boxWhiskerXml({
        series: [boxPairs([["Low", [0, 10, 20, 30]]])],
        labels: labelsXml,
      }),
    );
    if (bottomModel.kind !== "projected") throw Error(bottomModel.reason);
    const bottomDecorated = layoutDecoratedChart(
      bottomModel.chart,
      620,
      400,
      {
        measure: (text) => ({
          width: text.length * 6,
          ascent: 9,
          descent: 3,
        }),
      },
    );
    if (bottomDecorated.kind !== "scene") throw Error(bottomDecorated.reason);
    const zeroLabel = bottomDecorated.scene.textRuns.find(
      (run) => run.role === "dataLabel" && run.fullText === "0.0",
    )!;
    expect(zeroLabel.box.y).toBeCloseTo(
      bottomDecorated.scene.plot.y +
        bottomDecorated.scene.plot.height +
        (1.1 * 96) / 72 -
        12,
      6,
    );

    const defaultPosition = boxScene(
      boxWhiskerXml({
        labels: '<cx:dataLabels><cx:numFmt formatCode="0.0"/></cx:dataLabels>',
      }),
    );
    expect(defaultPosition.scene.dataLabels).toHaveLength(18);
    expect(
      defaultPosition.scene.dataLabels.every(
        (label) => label.position === "r" && label.independent === true,
      ),
    ).toBe(true);
    const hidden = boxScene(
      boxWhiskerXml({
        labels:
          '<cx:dataLabels pos="r"><cx:visibility value="0"/></cx:dataLabels>',
      }),
    );
    expect(hidden.scene.dataLabels).toEqual([]);
  });

  it("draws outliers and inner points as diamonds, toggles mean marks and lines, and includes hidden points in the scale", () => {
    const shown = boxScene(
      boxWhiskerXml({ series: [BOX_OUTLIER_DATA] }),
    );
    const diamonds = (s: typeof shown.scene) =>
      s.primitives.filter((p) => p.kind === "marker" && p.role === "point");
    const shownPoints = diamonds(shown.scene);
    expect(shownPoints).toHaveLength(3);
    expect(
      shownPoints.map((p) => (p.kind === "marker" ? p.center.y : 0)),
    ).toHaveLength(3);
    for (const point of shownPoints) {
      if (point.kind !== "marker") continue;
      expect(point.shape).toBe("diamond");
      expect(point.radius).toBeCloseTo((3.12 * 96) / 72 / 2, 10);
    }
    const inner = boxScene(
      boxWhiskerXml({ series: [BOX_OUTLIER_DATA], inner: true }),
    );
    expect(diamonds(inner.scene)).toHaveLength(13);
    const hidden = boxScene(
      boxWhiskerXml({
        series: [BOX_OUTLIER_DATA],
        outliers: false,
        inner: true,
      }),
    );
    expect(diamonds(hidden.scene)).toHaveLength(10);
    const boxHeight = (s: typeof shown.scene) => {
      const rect = s.primitives.find(
        (p): p is Extract<typeof p, { kind: "rect" }> =>
          p.kind === "rect" && p.point === 0 && p.role === "box",
      )!;
      return rect.box.height;
    };
    expect(boxHeight(hidden.scene) / boxHeight(shown.scene)).toBeCloseTo(
      115 / 26,
      6,
    );

    const method = boxScene(boxWhiskerXml());
    const noMean = boxScene(boxWhiskerXml({ meanMarker: false }));
    expect(method.scene.primitives.length - noMean.scene.primitives.length).toBe(
      3,
    );
    const firstMark = method.scene.primitives.find(
      (p) =>
        p.kind === "marker" &&
        p.role === "mean" &&
        p.point === 0,
    );
    expect(firstMark?.kind).toBe("marker");
    const lines = (s: typeof method.scene) =>
      s.primitives.filter((p) => p.kind === "line" && p.role === "mean-line");
    expect(lines(method.scene)).toHaveLength(0);
    const meanLine = boxScene(boxWhiskerXml({ meanLine: true }));
    expect(lines(meanLine.scene)).toHaveLength(2);
    const oneCategory = boxScene(
      boxWhiskerXml({
        series: [
          boxPairs([["Only", [1, 2, 3, 4]]]),
        ],
        meanLine: true,
      }),
    );
    expect(lines(oneCategory.scene)).toHaveLength(0);

    const flat = boxScene(
      boxWhiskerXml({
        series: [
          boxPairs([
            ["One", [10]],
            ["Two", [6, 14]],
          ]),
        ],
      }),
    );
    const flatBox = flat.scene.primitives.find(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.point === 0 && p.role === "box",
    )!;
    expect(flatBox.box.height).toBeCloseTo(0, 6);
  });

  it("applies series fill and outline overrides, including no fill", () => {
    const custom = boxScene(
      boxWhiskerXml({
        seriesSpPr:
          '<cx:spPr><a:solidFill><a:srgbClr val="B4C7E7"/></a:solidFill>' +
          '<a:ln w="19050"><a:solidFill><a:srgbClr val="203864"/></a:solidFill></a:ln></cx:spPr>',
      }),
    );
    const customBox = custom.scene.primitives.find(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    )!;
    expect(customBox.fillColor).toBe("#B4C7E7");
    expect(customBox.strokeColor).toBe("#203864");
    expect(customBox.strokeWidth).toBeCloseTo(2, 10);
    const customPaint = chartPreviewPrimitivePaint(
      customBox,
      resolveChartStyle(undefined, custom.model),
    );
    expect(customPaint).toMatchObject({
      fill: "#B4C7E7",
      stroke: "#203864",
    });
    expect(customPaint.strokeWidth).toBeCloseTo(2, 10);
    expect(
      custom.scene.primitives.some(
        (p) =>
          (p.kind === "line" || p.kind === "marker" || p.kind === "rect") &&
          p.strokeColor === "#203864",
      ),
    ).toBe(true);

    const fillOnly = boxScene(
      boxWhiskerXml({
        seriesSpPr:
          '<cx:spPr><a:solidFill><a:srgbClr val="B4C7E7"/></a:solidFill></cx:spPr>',
      }),
    );
    const fillOnlyBox = fillOnly.scene.primitives.find(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    )!;
    const fillOnlyPaint = chartPreviewPrimitivePaint(
      fillOnlyBox,
      resolveChartStyle(undefined, fillOnly.model),
    );
    expect(fillOnlyPaint.fill).toBe("#B4C7E7");
    expect(fillOnlyPaint.stroke?.toLowerCase()).toBe("#365b9d");

    const noLine = boxScene(
      boxWhiskerXml({
        seriesSpPr: "<cx:spPr><a:ln><a:noFill/></a:ln></cx:spPr>",
      }),
    );
    const noLineBox = noLine.scene.primitives.find(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    )!;
    const noLinePaint = chartPreviewPrimitivePaint(
      noLineBox,
      resolveChartStyle(undefined, noLine.model),
    );
    expect(noLineBox.strokeColor).toBeNull();
    expect(noLinePaint.stroke).toBeNull();
    expect(noLinePaint.fill?.toLowerCase()).toBe("#4472c4");
    expect(
      noLine.scene.primitives
        .filter((p) => p.kind === "line")
        .every((p) => p.kind === "line" && p.strokeColor === null),
    ).toBe(true);

    const noFill = boxScene(
      boxWhiskerXml({
        seriesSpPr: "<cx:spPr><a:noFill/></cx:spPr>",
      }),
    );
    const noFillBox = noFill.scene.primitives.find(
      (p): p is Extract<typeof p, { kind: "rect" }> =>
        p.kind === "rect" && p.role === "box",
    )!;
    const noFillPaint = chartPreviewPrimitivePaint(
      noFillBox,
      resolveChartStyle(undefined, noFill.model),
    );
    expect(noFillBox.fillColor).toBeNull();
    expect(noFillPaint.fill).toBeNull();
    expect(noFillPaint.stroke?.toLowerCase()).toBe("#365b9d");
  });

  it("groups missing category text as an empty category and omits its axis label", () => {
    const { scene: s, model } = boxScene(
      boxWhiskerXml({
        categories: false,
        series: [[["Anything", 2], ["Anything", 4], ["Anything", 7]]],
      }),
    );
    expect(model.series[0]!.categories).toBeUndefined();
    expect(s.categories.map((category) => category.text)).toEqual([""]);
    expect(
      s.primitives.filter((p) => p.kind === "rect" && p.role === "box"),
    ).toHaveLength(1);
    const decorated = layoutDecoratedChart(model, 480, 300, {
      measure: (text) => ({
        width: text.length * 6,
        ascent: 9,
        descent: 3,
      }),
    });
    if (decorated.kind !== "scene") throw Error(decorated.reason);
    expect(
      decorated.scene.textRuns.filter((run) => run.role === "category"),
    ).toEqual([]);
  });

  it("keeps malformed settings, structures and labels opaque", () => {
    expect(
      parseNativeChartEx(boxWhiskerXml({ ptCount: 1_000_000 })),
    ).toMatchObject({
      kind: "opaque",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          extraAxes: '<cx:axis id="2"><cx:valScaling/></cx:axis>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "ambiguous-chartex-value-axis",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          extraAxes: '<cx:axis id="2"><cx:catScaling/></cx:axis>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "ambiguous-chartex-category-axis",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml().replace('<cx:axis id="1">', '<cx:axis id="0">'),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "duplicate-chartex-axis-id",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml().replace(
          "</cx:series>",
          "<cx:axisId>9</cx:axisId></cx:series>",
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unknown-chartex-axis-id",
    });
    const empty = parseNativeChartEx(
      boxWhiskerXml({ series: [[[null, null]]] }),
    );
    if (empty.kind !== "projected") throw Error(empty.reason);
    expect(layoutNativeChart(empty.chart, 480, 300, BOX_PLOT)).toEqual({
      kind: "unsupported",
      reason: "empty-box-whisker-data",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml().replace("<cx:series ", '<cx:series hidden="1" '),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-hidden-series",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml().replace(
          '<cx:dataId val="0"/>',
          '<cx:valueColors><cx:minColor><a:srgbClr val="FF0000"/></cx:minColor></cx:valueColors><cx:dataId val="0"/>',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-series-styling",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({ series: BOX_TEAMS }).replace(
          /layoutId="boxWhisker"/,
          'layoutId="waterfall"',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-multiple-series",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({ formatIdx: [0] }).replace(
          'formatIdx="0"',
          'formatIdx="x"',
        ),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "invalid-chartex-format-index",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          layoutPr:
            '<cx:layoutPr><cx:statistics quartileMethod="nearest"/></cx:layoutPr>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "invalid-chartex-quartile-method",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          layoutPr: "<cx:layoutPr><cx:unknown/></cx:layoutPr>",
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-layout-properties",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          labels:
            '<cx:dataLabels pos="ctr"><cx:visibility value="1"/></cx:dataLabels>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-data-label-position",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          labels: '<cx:dataLabels><cx:dataLabel idx="0"/></cx:dataLabels>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-data-label-overrides",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          labels:
            '<cx:dataLabels><cx:visibility value="1" seriesName="1"/></cx:dataLabels>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "unsupported-chartex-data-label-content",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          seriesSpPr:
            '<cx:spPr><a:ln w="bad"><a:solidFill><a:srgbClr val="203864"/></a:solidFill></a:ln></cx:spPr>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "invalid-chartex-series-style",
    });
    expect(
      parseNativeChartEx(
        boxWhiskerXml({
          seriesSpPr:
            '<cx:spPr><a:ln><a:noFill/><a:solidFill><a:srgbClr val="203864"/></a:solidFill></a:ln></cx:spPr>',
        }),
      ),
    ).toEqual({
      kind: "opaque",
      reason: "invalid-chartex-series-style",
    });
  });

  it("refuses authoring, data edits and opaque transfer for box-and-whisker charts", () => {
    const parsed = parseNativeChartEx(boxWhiskerXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(() => serializeNativeChartXml(parsed.chart)).toThrow(
      "box-whisker-chart-is-not-authorable",
    );
    const source = chartExSource(boxWhiskerXml());
    const results = resolveNativeCharts(source);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      kind: "projected",
      object: {
        chartPath: "word/charts/chartEx1.xml",
        chart: { kind: "boxWhiskerChart" },
      },
    });
    const run = chartExRun(source);
    expect(inspectNativeChartDataSourceSupport(source, run)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(planNativeChartDataEdit(source, run, parsed.chart)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(
      planNativeChartResize(source, run, {
        center: { x: 250, y: 150 },
        width: 400,
        height: 300,
        rotationDeg: 0,
      }).kind,
    ).toBe("unsupported");
    expect(
      planNativeChartAnchor(source, run, {
        horizontal: "column",
        vertical: "paragraph",
        x: 0,
        y: 0,
        wrap: "front",
        relativeHeight: 0,
        distances: { top: 0, right: 0, bottom: 0, left: 0 },
        locked: false,
        allowOverlap: true,
      }).kind,
    ).toBe("unsupported");
    expect(() =>
      captureOpaqueTransferManifest(source, source.opaqueObjects![0]!),
    ).toThrow(/Opaque transfer rejected/);
  });
});

function part(
  path: string,
  data: string,
  contentType?: string,
  kind: "xml" | "binary" = "xml",
  encoding: "utf8" | "base64" = "utf8",
): EditorOpcPart {
  return { path, data, contentType, kind, encoding, originalHash: "fixture" };
}

function alternateContentStory(): string {
  return (
    `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:c="${C}" xmlns:cx="${CX}" xmlns:mc="${MC}" xmlns:r="${R}" xmlns:cx1="http://schemas.microsoft.com/office/drawing/2015/9/8/chartex">` +
    `<w:body><w:p><w:r><mc:AlternateContent>` +
    `<mc:Choice Requires="cx1"><w:drawing><wp:inline><wp:extent cx="3048000" cy="1905000"/><wp:docPr id="1" name="Waterfall"/>` +
    `<a:graphic><a:graphicData uri="${CX}"><cx:chart r:id="rIdChartEx"/></a:graphicData></a:graphic>` +
    `</wp:inline></w:drawing></mc:Choice>` +
    `<mc:Fallback><w:pict><v:shape xmlns:v="urn:schemas-microsoft-com:vml"><v:imagedata r:id="rIdFallback"/></v:shape></w:pict></mc:Fallback>` +
    `</mc:AlternateContent></w:r></w:p></w:body></w:document>`
  );
}

function chartExSource(xml: string = chartExXml()): EditorDocxSourcePackage {
  const main = part("word/document.xml", alternateContentStory());
  main.relationships = [
    {
      id: "rIdChartEx",
      type: CX_REL,
      target: "charts/chartEx1.xml",
      resolvedTarget: "word/charts/chartEx1.xml",
    },
    {
      id: "rIdFallback",
      type: R + "/image",
      target: "media/fallback.png",
      resolvedTarget: "word/media/fallback.png",
    },
  ];
  const chart = part("word/charts/chartEx1.xml", xml, CX_TYPE);
  chart.relationships = [
    {
      id: "rIdWorkbook",
      type: R + "/package",
      target: "../embeddings/book.xlsx",
      resolvedTarget: "word/embeddings/book.xlsx",
    },
  ];
  const workbook = part(
    "word/embeddings/book.xlsx",
    "AA==",
    XLSX_TYPE,
    "binary",
    "base64",
  );
  const image = part(
    "word/media/fallback.png",
    "AA==",
    "image/png",
    "binary",
    "base64",
  );
  const source: EditorDocxSourcePackage = {
    format: "docx",
    mainDocumentPart: main.path,
    contentTypes: { defaults: {}, overrides: {} },
    rootRelationships: [],
    parts: Object.fromEntries(
      [main, chart, workbook, image].map((item) => [item.path, item]),
    ),
  };
  source.opaqueObjects = inspectDocxOpaqueObjects(source).objects;
  return source;
}

function chartExRun(source: EditorDocxSourcePackage) {
  const object = source.opaqueObjects![0]!;
  return {
    objectKind: object.kind,
    fragmentXml: object.fragmentXml,
    signature: object.signature,
    relationshipIds: object.relationshipIds,
    width: object.geometry?.widthEmu ? object.geometry.widthEmu / 9525 : 180,
    height: object.geometry?.heightEmu ? object.geometry.heightEmu / 9525 : 90,
    placement: "inline" as const,
  };
}

describe("OX-021 W chartEx source resolution", () => {
  it("classifies the Choice chartEx drawing as one chart and skips the fallback picture", () => {
    const source = chartExSource();
    expect(source.opaqueObjects).toHaveLength(1);
    const object = source.opaqueObjects![0]!;
    expect(object.kind).toBe("chart");
    expect(object.geometry).toMatchObject({
      placement: "inline",
      widthEmu: 3048000,
      heightEmu: 1905000,
    });
    expect(object.relationshipIds).toEqual(["rIdChartEx", "rIdFallback"]);
    expect(object.issues).toEqual([]);
  });

  it("resolves the chartEx part, workbook and inline render identity", () => {
    const source = chartExSource();
    const results = resolveNativeCharts(source);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      kind: "projected",
      object: {
        ownerPath: "word/document.xml",
        ordinal: 0,
        relationshipId: "rIdChartEx",
        chartPath: "word/charts/chartEx1.xml",
        workbookPath: "word/embeddings/book.xlsx",
        chart: { kind: "waterfallChart", waterfall: { subtotals: [0, 4, 7] } },
      },
    });
    const run = chartExRun(source);
    expect(resolveNativeChartRun(source, run)).toMatchObject({
      kind: "projected",
      object: { chartPath: "word/charts/chartEx1.xml" },
    });
    expect(inspectNativeChartDataSourceSupport(source, run)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
  });

  it("rejects data edits, geometry mutations and opaque transfer", () => {
    const source = chartExSource();
    const run = chartExRun(source);
    const parsed = parseNativeChartEx(chartExXml());
    if (parsed.kind !== "projected") throw Error(parsed.reason);
    expect(planNativeChartDataEdit(source, run, parsed.chart)).toEqual({
      kind: "unsupported",
      reason: "chartex-data-edit-unsupported",
    });
    expect(
      planNativeChartResize(source, run, {
        center: { x: 250, y: 150 },
        width: 400,
        height: 300,
        rotationDeg: 0,
      }).kind,
    ).toBe("unsupported");
    expect(
      planNativeChartAnchor(source, run, {
        horizontal: "column",
        vertical: "paragraph",
        x: 0,
        y: 0,
        wrap: "front",
        relativeHeight: 0,
        distances: { top: 0, right: 0, bottom: 0, left: 0 },
        locked: false,
        allowOverlap: true,
      }).kind,
    ).toBe("unsupported");
    expect(() =>
      captureOpaqueTransferManifest(source, source.opaqueObjects![0]!),
    ).toThrow(/Opaque transfer rejected/);
  });

  it("rejects wrong relationship types, content types and workbook parts", () => {
    const wrongRel = chartExSource();
    wrongRel.parts["word/document.xml"]!.relationships![0]!.type = R + "/chart";
    expect(resolveNativeCharts(wrongRel)[0]).toMatchObject({ kind: "opaque" });

    const wrongType = chartExSource();
    wrongType.parts["word/charts/chartEx1.xml"]!.contentType =
      "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
    expect(resolveNativeCharts(wrongType)[0]).toMatchObject({ kind: "opaque" });

    const wrongBook = chartExSource();
    wrongBook.parts["word/embeddings/book.xlsx"]!.contentType =
      "application/octet-stream";
    expect(resolveNativeCharts(wrongBook)[0]).toMatchObject({ kind: "opaque" });
  });

  it("recognizes chartEx in drawing scene inventory and chart references", () => {
    const story = alternateContentStory();
    expect(
      inventoryDrawingScene(story).some((item) => item.kind === "chart"),
    ).toBe(true);
    expect(findChartOrDiagramReference(story)).toEqual({
      kind: "chart",
      relationshipId: "rIdChartEx",
    });
    expect(projectCachedChart(chartExXml())).toBeUndefined();
  });
});
