import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  createDefaultNativeChartData,
  insertNativeChartAtSelection,
} from "@/core/commands/nativeChart.js";
import {
  addNativeChartDataPoint,
  addNativeChartDataSeries,
  canEditSelectedNativeChartData,
  chartDataDraftsEqual,
  createNativeChartDataDraft,
  getSelectedAuthoredNativeChart,
  nativeChartDataModelEqual,
  parseNativeChartDataDraft,
  removeNativeChartDataPoint,
  removeNativeChartDataSeries,
  setNativeChartDataCategory,
  setNativeChartDataSeriesName,
  setNativeChartDataValue,
  setNativeChartDataXValue,
  updateSelectedNativeChartData,
  type NativeChartDataDraft,
} from "@/core/commands/nativeChartData.js";
import { editHeaderFooter } from "@/core/commands/headerFooter.js";
import {
  getActiveZone,
  getParagraphs,
  getParagraphText,
  getRunNativeChart,
  paragraphOffsetToPosition,
  positionToParagraphOffset,
  type EditorParagraphNode,
  type EditorSection,
  type EditorState,
  type EditorTextRun,
} from "@/core/model.js";
import {
  NATIVE_CHART_MAX_POINTS,
  NATIVE_CHART_MAX_SERIES,
  type ChartSeriesModel,
  type NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import { useEditorTransactions } from "@/ui/app/useEditorTransactions.js";
import { takeEditorRedoStep, takeEditorUndoStep } from "@/ui/editorHistory.js";

function selectedChartState(
  data = createDefaultNativeChartData(),
): EditorState {
  const paragraph = createEditorParagraphFromRuns([
    { text: "A" },
    { text: "\uFFFC", nativeChart: data },
    { text: "B" },
  ]);
  const base = createEditorStateFromDocument(
    createEditorDocument([
      paragraph,
      createEditorParagraphFromRuns([{ text: "tail" }]),
    ]),
  );
  return {
    ...base,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, 1),
      focus: paragraphOffsetToPosition(paragraph, 2),
    },
  };
}

function selectedRun(state: EditorState): EditorTextRun {
  const paragraph = getParagraphs(state)[0]!;
  const run = paragraph.runs.find(
    (candidate) => candidate.kind === "nativeChart",
  );
  if (!run) throw new Error("Expected nativeChart run");
  return run;
}

function selectedChartModel(state: EditorState): NativeChartModel {
  const run = selectedRun(state);
  const chart = getRunNativeChart(run);
  if (!chart) throw new Error("Expected authored chart");
  return chart.model;
}

function parseOk(
  model: NativeChartModel,
  draft: NativeChartDataDraft,
): NativeChartModel {
  const result = parseNativeChartDataDraft(model, draft);
  if (!result.ok) {
    throw new Error(
      `Unexpected parse errors: ${JSON.stringify(result.errors)}`,
    );
  }
  return result.model;
}

function errorCodes(
  model: NativeChartModel,
  draft: NativeChartDataDraft,
): string[] {
  const result = parseNativeChartDataDraft(model, draft);
  if (result.ok) return [];
  return result.errors.map((error) => error.code);
}

function baseModel(
  kind: NativeChartModel["kind"] = "barChart",
): NativeChartModel {
  return createDefaultNativeChartData({ kind }).model;
}

function series(
  index: number,
  order: number,
  values: ChartSeriesModel["values"],
  extra: Partial<ChartSeriesModel> = {},
): ChartSeriesModel {
  return { index, order, name: `S${index}`, values, ...extra };
}

