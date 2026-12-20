import type {
  EditorNativeChartData,
  EditorParagraphNode,
  EditorState,
} from "@/core/model.js";
import type {
  ChartCache,
  ChartKind,
  NativeChartModel,
} from "@/ooxml/word/nativeChartModel.js";
import { DEFAULT_NATIVE_CHART_AXIS_IDS } from "@/ooxml/word/nativeChartModel.js";
import { getParagraphs, paragraphOffsetToPosition } from "@/core/model.js";
import { createEditorStyledRun } from "@/core/editorState.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import { isDocumentTextLocked } from "@/core/document/documentProtection.js";
import { fieldSelectionProtected } from "@/core/document/fieldMutation.js";
import {
  getStyleAtOffset,
  insertRunsAtOffset,
} from "@/core/document/paragraphRuns.js";
import { cloneParagraph } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import {
  deleteSelectionRange,
  getFocusParagraph,
  withSelection,
} from "@/core/selection/rangeEditing.js";

const CHART_DEFAULT_WIDTH = 480;
const CHART_DEFAULT_HEIGHT = 288;
const CHART_MIN_WIDTH = 120;
const CHART_MIN_HEIGHT = 100;
const CHART_MAX_EXTENT = 4096;
const SUPPORTED_KINDS: readonly ChartKind[] = [
  "barChart",
  "lineChart",
  "pieChart",
  "doughnutChart",
  "areaChart",
  "scatterChart",
];

export interface InsertNativeChartOptions {
  kind?: string;
  title?: string;
  width?: number;
  height?: number;
}

function stringCache(values: readonly string[]): ChartCache<string> {
  return {
    count: values.length,
    points: values.map((value, index) => ({ index, value })),
  };
}

function numberCache(values: readonly number[]): ChartCache<number> {
  return {
    count: values.length,
    points: values.map((value, index) => ({ index, value })),
  };
}

function normalizeKind(kind: string | undefined): ChartKind {
  return SUPPORTED_KINDS.includes(kind as ChartKind)
    ? (kind as ChartKind)
    : "barChart";
}

function boundedExtent(
  value: number | undefined,
  fallback: number,
  min: number,
): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(CHART_MAX_EXTENT, value!));
}

/**
 * Builds the default literal-cache model for one authored chart family. All
 * data lives in the model and is serialized as `c:strLit`/`c:numLit` caches;
 * no workbook relationship is created in slice F.
 */
export function createDefaultNativeChartModel(
  kind: ChartKind,
  title = "Chart",
): NativeChartModel {
  const base = {
    kind,
    ...(title.trim() ? { title } : {}),
    legendPosition: "r",
  };
  if (kind === "pieChart" || kind === "doughnutChart") {
    return {
      ...base,
      varyColors: true,
      axisIds: [],
      firstSliceAngle: 0,
      ...(kind === "doughnutChart" ? { holeSize: 50 } : {}),
      series: [
        {
          index: 0,
          order: 0,
          name: "Series 1",
          categories: stringCache(["Q1", "Q2", "Q3", "Q4"]),
          values: numberCache([35, 25, 20, 20]),
        },
      ],
    };
  }
  if (kind === "scatterChart") {
    const xValues = numberCache([1, 2, 3, 4, 5]);
    return {
      ...base,
      scatterStyle: "lineMarker",
      varyColors: false,
      axisIds: [...DEFAULT_NATIVE_CHART_AXIS_IDS],
      series: [
        {
          index: 0,
          order: 0,
          name: "Series 1",
          xValues: {
            count: xValues.count,
            points: xValues.points.map((point) => ({ ...point })),
          },
          values: numberCache([2, 4, 3, 5, 6]),
        },
        {
          index: 1,
          order: 1,
          name: "Series 2",
          xValues: {
            count: xValues.count,
            points: xValues.points.map((point) => ({ ...point })),
          },
          values: numberCache([1, 3, 2.5, 4, 5]),
        },
      ],
    };
  }
  const categories = stringCache(["Q1", "Q2", "Q3", "Q4"]);
  const grouping = kind === "barChart" ? "clustered" : "standard";
  const direction = kind === "barChart" ? "col" : undefined;
  return {
    ...base,
    ...(direction ? { direction } : {}),
    grouping,
    varyColors: false,
    axisIds: [...DEFAULT_NATIVE_CHART_AXIS_IDS],
    series: [
      {
        index: 0,
        order: 0,
        name: "Series 1",
        categories: {
          count: categories.count,
          points: categories.points.map((point) => ({ ...point })),
        },
        values: numberCache([12, 19, 14, 23]),
      },
      {
        index: 1,
        order: 1,
        name: "Series 2",
        categories: {
          count: categories.count,
          points: categories.points.map((point) => ({ ...point })),
        },
        values: numberCache([8, 15, 11, 17]),
      },
    ],
  };
}

export function createDefaultNativeChartData(
  options: InsertNativeChartOptions = {},
): EditorNativeChartData {
  const kind = normalizeKind(options.kind);
  const model = createDefaultNativeChartModel(kind, options.title);
  return {
    width: boundedExtent(options.width, CHART_DEFAULT_WIDTH, CHART_MIN_WIDTH),
    height: boundedExtent(
      options.height,
      CHART_DEFAULT_HEIGHT,
      CHART_MIN_HEIGHT,
    ),
    model,
  };
}

/**
 * Insert a new authored inline native chart at the current selection, replacing
 * any selected range. The run is a normal editable object run (`\uFFFC` +
 * nativeChart payload) rather than an opaque source fragment.
 */
export function insertNativeChartAtSelection(
  state: EditorState,
  options: InsertNativeChartOptions = {},
): EditorState {
  if (isDocumentTextLocked(state) || fieldSelectionProtected(state)) {
    return state;
  }
  const collapsedState = isSelectionCollapsed(state.selection)
    ? state
    : deleteSelectionRange(state);
  if (!isSelectionCollapsed(state.selection) && collapsedState === state) {
    return state;
  }
  const { paragraph, index, offset } = getFocusParagraph(collapsedState);
  const chart = createDefaultNativeChartData(options);
  const insertedRun = createEditorStyledRun(
    "\uFFFC",
    getStyleAtOffset(paragraph, offset),
    undefined,
    undefined,
    chart,
  );
  const nextParagraph = insertRunsAtOffset(paragraph, offset, [insertedRun]);
  const paragraphs = getParagraphs(collapsedState);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode =>
      candidateIndex === index ? nextParagraph : cloneParagraph(candidate),
  );
  return cloneStateWithParagraphs(
    collapsedState,
    nextParagraphs,
    withSelection(paragraphOffsetToPosition(nextParagraph, offset + 1)),
  );
}
