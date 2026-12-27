import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import {
  createNativeChartDataDraft,
  parseNativeChartDataDraft,
  setNativeChartDataCategory,
  setNativeChartDataSeriesName,
  setNativeChartDataValue,
  setNativeChartDataXValue,
  type NativeChartDataDraft,
} from "@/core/commands/nativeChartData.js";
import {
  inspectNativeChartDataSourceSupport,
  planNativeChartDataEdit,
} from "@/ooxml/word/nativeChartDataEdit.js";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import {
  decodeBase64Bytes,
  patchNativeWorkbookEntries,
  readNativeWorkbook,
} from "@/ooxml/word/nativeChartWorkbook.js";
import { inspectDocxOpaqueObjects } from "@/ooxml/word/opaqueObjects.js";
import {
  buildSourceFixture,
  CHART_PATH,
  MAIN_PATH,
  R,
  WORKBOOK_PATH,
} from "./nativeChartWorkbookFixture.js";

async function projectedFixture(
  options: Parameters<typeof buildSourceFixture>[0] = {},
) {
  const fixture = await buildSourceFixture(options);
  const before = JSON.stringify(fixture.source);
  const result = inspectNativeChartDataSourceSupport(
    fixture.source,
    fixture.run,
  );
  return { ...fixture, before, support: result };
}

function sourceModel(fixture: Awaited<ReturnType<typeof projectedFixture>>) {
  const resolved = parseNativeChart(fixture.chartXml);
  if (resolved.kind !== "projected") throw Error(resolved.reason);
  return resolved.chart;
}

function parseOk(
  model: ReturnType<typeof sourceModel>,
  draft: NativeChartDataDraft,
) {
  const parsed = parseNativeChartDataDraft(model, draft, {
    allowSourceFormulas: true,
    lockShape: true,
  });
  if (!parsed.ok) throw Error(JSON.stringify(parsed.errors));
  return parsed.model;
}