describe("OX-021 G native chart data draft", () => {
  it("creates a draft and round-trips every supported chart family without data changes", () => {
    for (const kind of [
      "barChart",
      "lineChart",
      "areaChart",
      "pieChart",
      "doughnutChart",
      "scatterChart",
    ] as const) {
      const model = createDefaultNativeChartData({ kind }).model;
      const draft = createNativeChartDataDraft(model);
      expect(draft.kind).toBe(kind);
      expect(draft.series).toHaveLength(model.series.length);
      expect(draft.series.map((entry) => [entry.index, entry.order])).toEqual(
        model.series.map((entry) => [entry.index, entry.order]),
      );
      if (kind === "scatterChart") {
        expect(draft.pointCount).toBe(5);
        expect(draft.series[0]!.categories).toBeUndefined();
        expect(draft.series[0]!.xValues).toEqual(["1", "2", "3", "4", "5"]);
      } else {
        expect(draft.pointCount).toBe(4);
        expect(draft.series[0]!.categories).toEqual(["Q1", "Q2", "Q3", "Q4"]);
        expect(draft.series[0]!.values).toEqual(
          kind === "pieChart" || kind === "doughnutChart"
            ? ["35", "25", "20", "20"]
            : ["12", "19", "14", "23"],
        );
      }
      const parsed = parseOk(model, draft);
      expect(parsed).not.toBe(model);
      expect(parsed.series).not.toBe(model.series);
      expect(nativeChartDataModelEqual(model, parsed)).toBe(true);
      expect(parsed.title).toBe(model.title);
      expect(parsed.legendPosition).toBe(model.legendPosition);
      expect(parsed.axisIds).toEqual(model.axisIds);
      expect(parsed.axisIds).not.toBe(model.axisIds);
      // The source model stays untouched.
      expect(createNativeChartDataDraft(model)).toEqual(draft);
    }
  });

  it("omits empty value points, preserves count for trailing blanks and trims numeric input", () => {
    const model = createDefaultNativeChartData({ kind: "barChart" }).model;
    let draft = createNativeChartDataDraft(model);
    draft = setNativeChartDataValue(draft, 0, 1, "  ");
    draft = setNativeChartDataValue(draft, 0, 2, " +3.5 ");
    const parsed = parseOk(model, draft);
    expect(parsed.series[0]!.values).toEqual({
      count: 4,
      points: [
        { index: 0, value: 12 },
        { index: 2, value: 3.5 },
        { index: 3, value: 23 },
      ],
    });
    const reopened = createNativeChartDataDraft(parsed);
    expect(reopened.series[0]!.values).toEqual(["12", "", "3.5", "23"]);
  });

  it("does not invent categories or xValues caches for a model that had none", () => {
    const bar = baseModel("barChart");
    const withoutCategories: NativeChartModel = {
      ...bar,
      series: bar.series.map((entry) => ({
        index: entry.index,
        order: entry.order,
        name: entry.name,
        values: entry.values,
      })),
    };
    const barDraft = createNativeChartDataDraft(withoutCategories);
    const parsedBar = parseOk(withoutCategories, barDraft);
    expect(
      parsedBar.series.every((entry) => entry.categories === undefined),
    ).toBe(true);
    expect(nativeChartDataModelEqual(withoutCategories, parsedBar)).toBe(true);

    const scatter = baseModel("scatterChart");
    const withoutX: NativeChartModel = {
      ...scatter,
      series: scatter.series.map((entry) => ({
        index: entry.index,
        order: entry.order,
        name: entry.name,
        values: entry.values,
      })),
    };
    const scatterDraft = createNativeChartDataDraft(withoutX);
    const parsedScatter = parseOk(withoutX, scatterDraft);
    expect(
      parsedScatter.series.every((entry) => entry.xValues === undefined),
    ).toBe(true);
    expect(nativeChartDataModelEqual(withoutX, parsedScatter)).toBe(true);

    // Supplying a label or X value materializes the cache.
    const labelled = parseOk(
      withoutCategories,
      setNativeChartDataCategory(barDraft, 0, "East"),
    );
    expect(labelled.series[0]!.categories).toEqual({
      count: 4,
      points: [{ index: 0, value: "East" }],
    });
    const withX = parseOk(
      withoutX,
      setNativeChartDataXValue(scatterDraft, 0, 1, "9"),
    );
    expect(withX.series[0]!.xValues).toEqual({
      count: 5,
      points: [{ index: 1, value: 9 }],
    });
  });

  it("preserves chart and series metadata when rebuilding the model", () => {
    const model: NativeChartModel = {
      kind: "barChart",
      title: "Revenue",
      direction: "bar",
      grouping: "clustered",
      legendPosition: "b",
      numberFormat: "#,##0.00",
      dataLabels: { showValue: true, position: "ctr", formatCode: "0.0" },
      axisIds: ["10", "20"],
      series: [
        series(
          4,
          7,
          {
            count: 2,
            points: [
              { index: 0, value: 1 },
              { index: 1, value: 2 },
            ],
          },
          {
            formatCode: "0.0",
            categories: { count: 2, points: [{ index: 0, value: "A" }] },
          },
        ),
      ],
    };
    const draft = createNativeChartDataDraft(model);
    let next = setNativeChartDataValue(draft, 0, 1, "8");
    next = setNativeChartDataSeriesName(next, 0, "Renamed");
    const parsed = parseOk(model, next);
    expect(parsed).toMatchObject({
      kind: "barChart",
      title: "Revenue",
      direction: "bar",
      grouping: "clustered",
      legendPosition: "b",
      numberFormat: "#,##0.00",
      dataLabels: { showValue: true, position: "ctr", formatCode: "0.0" },
      axisIds: ["10", "20"],
    });
    expect(parsed.series).toEqual([
      {
        index: 4,
        order: 7,
        name: "Renamed",
        formatCode: "0.0",
        categories: { count: 2, points: [{ index: 0, value: "A" }] },
        values: {
          count: 2,
          points: [
            { index: 0, value: 1 },
            { index: 1, value: 8 },
          ],
        },
      },
    ]);
  });

  it("preserves combo roles and presentation metadata across data drafts", () => {
    const base = baseModel("barChart");
    const model: NativeChartModel = {
      ...base,
      grouping: "clustered",
      secondaryAxis: { scale: { min: 0, max: 60 }, numberFormat: "0.0" },
      series: [
        {
          ...base.series[0]!,
          seriesColor: "#FF5500",
          trendline: { kind: "linear" },
          errorBars: { kind: "fixedVal", value: 2.5 },
        },
        {
          index: 2,
          order: 2,
          name: "Overlay",
          values: {
            count: 4,
            points: [1, 2, 3, 4].map((value, index) => ({ index, value })),
          },
          categories: {
            count: 4,
            points: ["Q1", "Q2", "Q3", "Q4"].map((value, index) => ({
              index,
              value,
            })),
          },
          plotAs: "line",
          secondary: true,
          seriesLineColor: "#00AA55",
          seriesLineWidthPt: 1.5,
        },
      ],
    };
    const draft = createNativeChartDataDraft(model);
    const edited = setNativeChartDataValue(draft, 1, 2, "9.5");
    const parsed = parseOk(model, edited);
    expect(parsed.kind).toBe("barChart");
    expect(parsed.grouping).toBe("clustered");
    expect(parsed.secondaryAxis).toEqual({
      scale: { min: 0, max: 60 },
      numberFormat: "0.0",
    });
    expect(parsed.series[0]).toMatchObject({
      seriesColor: "#FF5500",
      trendline: { kind: "linear" },
      errorBars: { kind: "fixedVal", value: 2.5 },
    });
    expect(parsed.series[1]).toMatchObject({
      index: 2,
      order: 2,
      plotAs: "line",
      secondary: true,
      seriesLineColor: "#00AA55",
      seriesLineWidthPt: 1.5,
      values: { count: 4 },
    });
    expect(
      parsed.series[1]!.values.points.find((point) => point.index === 2)
        ?.value,
    ).toBe(9.5);
    expect(parsed.series[0]!.plotAs).toBeUndefined();
    expect(parsed.series[0]!.secondary).toBeUndefined();
    expect(model.series[1]!.values.points[2]?.value).toBe(3);
  });

  it("reports structured validation errors without partially applying", () => {
    const model = createDefaultNativeChartData({ kind: "barChart" }).model;
    const draft = createNativeChartDataDraft(model);

    expect(errorCodes(model, { ...draft, kind: "lineChart" })).toContain(
      "kind-mismatch",
    );
    expect(errorCodes(model, { ...draft, pointCount: 0 })).toContain(
      "no-points",
    );
    expect(errorCodes(model, { ...draft, pointCount: 1.5 })).toContain(
      "no-points",
    );
    expect(
      errorCodes(model, { ...draft, pointCount: NATIVE_CHART_MAX_POINTS + 1 }),
    ).toContain("too-many-points");
    expect(errorCodes(model, { ...draft, series: [] })).toContain("no-series");
    expect(
      errorCodes(model, {
        ...draft,
        series: Array.from(
          { length: NATIVE_CHART_MAX_SERIES + 1 },
          (_, index) => ({
            index,
            order: index,
            name: `S${index}`,
            values: [""],
            categories: [""],
          }),
        ),
        pointCount: 1,
      }),
    ).toContain("too-many-series");

    for (const badIdentity of [
      { index: -1, order: 0 },
      { index: 0, order: -1 },
      { index: 1.5, order: 0 },
      { index: 0, order: 0x100000000 },
    ]) {
      const candidate = {
        ...draft,
        series: [{ ...draft.series[0]!, ...badIdentity }],
      };
      expect(errorCodes(model, candidate)).toContain("invalid-series-identity");
    }

    const duplicateIndex: NativeChartDataDraft = {
      ...draft,
      series: [
        { ...draft.series[0]!, index: 0, order: 0 },
        { ...draft.series[1]!, index: 0, order: 1 },
      ],
    };
    expect(errorCodes(model, duplicateIndex)).toContain(
      "duplicate-series-index",
    );
    const duplicateOrder: NativeChartDataDraft = {
      ...draft,
      series: [
        { ...draft.series[0]!, index: 0, order: 0 },
        { ...draft.series[1]!, index: 1, order: 0 },
      ],
    };
    expect(errorCodes(model, duplicateOrder)).toContain(
      "duplicate-series-order",
    );

    const shape: NativeChartDataDraft = {
      ...draft,
      series: [
        { ...draft.series[0]!, values: ["1"], categories: ["a", "b"] },
        {
          ...draft.series[1]!,
          values: ["1", "2", "3", "4"],
          categories: ["a"],
        },
      ],
    };
    expect(errorCodes(model, shape)).toContain("invalid-shape");

    let bad = createNativeChartDataDraft(model);
    bad = setNativeChartDataValue(bad, 0, 1, "abc");
    bad = setNativeChartDataValue(bad, 1, 2, "1e999");
    bad = setNativeChartDataValue(bad, 1, 3, "0x10");
    const result = parseNativeChartDataDraft(model, bad);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      const numberErrors = result.errors.filter(
        (error) => error.code === "invalid-number",
      );
      expect(numberErrors).toHaveLength(3);
      expect(numberErrors[0]).toMatchObject({
        field: "value",
        seriesPosition: 0,
        seriesIndex: 0,
        pointIndex: 1,
      });
      expect(numberErrors[1]).toMatchObject({
        field: "value",
        seriesPosition: 1,
        seriesIndex: 1,
        pointIndex: 2,
      });
    }
  });

  it("validates scatter X values and rejects formula-backed series", () => {
    const scatter = createDefaultNativeChartData({
      kind: "scatterChart",
    }).model;
    const draft = createNativeChartDataDraft(scatter);
    const missingX: NativeChartDataDraft = {
      ...draft,
      series: [
        {
          index: 0,
          order: 0,
          name: "S1",
          values: ["1", "2", "3", "4", "5"],
        },
      ],
    };
    expect(errorCodes(scatter, missingX)).toContain("invalid-shape");

    const badX = setNativeChartDataXValue(draft, 0, 2, "nope");
    const result = parseNativeChartDataDraft(scatter, badX);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0]).toMatchObject({
        code: "invalid-number",
        field: "xValue",
        seriesPosition: 0,
        pointIndex: 2,
      });
    }

    const formulaModel: NativeChartModel = {
      ...scatter,
      series: [
        {
          ...scatter.series[0]!,
          values: { ...scatter.series[0]!.values, formula: "Sheet1!$B$2:$B$6" },
        },
      ],
    };
    expect(
      errorCodes(formulaModel, createNativeChartDataDraft(formulaModel)),
    ).toContain("unsupported-formula");
  });

  it("keeps draft mutators immutable and preserves stable series identities", () => {
    const model = createDefaultNativeChartData({ kind: "barChart" }).model;
    const original = createNativeChartDataDraft(model);
    const snapshot = JSON.stringify(original);

    const renamed = setNativeChartDataSeriesName(original, 0, "North");
    expect(original.series[0]!.name).toBe("Series 1");
    expect(renamed.series[0]!.name).toBe("North");
    expect(chartDataDraftsEqual(original, renamed)).toBe(false);

    const categorised = setNativeChartDataCategory(original, 1, "Spring");
    expect(original.series[0]!.categories).toEqual(["Q1", "Q2", "Q3", "Q4"]);
    expect(categorised.series.map((entry) => entry.categories?.[1])).toEqual([
      "Spring",
      "Spring",
    ]);

    const valued = setNativeChartDataValue(original, 1, 0, "99");
    expect(original.series[1]!.values[0]).toBe("8");
    expect(valued.series[1]!.values[0]).toBe("99");

    const addedSeries = addNativeChartDataSeries(original);
    expect(addedSeries.series).toHaveLength(3);
    expect(addedSeries.series[2]).toMatchObject({
      index: 2,
      order: 2,
      name: "Series 3",
      categories: ["Q1", "Q2", "Q3", "Q4"],
    });
    expect(addedSeries.series[2]!.values).toEqual(["", "", "", ""]);
    expect(addedSeries.series[0]).toBe(original.series[0]);

    const removedSeries = removeNativeChartDataSeries(addedSeries, 0);
    expect(
      removedSeries.series.map((entry) => [entry.index, entry.order]),
    ).toEqual([
      [1, 1],
      [2, 2],
    ]);
    const parsedRemoved = parseOk(model, removedSeries);
    expect(
      parsedRemoved.series.map((entry) => [entry.index, entry.order]),
    ).toEqual([
      [1, 1],
      [2, 2],
    ]);
    expect(parseOk(model, removedSeries).series[0]!.name).toBe("Series 2");

    const single = removeNativeChartDataSeries(
      removeNativeChartDataSeries(removedSeries, 0),
      0,
    );
    expect(removeNativeChartDataSeries(single, 0)).toBe(single);

    expect(JSON.stringify(original)).toBe(snapshot);
    expect(original.series[0]).not.toBe(renamed.series[0]);
    expect(setNativeChartDataValue(original, 99, 0, "1")).toBe(original);
    expect(setNativeChartDataCategory(original, 99, "x")).toBe(original);
    expect(setNativeChartDataSeriesName(original, 9, "x")).toBe(original);
  });

  it("adds and removes points across all series and scatter X caches", () => {
    const model = createDefaultNativeChartData({ kind: "barChart" }).model;
    const original = createNativeChartDataDraft(model);
    const added = addNativeChartDataPoint(original);
    expect(added.pointCount).toBe(5);
    expect(added.series.map((entry) => entry.values)).toEqual([
      ["12", "19", "14", "23", ""],
      ["8", "15", "11", "17", ""],
    ]);
    expect(added.series.map((entry) => entry.categories?.[4])).toEqual([
      "Category 5",
      "Category 5",
    ]);
    expect(original.pointCount).toBe(4);
    expect(original.series[0]!.values).toHaveLength(4);

    const removed = removeNativeChartDataPoint(added, 1);
    expect(removed.pointCount).toBe(4);
    expect(removed.series[0]!.values).toEqual(["12", "14", "23", ""]);
    expect(removed.series[1]!.categories).toEqual([
      "Q1",
      "Q3",
      "Q4",
      "Category 5",
    ]);
    expect(parseNativeChartDataDraft(model, removed).ok).toBe(true);

    const once = removeNativeChartDataPoint(
      {
        ...original,
        pointCount: 1,
        series: original.series.map((entry) => ({
          ...entry,
          values: entry.values.slice(0, 1),
          categories: entry.categories?.slice(0, 1),
        })),
      },
      0,
    );
    expect(once.pointCount).toBe(1);
    expect(removeNativeChartDataPoint(original, 9)).toBe(original);

    const scatter = createNativeChartDataDraft(
      createDefaultNativeChartData({ kind: "scatterChart" }).model,
    );
    const scatterAdded = addNativeChartDataPoint(scatter);
    expect(scatterAdded.series[0]!.xValues).toEqual([
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
    ]);
    const scatterRemoved = removeNativeChartDataPoint(scatterAdded, 2);
    expect(scatterRemoved.series[0]!.xValues).toEqual([
      "1",
      "2",
      "4",
      "5",
      "6",
    ]);
    expect(setNativeChartDataCategory(scatter, 0, "x")).toBe(scatter);
    expect(setNativeChartDataXValue(original, 0, 0, "9")).toBe(original);
  });

  it("enforces chart data size limits in the mutators", () => {
    const fullPoints = Array.from(
      { length: NATIVE_CHART_MAX_POINTS },
      () => "1",
    );
    const categories = Array.from(
      { length: NATIVE_CHART_MAX_POINTS },
      () => "C",
    );
    const maxPointsDraft: NativeChartDataDraft = {
      kind: "barChart",
      pointCount: NATIVE_CHART_MAX_POINTS,
      series: [
        {
          index: 0,
          order: 0,
          name: "S",
          values: fullPoints,
          categories,
        },
      ],
    };
    expect(addNativeChartDataPoint(maxPointsDraft)).toBe(maxPointsDraft);

    const maxSeriesDraft: NativeChartDataDraft = {
      kind: "barChart",
      pointCount: 1,
      series: Array.from({ length: NATIVE_CHART_MAX_SERIES }, (_, index) => ({
        index,
        order: index,
        name: `S${index}`,
        values: ["1"],
        categories: ["C"],
      })),
    };
    expect(addNativeChartDataSeries(maxSeriesDraft)).toBe(maxSeriesDraft);
  });

  it("flags draft equality across names, values and identities", () => {
    const draft = createNativeChartDataDraft(
      createDefaultNativeChartData({ kind: "barChart" }).model,
    );
    expect(
      chartDataDraftsEqual(
        draft,
        createNativeChartDataDraft(
          createDefaultNativeChartData({ kind: "barChart" }).model,
        ),
      ),
    ).toBe(true);
    expect(
      chartDataDraftsEqual(draft, {
        ...draft,
        series: draft.series.map((entry, index) =>
          index === 0 ? { ...entry, index: entry.index + 1 } : entry,
        ),
      }),
    ).toBe(false);
    expect(
      chartDataDraftsEqual(draft, {
        ...draft,
        series: draft.series.map((entry, index) =>
          index === 0 ? { ...entry, categories: ["Q1"] } : entry,
        ),
      }),
    ).toBe(false);
  });
});

