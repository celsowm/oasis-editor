import { describe, expect, it } from "vitest";
import type {
  EditorDocxSourcePackage,
  EditorOpcPart,
} from "@/core/model/types/docxSourcePackage.js";
import { parseNativeChartEx } from "@/ooxml/word/nativeChartExModel.js";
import { layoutNativeChart } from "@/ooxml/word/nativeChartLayout.js";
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
    expect(parseNativeChartEx(chartExXml({ layoutId: "treemap" }))).toEqual({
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
