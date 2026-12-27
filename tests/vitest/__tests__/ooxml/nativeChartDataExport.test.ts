import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { importDocxInWorker } from "@/import/docx/importDocxInWorker.js";
import { captureDocxSourcePackage } from "@/import/docx/opc/sourcePackage.js";
import { createEditorStateFromDocument } from "@/core/editorState.js";
import {
  getParagraphs,
  paragraphOffsetToPosition,
  type EditorState,
} from "@/core/model.js";
import {
  canEditSelectedNativeChartData,
  createNativeChartDataDraft,
  getSelectedNativeChartData,
  resolveNativeChartPreviewModel,
  setNativeChartDataCategory,
  setNativeChartDataSeriesName,
  setNativeChartDataValue,
  updateSelectedNativeChartData,
} from "@/core/commands/nativeChartData.js";
import { getResizableNativeChart } from "@/core/commands/nativeChartResize.js";
import { exportEditorDocumentToDocxPreservingSource } from "@/export/docx/exportEditorDocumentToDocxPreservingSource.js";
import { resolveNativeChartRun } from "@/ooxml/word/nativeChartSource.js";
import { parseNativeChart } from "@/ooxml/word/nativeChartModel.js";
import { decodeBase64Bytes } from "@/ooxml/word/nativeChartWorkbook.js";
import {
  buildDocxFixture,
  CHART_PATH,
  WORKBOOK_PATH,
} from "./nativeChartWorkbookFixture.js";

function selectChart(state: EditorState): EditorState {
  const paragraph = getParagraphs(state).find((candidate) =>
    candidate.runs.some((run) => run.kind === "opaque"),
  );
  if (!paragraph) throw Error("Missing opaque chart paragraph");
  const index = paragraph.runs.findIndex((run) => run.kind === "opaque");
  const offset = paragraph.runs
    .slice(0, index)
    .reduce((total, run) => total + run.text.length, 0);
  return {
    ...state,
    selection: {
      anchor: paragraphOffsetToPosition(paragraph, offset),
      focus: paragraphOffsetToPosition(paragraph, offset + 1),
    },
  };
}

async function selectedImportedState(
  options: Parameters<typeof buildDocxFixture>[0] = {},
) {
  const fixture = await buildDocxFixture(options);
  const doc = await importDocxInWorker(fixture.buffer);
  return {
    ...fixture,
    doc,
    state: selectChart(createEditorStateFromDocument(doc)),
  };
}

function workbookEntries(base64: string) {
  return unzipSync(decodeBase64Bytes(base64)!);
}