describe("OX-021 G updateSelectedNativeChartData", () => {
  it("updates the selected authored chart model and preserves selection and siblings", () => {
    const initial = selectedChartState();
    const draft = createNativeChartDataDraft(selectedChartModel(initial));
    const edited = setNativeChartDataValue(
      setNativeChartDataSeriesName(draft, 0, "North"),
      0,
      0,
      "42",
    );
    expect(canEditSelectedNativeChartData(initial)).toBe(true);
    expect(getSelectedAuthoredNativeChart(initial)?.run.kind).toBe(
      "nativeChart",
    );

    const next = updateSelectedNativeChartData(initial, edited);
    expect(next).not.toBe(initial);
    const nextModel = selectedChartModel(next);
    expect(nextModel.series[0]!.name).toBe("North");
    expect(nextModel.series[0]!.values.points[0]).toEqual({
      index: 0,
      value: 42,
    });
    expect(
      nativeChartDataModelEqual(selectedChartModel(initial), nextModel),
    ).toBe(false);
    // Chart extent is untouched by data edits.
    const chart = getRunNativeChart(selectedRun(next))!;
    expect(chart.width).toBe(480);
    expect(chart.height).toBe(288);
    // Selection still wraps the authored chart run.
    const paragraph = getParagraphs(next)[0]!;
    expect(getParagraphText(paragraph)).toBe("A\uFFFCB");
    expect(positionToParagraphOffset(paragraph, next.selection.anchor)).toBe(1);
    expect(positionToParagraphOffset(paragraph, next.selection.focus)).toBe(2);
    // Other paragraphs are cloned, and the source state stays intact.
    expect(getParagraphs(next)[1]).not.toBe(getParagraphs(initial)[1]);
    expect(getParagraphText(getParagraphs(next)[1]!)).toBe("tail");
    expect(selectedChartModel(initial).series[0]!.name).toBe("Series 1");
    expect(getParagraphText(getParagraphs(initial)[0]!)).toBe("A\uFFFCB");
  });

  it("returns the same state for unchanged data, invalid drafts and ineligible selections", () => {
    const initial = selectedChartState();
    const model = selectedChartModel(initial);
    const unchanged = createNativeChartDataDraft(model);
    expect(updateSelectedNativeChartData(initial, unchanged)).toBe(initial);

    const invalid = setNativeChartDataValue(unchanged, 0, 0, "not-a-number");
    expect(updateSelectedNativeChartData(initial, invalid)).toBe(initial);

    // Collapsed caret after the chart is not a selected object.
    const paragraph = getParagraphs(initial)[0]!;
    const caretAfter: EditorState = {
      ...initial,
      selection: {
        anchor: paragraphOffsetToPosition(paragraph, 2),
        focus: paragraphOffsetToPosition(paragraph, 2),
      },
    };
    expect(canEditSelectedNativeChartData(caretAfter)).toBe(false);
    expect(updateSelectedNativeChartData(caretAfter, unchanged)).toBe(
      caretAfter,
    );

    // Plain text selection is not a chart.
    const textParagraph = createEditorParagraphFromRuns([{ text: "abcd" }]);
    const textBase = createEditorStateFromDocument(
      createEditorDocument([textParagraph]),
    );
    const textSelected: EditorState = {
      ...textBase,
      selection: {
        anchor: paragraphOffsetToPosition(textParagraph, 1),
        focus: paragraphOffsetToPosition(textParagraph, 2),
      },
    };
    expect(updateSelectedNativeChartData(textSelected, unchanged)).toBe(
      textSelected,
    );

    // Source-backed opaque charts stay immutable in slice G.
    const opaqueParagraph: EditorParagraphNode = {
      ...createEditorParagraphFromRuns([{ text: "\uFFFC" }]),
      runs: [
        {
          id: "opaque-run",
          text: "\uFFFC",
          kind: "opaque",
          opaque: {
            objectKind: "chart",
            fragmentXml: "<w:drawing/>",
            signature: "sig",
            relationshipIds: ["rId1"],
            width: 200,
            height: 150,
          },
        },
      ],
    };
    const opaqueBase = createEditorStateFromDocument(
      createEditorDocument([opaqueParagraph]),
    );
    const opaqueSelected: EditorState = {
      ...opaqueBase,
      selection: {
        anchor: paragraphOffsetToPosition(opaqueParagraph, 0),
        focus: paragraphOffsetToPosition(opaqueParagraph, 1),
      },
    };
    expect(updateSelectedNativeChartData(opaqueSelected, unchanged)).toBe(
      opaqueSelected,
    );
  });

  it("refuses locked documents, protected fields and non-main zones", () => {
    const initial = selectedChartState();
    const changed = setNativeChartDataValue(
      createNativeChartDataDraft(selectedChartModel(initial)),
      0,
      0,
      "77",
    );
    for (const edit of ["readOnly", "comments"] as const) {
      const locked: EditorState = {
        ...initial,
        document: {
          ...initial.document,
          settings: {
            documentProtection: { edit, enforcement: true, sourceXml: "" },
          },
        },
      };
      expect(canEditSelectedNativeChartData(locked)).toBe(false);
      expect(updateSelectedNativeChartData(locked, changed)).toBe(locked);
    }

    const fieldParagraph = createEditorParagraphFromRuns([
      {
        text: "",
      },
    ]);
    fieldParagraph.runs = [
      { id: "f1", text: "", kind: "fieldChar", fieldChar: { kind: "begin" } },
      {
        id: "f2",
        text: " PAGE ",
        kind: "fieldInstruction",
        fieldInstruction: " PAGE ",
      },
      {
        id: "f3",
        text: "",
        kind: "fieldChar",
        fieldChar: { kind: "separate" },
      },
      { id: "f4", text: "1", kind: "text" },
      { id: "f5", text: "", kind: "fieldChar", fieldChar: { kind: "end" } },
    ];
    const fieldBase = createEditorStateFromDocument(
      createEditorDocument([fieldParagraph]),
    );
    const fieldSelected: EditorState = {
      ...fieldBase,
      selection: {
        anchor: paragraphOffsetToPosition(fieldParagraph, 1),
        focus: paragraphOffsetToPosition(fieldParagraph, 2),
      },
    };
    expect(updateSelectedNativeChartData(fieldSelected, changed)).toBe(
      fieldSelected,
    );

    const headerState = insertNativeChartAtSelection(
      editHeaderFooter(initial, "header"),
    );
    const headerSection = headerState.document.sections![0] as EditorSection;
    const headerParagraph = headerSection.header![0] as EditorParagraphNode;
    const headerSelected: EditorState = {
      ...headerState,
      selection: {
        anchor: paragraphOffsetToPosition(headerParagraph, 0),
        focus: paragraphOffsetToPosition(headerParagraph, 1),
      },
    };
    expect(getActiveZone(headerSelected)).toBe("header");
    const editableHeader = canEditSelectedNativeChartData(headerSelected);
    // If F insertion already produced a chart in the header story, G must
    // still reject the non-main zone.
    if (
      getParagraphs(headerSelected)[0]?.runs.some(
        (run) => run.kind === "nativeChart",
      )
    ) {
      expect(editableHeader).toBe(false);
      expect(updateSelectedNativeChartData(headerSelected, changed)).toBe(
        headerSelected,
      );
    }
  });

  it("records one undoable history step and no phantom history on no-op updates", () => {
    let state = selectedChartState();
    const transactions = useEditorTransactions({
      stateSnapshot: () => state,
      commitState: (next) => {
        state = next;
      },
      cloneState: (next) => next,
      applyLayoutInvalidation: () => {},
    });
    const originalModel = selectedChartModel(state);
    const unchanged = createNativeChartDataDraft(originalModel);

    transactions.applyTransactionalState((current) =>
      updateSelectedNativeChartData(current, unchanged),
    );
    expect(transactions.getHistoryState().undoStack).toHaveLength(0);

    const changed = setNativeChartDataValue(unchanged, 0, 0, "101");
    transactions.applyTransactionalState((current) =>
      updateSelectedNativeChartData(current, changed),
    );
    expect(transactions.getHistoryState().undoStack).toHaveLength(1);
    expect(selectedChartModel(state).series[0]!.values.points[0]!.value).toBe(
      101,
    );

    const undo = takeEditorUndoStep(transactions.getHistoryState(), state)!;
    expect(selectedChartModel(undo.nextState)).toEqual(originalModel);
    const redo = takeEditorRedoStep(undo.history, undo.nextState)!;
    expect(
      selectedChartModel(redo.nextState).series[0]!.values.points[0]!.value,
    ).toBe(101);
  });
});