describe("native chart data edit planning (OX-021 H)", () => {
  it("updates ref caches and referenced workbook cells atomically", async () => {
    const fixture = await projectedFixture();
    expect(fixture.support).toEqual({ kind: "supported" });
    const beforeEntries = unzipSync(decodeBase64Bytes(fixture.workbookBase64)!);
    const model = sourceModel(fixture);
    let draft = createNativeChartDataDraft(model);
    draft = setNativeChartDataSeriesName(draft, 0, "Revenue");
    draft = setNativeChartDataValue(draft, 0, 2, "35.5");
    draft = setNativeChartDataCategory(draft, 0, "Q1 updated");
    const parsed = parseOk(model, draft);
    const result = planNativeChartDataEdit(fixture.source, fixture.run, parsed);
    expect(result.kind).toBe("planned");
    if (result.kind !== "planned")
      throw Error(result.kind === "unsupported" ? result.reason : result.kind);
    const plan = result.plan;
    expect(plan.chartPath).toBe(CHART_PATH);
    expect(plan.workbookPath).toBe(WORKBOOK_PATH);
    expect(plan.sheetUpdates.map((update) => update.path)).toEqual([
      "xl/worksheets/sheet1.xml",
    ]);
    expect(plan.chartXml).toContain("Sheet1!$B$2:$B$5");
    expect(plan.chartXml).toContain("Sheet1!$A$2:$A$5");
    expect(plan.chartXml).toContain("Sheet1!$B$1");
    expect(plan.chartXml).toContain(">Revenue<");
    const projected = parseNativeChart(plan.chartXml);
    expect(projected.kind).toBe("projected");
    if (projected.kind !== "projected") throw Error(projected.reason);
    expect(projected.chart.series[0]).toMatchObject({
      index: 0,
      order: 0,
      name: "Revenue",
      values: {
        formula: "Sheet1!$B$2:$B$5",
        points: [
          { index: 0, value: 10 },
          { index: 1, value: 20 },
          { index: 2, value: 35.5 },
          { index: 3, value: 40 },
        ],
      },
    });
    expect(projected.chart.series[0]!.categories?.points[0]?.value).toBe(
      "Q1 updated",
    );
    expect(JSON.stringify(fixture.source)).toBe(fixture.before);

    const sheetXml = plan.sheetUpdates[0]!.xml;
    expect(sheetXml).toContain("<v>35.5</v>");
    expect(sheetXml).toContain(">Revenue</t>");
    expect(sheetXml).toContain(">Q1 updated</t>");
    expect(sheetXml).toContain("<sheetViews>");
    expect(sheetXml).toContain("<pageMargins");

    const patched = patchNativeWorkbookEntries(
      fixture.workbookBase64,
      plan.sheetUpdates,
    );
    expect(patched.kind).toBe("ok");
    if (patched.kind !== "ok") throw Error(patched.reason);
    const afterEntries = unzipSync(decodeBase64Bytes(patched.workbookBase64)!);
    expect(afterEntries["xl/styles.xml"]).toEqual(
      beforeEntries["xl/styles.xml"],
    );
    expect(afterEntries["docProps/custom.xml"]).toEqual(
      beforeEntries["docProps/custom.xml"],
    );
    const patchedSheet = strFromU8(afterEntries["xl/worksheets/sheet1.xml"]!);
    expect(patchedSheet).toContain("<v>35.5</v>");
    expect(patchedSheet).toContain(">Revenue</t>");
    expect(patchedSheet).toContain(">Q1 updated</t>");
    const read = readNativeWorkbook(patched.workbookBase64);
    expect(read.kind).toBe("ok");
  });

  it("updates literal-cache charts without touching any workbook", async () => {
    const fixture = await projectedFixture({
      source: "literal",
      externalData: false,
    });
    expect(fixture.support).toEqual({ kind: "supported" });
    const model = sourceModel(fixture);
    const draft = setNativeChartDataValue(
      createNativeChartDataDraft(model),
      0,
      1,
      "99",
    );
    const result = planNativeChartDataEdit(
      fixture.source,
      fixture.run,
      parseOk(model, draft),
    );
    expect(result.kind).toBe("planned");
    if (result.kind !== "planned")
      throw Error(result.kind === "unsupported" ? result.reason : result.kind);
    expect(result.plan.workbookPath).toBeUndefined();
    expect(result.plan.sheetUpdates).toEqual([]);
    expect(result.plan.chartXml).toContain("c:numLit");
    expect(result.plan.chartXml).toContain("<c:v>99</c:v>");
    expect(JSON.stringify(fixture.source)).toBe(fixture.before);
  });

  it("updates scatter x/y value cells and caches", async () => {
    const fixture = await projectedFixture({ scatter: true });
    expect(fixture.support).toEqual({ kind: "supported" });
    const model = sourceModel(fixture);
    expect(model.kind).toBe("scatterChart");
    let draft = createNativeChartDataDraft(model);
    draft = setNativeChartDataXValue(draft, 0, 0, "12");
    draft = setNativeChartDataValue(draft, 0, 0, "25");
    const result = planNativeChartDataEdit(
      fixture.source,
      fixture.run,
      parseOk(model, draft),
    );
    expect(result.kind).toBe("planned");
    if (result.kind !== "planned")
      throw Error(result.kind === "unsupported" ? result.reason : result.kind);
    const projected = parseNativeChart(result.plan.chartXml);
    if (projected.kind !== "projected") throw Error(projected.reason);
    expect(projected.chart.series[0]!.xValues?.points[0]?.value).toBe(12);
    expect(projected.chart.series[0]!.values.points[0]?.value).toBe(25);
    const sheetXml = result.plan.sheetUpdates[0]!.xml;
    expect(sheetXml).toContain('<c r="C2"><v>12</v></c>');
    expect(sheetXml).toContain('<c r="B2"><v>25</v></c>');
  });

  it("matches series DOM nodes by order even when XML order is reversed", async () => {
    const fixture = await projectedFixture({
      secondSeries: true,
      reverseSeriesOrder: true,
    });
    expect(fixture.support).toEqual({ kind: "supported" });
    const model = sourceModel(fixture);
    expect(model.series.map((entry) => entry.index)).toEqual([0, 1]);
    let draft = createNativeChartDataDraft(model);
    draft = setNativeChartDataSeriesName(draft, 0, "First renamed");
    const result = planNativeChartDataEdit(
      fixture.source,
      fixture.run,
      parseOk(model, draft),
    );
    expect(result.kind).toBe("planned");
    if (result.kind !== "planned")
      throw Error(result.kind === "unsupported" ? result.reason : result.kind);
    const projected = parseNativeChart(result.plan.chartXml);
    if (projected.kind !== "projected") throw Error(projected.reason);
    expect(projected.chart.series.map((entry) => entry.name)).toEqual([
      "First renamed",
      "Second",
    ]);
    expect(result.plan.sheetUpdates).toHaveLength(1);
  });

  it("rejects numeric categories, unsupported formulas and invalid shapes", async () => {
    const numericCategories = await projectedFixture({
      categoriesKind: "num",
    });
    expect(numericCategories.support).toEqual({
      kind: "unsupported",
      reason: "unsupported-category-cache",
    });
    const model = parseNativeChart(numericCategories.chartXml);
    if (model.kind !== "projected") throw Error(model.reason);
    const numericDraft = createNativeChartDataDraft(model.chart);
    expect(
      inspectNativeChartDataSourceSupport(
        numericCategories.source,
        numericCategories.run,
      ),
    ).toEqual({
      kind: "unsupported",
      reason: "unsupported-category-cache",
    });

    const unsupported = await projectedFixture({ unsupportedFormula: true });
    expect(unsupported.support).toEqual({
      kind: "unsupported",
      reason: "unsupported-formula",
    });
    const unsupportedModel = parseNativeChart(unsupported.chartXml);
    if (unsupportedModel.kind !== "projected")
      throw Error(unsupportedModel.reason);
    const unsupportedDraft = setNativeChartDataValue(
      createNativeChartDataDraft(unsupportedModel.chart),
      0,
      0,
      "1",
    );
    expect(
      planNativeChartDataEdit(
        unsupported.source,
        unsupported.run,
        parseOk(unsupportedModel.chart, unsupportedDraft),
      ),
    ).toEqual({ kind: "unsupported", reason: "unsupported-formula" });

    const good = await projectedFixture();
    const goodModel = sourceModel(good);
    const grown = {
      ...goodModel,
      series: [
        {
          ...goodModel.series[0]!,
          values: {
            count: 5,
            points: [
              ...goodModel.series[0]!.values.points,
              { index: 4, value: 50 },
            ],
          },
        },
      ],
    };
    expect(planNativeChartDataEdit(good.source, good.run, grown)).toEqual({
      kind: "unsupported",
      reason: "unsupported-data-shape",
    });
    expect(
      planNativeChartDataEdit(good.source, good.run, {
        ...goodModel,
        title: "Changed",
      }),
    ).toEqual({
      kind: "unsupported",
      reason: "unsupported-chart-metadata-change",
    });
    expect(numericDraft.pointCount).toBe(4);
  });

  it("updates column and secondary-axis line combo series and shared workbook cells", async () => {
    const series = [
      { name: "Sales", values: [10, 20, 30, 40] },
      { name: "Costs", values: [4, 8, 6, 9] },
      { name: "Margin", values: [15, 25, 35, 45] },
    ];
    const fixture = await projectedFixture({
      series,
      combo: { lineAxes: "secondary" },
    });
    expect(fixture.support).toEqual({ kind: "supported" });
    const beforeEntries = unzipSync(decodeBase64Bytes(fixture.workbookBase64)!);
    const model = sourceModel(fixture);
    expect(model.kind).toBe("barChart");
    expect(model.grouping).toBe("clustered");
    expect(model.series.map((entry) => entry.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    expect(model.series.map((entry) => entry.secondary)).toEqual([
      undefined,
      undefined,
      true,
    ]);
    expect(model.secondaryAxis).toEqual({
      scale: { min: 0, max: 60 },
      numberFormat: "0.0",
    });

    let draft = createNativeChartDataDraft(model);
    draft = setNativeChartDataSeriesName(draft, 0, "Revenue");
    draft = setNativeChartDataCategory(draft, 0, "Q1 revised");
    draft = setNativeChartDataValue(draft, 0, 1, "35.5");
    draft = setNativeChartDataSeriesName(draft, 2, "Profit");
    draft = setNativeChartDataValue(draft, 2, 3, "77.5");
    const result = planNativeChartDataEdit(
      fixture.source,
      fixture.run,
      parseOk(model, draft),
    );
    expect(result.kind).toBe("planned");
    if (result.kind !== "planned")
      throw Error(result.kind === "unsupported" ? result.reason : result.kind);
    const plan = result.plan;
    expect(plan.chartPath).toBe(CHART_PATH);
    expect(plan.workbookPath).toBe(WORKBOOK_PATH);
    expect(plan.sheetUpdates.map((update) => update.path)).toEqual([
      "xl/worksheets/sheet1.xml",
    ]);
    expect(plan.chartXml).toMatch(/<(?:\w+:)?barChart\b/);
    expect(plan.chartXml).toMatch(/<(?:\w+:)?lineChart\b/);
    expect(plan.chartXml).toContain("Sheet1!$B$2:$B$5");
    expect(plan.chartXml).toContain("Sheet1!$D$2:$D$5");

    const projected = parseNativeChart(plan.chartXml);
    if (projected.kind !== "projected") throw Error(projected.reason);
    expect(projected.chart.kind).toBe("barChart");
    expect(projected.chart.grouping).toBe("clustered");
    expect(projected.chart.secondaryAxis).toEqual(model.secondaryAxis);
    expect(projected.chart.series.map((entry) => entry.index)).toEqual([
      0, 1, 2,
    ]);
    expect(projected.chart.series.map((entry) => entry.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    expect(projected.chart.series.map((entry) => entry.secondary)).toEqual([
      undefined,
      undefined,
      true,
    ]);
    expect(projected.chart.series.map((entry) => entry.name)).toEqual([
      "Revenue",
      "Costs",
      "Profit",
    ]);
    expect(projected.chart.series[0]!.values.points).toEqual([
      { index: 0, value: 10 },
      { index: 1, value: 35.5 },
      { index: 2, value: 30 },
      { index: 3, value: 40 },
    ]);
    expect(projected.chart.series[0]!.categories?.points[0]?.value).toBe(
      "Q1 revised",
    );
    expect(
      projected.chart.series[2]!.values.points.find(
        (point) => point.index === 3,
      )?.value,
    ).toBe(77.5);
    expect(projected.chart.series[2]!.values.formula).toBe(
      "Sheet1!$D$2:$D$5",
    );

    const sheetXml = plan.sheetUpdates[0]!.xml;
    expect(sheetXml).toContain(">Revenue</t>");
    expect(sheetXml).toContain(">Profit</t>");
    expect(sheetXml).toContain(">Q1 revised</t>");
    expect(sheetXml).toContain('<c r="B3"><v>35.5</v></c>');
    expect(sheetXml).toContain('<c r="D5"><v>77.5</v></c>');
    const patched = patchNativeWorkbookEntries(
      fixture.workbookBase64,
      plan.sheetUpdates,
    );
    expect(patched.kind).toBe("ok");
    if (patched.kind !== "ok") throw Error(patched.reason);
    const afterEntries = unzipSync(decodeBase64Bytes(patched.workbookBase64)!);
    expect(afterEntries["xl/styles.xml"]).toEqual(
      beforeEntries["xl/styles.xml"],
    );
    expect(afterEntries["docProps/custom.xml"]).toEqual(
      beforeEntries["docProps/custom.xml"],
    );
    expect(strFromU8(afterEntries["xl/worksheets/sheet1.xml"]!)).toContain(
      '<c r="D5"><v>77.5</v></c>',
    );
    expect(readNativeWorkbook(patched.workbookBase64).kind).toBe("ok");
    expect(JSON.stringify(fixture.source)).toBe(fixture.before);
  });

  it("updates literal area and line combos without touching a workbook", async () => {
    const series = [
      { name: "Base A", values: [4, 8, 6] },
      { name: "Base B", values: [2, 3, 5] },
      { name: "Overlay", values: [5, 7, 9] },
    ];
    const fixture = await projectedFixture({
      source: "literal",
      externalData: false,
      categories: ["Q1", "Q2", "Q3"],
      series,
      combo: { baseKind: "area", baseSeriesCount: 2 },
    });
    expect(fixture.support).toEqual({ kind: "supported" });
    const model = sourceModel(fixture);
    expect(model.kind).toBe("areaChart");
    expect(model.series.map((entry) => entry.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    expect(model.series[2]!.secondary).toBeUndefined();
    const draft = setNativeChartDataValue(
      createNativeChartDataDraft(model),
      2,
      1,
      "12.5",
    );
    const result = planNativeChartDataEdit(
      fixture.source,
      fixture.run,
      parseOk(model, draft),
    );
    expect(result.kind).toBe("planned");
    if (result.kind !== "planned")
      throw Error(result.kind === "unsupported" ? result.reason : result.kind);
    expect(result.plan.workbookPath).toBeUndefined();
    expect(result.plan.sheetUpdates).toEqual([]);
    expect(result.plan.chartXml).toContain("numLit");
    const projected = parseNativeChart(result.plan.chartXml);
    if (projected.kind !== "projected") throw Error(projected.reason);
    expect(projected.chart.kind).toBe("areaChart");
    expect(projected.chart.series.map((entry) => entry.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    expect(
      projected.chart.series[2]!.values.points.find(
        (point) => point.index === 1,
      )?.value,
    ).toBe(12.5);
  });

  it("keeps unsupported formulas and altered combo series roles read-only", async () => {
    const series = [
      { name: "Sales", values: [10, 20, 30, 40] },
      { name: "Costs", values: [4, 8, 6, 9] },
      { name: "Margin", values: [15, 25, 35, 45] },
    ];
    const unsupported = await projectedFixture({
      series,
      combo: { lineAxes: "secondary" },
      unsupportedFormula: true,
    });
    expect(unsupported.support).toEqual({
      kind: "unsupported",
      reason: "unsupported-formula",
    });

    const good = await projectedFixture({
      series,
      combo: { lineAxes: "secondary" },
    });
    const model = sourceModel(good);
    const alteredSecondary = {
      ...model,
      series: model.series.map((entry, index) =>
        index === 2 ? { ...entry, secondary: undefined } : entry,
      ),
    };
    expect(
      planNativeChartDataEdit(good.source, good.run, alteredSecondary),
    ).toEqual({ kind: "unsupported", reason: "unsupported-data-shape" });
    const alteredRole = {
      ...model,
      series: model.series.map((entry, index) =>
        index === 2 ? { ...entry, plotAs: undefined } : entry,
      ),
    };
    expect(
      planNativeChartDataEdit(good.source, good.run, alteredRole),
    ).toEqual({ kind: "unsupported", reason: "unsupported-data-shape" });
    const alteredAxis = {
      ...model,
      secondaryAxis: {
        ...model.secondaryAxis,
        scale: { min: 0, max: 100 },
      },
    };
    expect(
      planNativeChartDataEdit(good.source, good.run, alteredAxis),
    ).toEqual({
      kind: "unsupported",
      reason: "unsupported-chart-metadata-change",
    });

    const badGrouping = await projectedFixture({
      series,
      combo: { lineAxes: "secondary", baseGrouping: "standard" },
    });
    expect(badGrouping.support).toEqual({
      kind: "unsupported",
      reason: "unsupported-chart-family-or-combination",
    });
  });

  it("rejects formula cells, missing sheets and conflicting shared workbook writes", async () => {
    const formulaCell = await projectedFixture({ formulaCell: "B2" });
    expect(formulaCell.support).toEqual({
      kind: "unsupported",
      reason: "unsupported-formula-cell",
    });
    const model = sourceModel(formulaCell);
    const draft = setNativeChartDataValue(
      createNativeChartDataDraft(model),
      0,
      0,
      "77",
    );
    expect(
      planNativeChartDataEdit(
        formulaCell.source,
        formulaCell.run,
        parseOk(model, draft),
      ),
    ).toEqual({
      kind: "unsupported",
      reason: "unsupported-formula-cell",
    });

    const missingSheet = await buildSourceFixture();
    const missingChartXml = missingSheet.chartXml.replaceAll(
      "Sheet1!",
      "Missing!",
    );
    missingSheet.source.parts[CHART_PATH]!.data = missingChartXml;
    expect(
      inspectNativeChartDataSourceSupport(
        missingSheet.source,
        missingSheet.run,
      ),
    ).toEqual({
      kind: "unsupported",
      reason: "missing-workbook-sheet",
    });
    const missingModel = parseNativeChart(missingChartXml);
    if (missingModel.kind !== "projected") throw Error(missingModel.reason);
    const missingDraft = setNativeChartDataValue(
      createNativeChartDataDraft(missingModel.chart),
      0,
      0,
      "77",
    );
    expect(
      planNativeChartDataEdit(
        missingSheet.source,
        missingSheet.run,
        parseOk(missingModel.chart, missingDraft),
      ),
    ).toEqual({ kind: "unsupported", reason: "missing-workbook-sheet" });

    const shared = await projectedFixture({ secondSeries: true });
    const sharedModel = sourceModel(shared);
    let sharedDraft = createNativeChartDataDraft(sharedModel);
    sharedDraft = setNativeChartDataValue(sharedDraft, 0, 0, "111");
    sharedDraft = setNativeChartDataValue(sharedDraft, 1, 0, "222");
    expect(
      planNativeChartDataEdit(
        shared.source,
        shared.run,
        parseOk(sharedModel, sharedDraft),
      ),
    ).toEqual({
      kind: "unsupported",
      reason: "conflicting-workbook-write",
    });

    // Add a second chart object that shares the same workbook identity.
    const source = shared.source;
    const chart2Path = "word/charts/chart2.xml";
    const mainPart = source.parts[MAIN_PATH]!;
    const drawing = mainPart.data.slice(
      mainPart.data.indexOf("<w:drawing>"),
      mainPart.data.indexOf("</w:drawing>") + "</w:drawing>".length,
    );
    const secondDrawing = drawing.replace('r:id="rId1"', 'r:id="rId3"');
    mainPart.data = mainPart.data.replace(
      "</w:body>",
      `<w:p><w:r>${secondDrawing}</w:r></w:p></w:body>`,
    );
    mainPart.relationships!.push({
      id: "rId3",
      type: R + "/chart",
      target: "charts/chart2.xml",
      resolvedTarget: chart2Path,
    });
    source.parts[chart2Path] = {
      ...source.parts[CHART_PATH]!,
      path: chart2Path,
      originalHash: "chart2",
      relationships: source.parts[CHART_PATH]!.relationships!.map((rel) => ({
        ...rel,
      })),
    };
    source.opaqueObjects = inspectDocxOpaqueObjects(source).objects;
    expect(source.opaqueObjects).toHaveLength(2);
    const sharedWorkbookRun = {
      ...shared.run,
      signature: source.opaqueObjects[0]!.signature,
      fragmentXml: source.opaqueObjects[0]!.fragmentXml,
    };
    expect(
      inspectNativeChartDataSourceSupport(source, sharedWorkbookRun),
    ).toEqual({ kind: "unsupported", reason: "shared-workbook" });
    const sharedWorkbookModel = sourceModel(shared);
    const sharedWorkbookDraft = setNativeChartDataValue(
      createNativeChartDataDraft(sharedWorkbookModel),
      0,
      0,
      "333",
    );
    expect(
      planNativeChartDataEdit(
        source,
        sharedWorkbookRun,
        parseOk(sharedWorkbookModel, sharedWorkbookDraft),
      ),
    ).toEqual({ kind: "unsupported", reason: "shared-workbook" });
  });
});
