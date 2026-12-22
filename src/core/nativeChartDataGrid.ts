import type {
  NativeChartDataDraft,
  NativeChartDataDraftSeries,
} from "@/core/commands/nativeChartData.js";
import {
  addNativeChartDataPoint,
  addNativeChartDataSeries,
  setNativeChartDataCategory,
  setNativeChartDataSeriesName,
  setNativeChartDataValue,
} from "@/core/commands/nativeChartData.js";
import {
  NATIVE_CHART_MAX_POINTS,
  NATIVE_CHART_MAX_SERIES,
} from "@/ooxml/word/nativeChartModel.js";

/**
 * Pure grid operations over a chart data draft (OX-021 S). Grid layout for
 * category charts: row 0 is the header (series names), column 0 holds the
 * categories and column `s + 1` holds series `s`. Operations return a new
 * draft, or null when input is invalid or exceeds the bounded limits; they
 * never mutate the input and never evaluate formulas.
 */

const MAX_PASTE_CELLS = 100_000;

/** Parse TSV (preferred when a tab is present) or RFC-4180-ish CSV. */
export function parseDelimitedGrid(text: string): string[][] | null {
  if (typeof text !== "string" || text.length === 0 || text.length > 2_000_000)
    return null;
  const delimiter = text.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === delimiter) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (quoted) return null;
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  if (rows.length === 0) return null;
  const cells = rows.reduce((n, r) => n + r.length, 0);
  return cells <= MAX_PASTE_CELLS ? rows : null;
}

/**
 * Paste a parsed grid with its top-left cell at (row, column). Grows points
 * and series as needed within bounds. Scatter charts are not paste targets.
 */
export function pasteGridIntoDraft(
  draft: NativeChartDataDraft,
  row: number,
  column: number,
  grid: readonly (readonly string[])[],
): NativeChartDataDraft | null {
  if (draft.kind === "scatterChart") return null;
  if (!Number.isInteger(row) || !Number.isInteger(column)) return null;
  if (row < 0 || column < 0 || grid.length === 0) return null;
  const width = Math.max(...grid.map((r) => r.length));
  const neededPoints = Math.max(draft.pointCount, row + grid.length - 1);
  const neededSeries = Math.max(draft.series.length, column + width - 1);
  if (neededPoints > NATIVE_CHART_MAX_POINTS) return null;
  if (neededSeries > NATIVE_CHART_MAX_SERIES) return null;
  let next = draft;
  while (next.pointCount < neededPoints) {
    const grown = addNativeChartDataPoint(next);
    if (grown === next) return null;
    next = grown;
  }
  while (next.series.length < neededSeries) {
    const grown = addNativeChartDataSeries(next);
    if (grown === next) return null;
    next = grown;
  }
  for (let r = 0; r < grid.length; r += 1) {
    for (let c = 0; c < grid[r]!.length; c += 1) {
      const value = grid[r]![c]!;
      const gr = row + r;
      const gc = column + c;
      if (gr === 0 && gc === 0) continue;
      if (gr === 0) next = setNativeChartDataSeriesName(next, gc - 1, value);
      else if (gc === 0) next = setNativeChartDataCategory(next, gr - 1, value);
      else next = setNativeChartDataValue(next, gc - 1, gr - 1, value);
    }
  }
  return next;
}

/**
 * Swap row/column interpretation: each series becomes a category and each
 * category becomes a series. Series identities are reassigned in order, so
 * the result is only valid for authored (non-source-backed) drafts.
 */
export function transposeDraft(
  draft: NativeChartDataDraft,
): NativeChartDataDraft | null {
  if (draft.kind === "scatterChart") return null;
  const first = draft.series[0];
  if (!first) return null;
  const newSeriesCount = draft.pointCount;
  const newPoints = draft.series.length;
  if (
    newSeriesCount < 1 ||
    newPoints < 1 ||
    newSeriesCount > NATIVE_CHART_MAX_SERIES ||
    newPoints > NATIVE_CHART_MAX_POINTS
  )
    return null;
  const series: NativeChartDataDraftSeries[] = [];
  for (let p = 0; p < newSeriesCount; p += 1) {
    series.push({
      index: p,
      order: p,
      name: first.categories?.[p] || `Series ${p + 1}`,
      values: draft.series.map((s): string => s.values[p] ?? ""),
      categories: draft.series.map(
        (s, i): string => s.name || `Category ${i + 1}`,
      ),
    });
  }
  return { kind: draft.kind, pointCount: newPoints, series };
}

/** Move a series to a new position, keeping every series' identity. */
export function moveDraftSeries(
  draft: NativeChartDataDraft,
  from: number,
  to: number,
): NativeChartDataDraft | null {
  const n = draft.series.length;
  if (![from, to].every((i) => Number.isInteger(i) && i >= 0 && i < n))
    return null;
  if (from === to) return draft;
  const series = [...draft.series];
  const [moved] = series.splice(from, 1);
  series.splice(to, 0, moved!);
  return { ...draft, series };
}