describe("source-backed native chart data export transaction (OX-021 H)", () => {
  it("stages immutable data intent, previews it and persists chart+workbook changes", async () => {
    const { doc, state } = await selectedImportedState();
    const selected = getSelectedNativeChartData(state);
    expect(selected?.sourceBacked).toBe(true);
    expect(selected?.model.series[0]!.values.points[0]?.value).toBe(10);
    expect(canEditSelectedNativeChartData(state)).toBe(true);
    const beforeSource = JSON.stringify(state.document.sourcePackage);
    const beforeWorkbook = workbookEntries(
      doc.sourcePackage!.parts[WORKBOOK_PATH]!.data,
    );

    let draft = createNativeChartDataDraft(selected!.model);
    draft = setNativeChartDataSeriesName(draft, 0, "Revenue");
    draft = setNativeChartDataCategory(draft, 0, "Q1 updated");
    draft = setNativeChartDataValue(draft, 0, 2, "99");

    const staged = updateSelectedNativeChartData(state, draft);
    expect(staged).not.toBe(state);
    expect(staged.document.nativeChartDataIntent).toMatchObject({
      ownerPath: "word/document.xml",
      draft: { kind: "barChart", pointCount: 4 },
    });
    expect(JSON.stringify(staged.document.sourcePackage)).toBe(beforeSource);
    expect(JSON.stringify(state.document.sourcePackage)).toBe(beforeSource);
    expect(getResizableNativeChart(staged)).toBeNull();
    expect(updateSelectedNativeChartData(staged, draft)).toBe(staged);

    const paragraph = getParagraphs(staged).find((candidate) =>
      candidate.runs.some((run) => run.kind === "opaque"),
    )!;
    const run = paragraph.runs.find((item) => item.kind === "opaque");
    if (run?.kind !== "opaque") throw Error("Expected opaque run");
    const preview = resolveNativeChartPreviewModel(
      staged.document,
      paragraph.id,
      run.opaque,
    );
    expect(preview?.series[0]?.name).toBe("Revenue");
    expect(preview?.series[0]?.values.points[2]?.value).toBe(99);
    expect(preview?.series[0]?.categories?.points[0]?.value).toBe("Q1 updated");

    const output = await exportEditorDocumentToDocxPreservingSource(
      staged.document,
    );
    const captured = await captureDocxSourcePackage(output);
    const capturedChart = captured.parts[CHART_PATH]!;
    if (capturedChart.kind !== "xml") throw Error("Expected chart XML");
    const projected = parseNativeChart(capturedChart.data);
    expect(projected.kind).toBe("projected");
    if (projected.kind !== "projected") throw Error(projected.reason);
    expect(projected.chart.series[0]).toMatchObject({
      name: "Revenue",
      values: {
        formula: "Sheet1!$B$2:$B$5",
        points: [
          { index: 0, value: 10 },
          { index: 1, value: 20 },
          { index: 2, value: 99 },
          { index: 3, value: 40 },
        ],
      },
    });
    expect(projected.chart.series[0]!.categories?.points[0]?.value).toBe(
      "Q1 updated",
    );
    expect(capturedChart.data).toContain("Sheet1!$B$2:$B$5");

    const capturedWorkbook = captured.parts[WORKBOOK_PATH]!;
    expect(capturedWorkbook.kind).toBe("binary");
    if (capturedWorkbook.kind !== "binary") throw Error("Expected workbook");
    const afterWorkbook = workbookEntries(capturedWorkbook.data);
    expect(afterWorkbook["xl/styles.xml"]).toEqual(
      beforeWorkbook["xl/styles.xml"],
    );
    expect(afterWorkbook["docProps/custom.xml"]).toEqual(
      beforeWorkbook["docProps/custom.xml"],
    );
    const sheet = strFromU8(afterWorkbook["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain(">Revenue</t>");
    expect(sheet).toContain(">Q1 updated</t>");
    expect(sheet).toContain('<c r="B4"><v>99</v></c>');

    const reopened = createEditorStateFromDocument(
      await importDocxInWorker(output),
    );
    expect(reopened.document.nativeChartDataIntent).toBeUndefined();
    const reopenedSelected = selectChart(reopened);
    const selectedAfter = getSelectedNativeChartData(reopenedSelected);
    expect(selectedAfter?.model.series[0]?.name).toBe("Revenue");
    expect(selectedAfter?.model.series[0]?.values.points[2]?.value).toBe(99);
    expect(
      workbookEntries(
        reopened.document.sourcePackage!.parts[WORKBOOK_PATH]!.data,
      )["xl/worksheets/sheet1.xml"],
    ).toEqual(afterWorkbook["xl/worksheets/sheet1.xml"]);
    expect(state.document.nativeChartDataIntent).toBeUndefined();
  });

  it("clears a pending intent when the draft reverts to the source data", async () => {
    const { state } = await selectedImportedState();
    const original = getSelectedNativeChartData(state)!.model;
    const changedDraft = setNativeChartDataValue(
      createNativeChartDataDraft(original),
      0,
      0,
      "77",
    );
    const staged = updateSelectedNativeChartData(state, changedDraft);
    expect(staged.document.nativeChartDataIntent).toBeDefined();
    const reverted = updateSelectedNativeChartData(
      staged,
      createNativeChartDataDraft(original),
    );
    expect(reverted).not.toBe(staged);
    expect(reverted.document.nativeChartDataIntent).toBeUndefined();
    const output = await exportEditorDocumentToDocxPreservingSource(
      reverted.document,
    );
    const captured = await captureDocxSourcePackage(output);
    const chart = captured.parts[CHART_PATH]!;
    if (chart.kind !== "xml") throw Error("Expected chart XML");
    expect(chart.data).toBe(
      state.document.sourcePackage!.parts[CHART_PATH]!.data,
    );
  });

  it("rejects stale, tampered, conflicting and source-less intents on export", async () => {
    const { state } = await selectedImportedState();
    const original = getSelectedNativeChartData(state)!.model;
    const staged = updateSelectedNativeChartData(
      state,
      setNativeChartDataValue(createNativeChartDataDraft(original), 0, 0, "61"),
    );
    const intent = staged.document.nativeChartDataIntent!;
    await expect(
      exportEditorDocumentToDocxPreservingSource({
        ...staged.document,
        nativeChartDataIntent: {
          ...intent,
          draft: { ...intent.draft, pointCount: 99 },
        },
      }),
    ).rejects.toThrow();
    await expect(
      exportEditorDocumentToDocxPreservingSource({
        ...staged.document,
        nativeChartDataIntent: { ...intent, signature: "tampered" },
      }),
    ).rejects.toThrow();
    await expect(
      exportEditorDocumentToDocxPreservingSource({
        ...staged.document,
        nativeChartDataIntent: { ...intent, ownerPath: "word/header1.xml" },
      }),
    ).rejects.toThrow();
    await expect(
      exportEditorDocumentToDocxPreservingSource({
        ...staged.document,
        nativeChartResizeIntent: {
          ownerPath: intent.ownerPath,
          ordinal: intent.ordinal,
          signature: intent.signature,
          paragraphId: intent.paragraphId,
          runId: intent.runId,
          cx: 4762500,
          cy: 3571875,
        },
      }),
    ).rejects.toThrow();
    await expect(
      exportEditorDocumentToDocxPreservingSource({
        ...staged.document,
        sourcePackage: undefined,
      }),
    ).rejects.toThrow("Chart mutation source missing");
  });

  it("keeps ineligible source charts read-only", async () => {
    const { state } = await selectedImportedState({
      unsupportedFormula: true,
    });
    expect(canEditSelectedNativeChartData(state)).toBe(false);
    const draft = {
      kind: "barChart" as const,
      pointCount: 1,
      series: [
        {
          index: 0,
          order: 0,
          name: "Sales",
          values: ["99"],
          categories: [""],
        },
      ],
    };
    expect(updateSelectedNativeChartData(state, draft)).toBe(state);
  });

  it("stages, previews and exports combo chart data into both groups and workbook columns", async () => {
    const series = [
      { name: "Sales", values: [10, 20, 30, 40] },
      { name: "Costs", values: [4, 8, 6, 9] },
      { name: "Margin", values: [15, 25, 35, 45] },
    ];
    const { doc, state } = await selectedImportedState({
      series,
      combo: { lineAxes: "secondary" },
    });
    const selected = getSelectedNativeChartData(state);
    expect(selected?.sourceBacked).toBe(true);
    expect(selected?.model.kind).toBe("barChart");
    expect(selected?.model.series.map((entry) => entry.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    expect(selected?.model.series.map((entry) => entry.secondary)).toEqual([
      undefined,
      undefined,
      true,
    ]);
    expect(canEditSelectedNativeChartData(state)).toBe(true);
    const beforeSource = JSON.stringify(state.document.sourcePackage);
    const beforeWorkbook = workbookEntries(
      doc.sourcePackage!.parts[WORKBOOK_PATH]!.data,
    );

    let draft = createNativeChartDataDraft(selected!.model);
    draft = setNativeChartDataSeriesName(draft, 0, "Revenue");
    draft = setNativeChartDataCategory(draft, 1, "Q2 updated");
    draft = setNativeChartDataValue(draft, 1, 2, "88");
    draft = setNativeChartDataSeriesName(draft, 2, "Profit");
    draft = setNativeChartDataValue(draft, 2, 3, "77.5");

    const staged = updateSelectedNativeChartData(state, draft);
    expect(staged).not.toBe(state);
    expect(staged.document.nativeChartDataIntent).toMatchObject({
      ownerPath: "word/document.xml",
      draft: { kind: "barChart", pointCount: 4 },
    });
    expect(JSON.stringify(staged.document.sourcePackage)).toBe(beforeSource);
    expect(JSON.stringify(state.document.sourcePackage)).toBe(beforeSource);

    const paragraph = getParagraphs(staged).find((candidate) =>
      candidate.runs.some((run) => run.kind === "opaque"),
    )!;
    const run = paragraph.runs.find((item) => item.kind === "opaque");
    if (run?.kind !== "opaque") throw Error("Expected opaque run");
    const preview = resolveNativeChartPreviewModel(
      staged.document,
      paragraph.id,
      run.opaque,
    );
    expect(preview?.kind).toBe("barChart");
    expect(preview?.series.map((entry) => entry.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    expect(preview?.series.map((entry) => entry.secondary)).toEqual([
      undefined,
      undefined,
      true,
    ]);
    expect(preview?.secondaryAxis).toEqual({
      scale: { min: 0, max: 60 },
      numberFormat: "0.0",
    });
    expect(preview?.series[1]?.name).toBe("Costs");
    expect(preview?.series[1]?.values.points[2]?.value).toBe(88);
    expect(preview?.series[2]?.name).toBe("Profit");
    expect(preview?.series[2]?.values.points[3]?.value).toBe(77.5);

    const output = await exportEditorDocumentToDocxPreservingSource(
      staged.document,
    );
    const captured = await captureDocxSourcePackage(output);
    const capturedChart = captured.parts[CHART_PATH]!;
    if (capturedChart.kind !== "xml") throw Error("Expected chart XML");
    expect(capturedChart.data).toMatch(/<(?:c:)?barChart\b/);
    expect(capturedChart.data).toMatch(/<(?:c:)?lineChart\b/);
    expect(capturedChart.data).toContain('<c:axId val="50000003"/>');
    expect(capturedChart.data).toContain('<c:axId val="50000004"/>');
    expect(capturedChart.data).toContain('<c:max val="60"/>');
    expect(capturedChart.data).toContain(
      '<c:scaling><c:max val="60"/><c:min val="0"/></c:scaling>',
    );
    const projected = parseNativeChart(capturedChart.data);
    expect(projected.kind).toBe("projected");
    if (projected.kind !== "projected") throw Error(projected.reason);
    expect(projected.chart.kind).toBe("barChart");
    expect(projected.chart.secondaryAxis).toEqual({
      scale: { min: 0, max: 60 },
      numberFormat: "0.0",
    });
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
    expect(projected.chart.series[0]).toMatchObject({
      name: "Revenue",
      values: {
        formula: "Sheet1!$B$2:$B$5",
        points: [
          { index: 0, value: 10 },
          { index: 1, value: 20 },
          { index: 2, value: 30 },
          { index: 3, value: 40 },
        ],
      },
    });
    expect(projected.chart.series[1]).toMatchObject({
      name: "Costs",
      values: {
        formula: "Sheet1!$C$2:$C$5",
        points: [
          { index: 0, value: 4 },
          { index: 1, value: 8 },
          { index: 2, value: 88 },
          { index: 3, value: 9 },
        ],
      },
    });
    expect(projected.chart.series[2]).toMatchObject({
      name: "Profit",
      values: {
        formula: "Sheet1!$D$2:$D$5",
        points: [
          { index: 0, value: 15 },
          { index: 1, value: 25 },
          { index: 2, value: 35 },
          { index: 3, value: 77.5 },
        ],
      },
    });
    expect(projected.chart.series[0]!.categories?.points[1]?.value).toBe(
      "Q2 updated",
    );
    expect(projected.chart.series[2]!.categories?.points[1]?.value).toBe(
      "Q2 updated",
    );

    const capturedWorkbook = captured.parts[WORKBOOK_PATH]!;
    expect(capturedWorkbook.kind).toBe("binary");
    if (capturedWorkbook.kind !== "binary") throw Error("Expected workbook");
    const afterWorkbook = workbookEntries(capturedWorkbook.data);
    expect(afterWorkbook["xl/styles.xml"]).toEqual(
      beforeWorkbook["xl/styles.xml"],
    );
    expect(afterWorkbook["docProps/custom.xml"]).toEqual(
      beforeWorkbook["docProps/custom.xml"],
    );
    const sheet = strFromU8(afterWorkbook["xl/worksheets/sheet1.xml"]!);
    expect(sheet).toContain(">Revenue</t>");
    expect(sheet).toContain(">Profit</t>");
    expect(sheet).toContain(">Q2 updated</t>");
    expect(sheet).toContain('<c r="C4"><v>88</v></c>');
    expect(sheet).toContain('<c r="D5"><v>77.5</v></c>');

    const reopened = createEditorStateFromDocument(
      await importDocxInWorker(output),
    );
    expect(reopened.document.nativeChartDataIntent).toBeUndefined();
    const selectedAfter = getSelectedNativeChartData(selectChart(reopened));
    expect(selectedAfter?.model.kind).toBe("barChart");
    expect(selectedAfter?.model.secondaryAxis).toEqual({
      scale: { min: 0, max: 60 },
      numberFormat: "0.0",
    });
    expect(selectedAfter?.model.series.map((entry) => entry.plotAs)).toEqual([
      undefined,
      undefined,
      "line",
    ]);
    expect(selectedAfter?.model.series.map((entry) => entry.secondary)).toEqual([
      undefined,
      undefined,
      true,
    ]);
    expect(selectedAfter?.model.series[1]?.values.points[2]?.value).toBe(88);
    expect(selectedAfter?.model.series[2]?.name).toBe("Profit");
    expect(
      workbookEntries(
        reopened.document.sourcePackage!.parts[WORKBOOK_PATH]!.data,
      )["xl/worksheets/sheet1.xml"],
    ).toEqual(afterWorkbook["xl/worksheets/sheet1.xml"]);
  });
});
