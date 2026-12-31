import type { EditorDocxWidthValue } from "./model.js";

export interface TablePreferredCellEntry {
  rowIndex: number;
  visualColumnIndex: number;
  colSpan: number;
  width?: EditorDocxWidthValue;
}

type CellWidthPreference =
  { kind: "absolute"; width: number } | { kind: "percent"; percent: number };

function parseWidthPreference(
  width: EditorDocxWidthValue | undefined,
): CellWidthPreference | undefined {
  if (typeof width === "number" && Number.isFinite(width) && width > 0) {
    return { kind: "absolute", width };
  }
  if (typeof width === "string" && width.trim().endsWith("%")) {
    const percent = Number.parseFloat(width.trim().slice(0, -1));
    return Number.isFinite(percent) && percent > 0
      ? { kind: "percent", percent }
      : undefined;
  }
  return undefined;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

function overfullPercentShares(
  percentages: readonly number[],
  total: number,
  floor: number,
): number[] {
  let starved = 0;
  for (;;) {
    const room = Math.max(0, total - floor * starved);
    let used = 0;
    let short = 0;
    const widths = percentages.map((percent): number => {
      const width = Math.min((room * percent) / 100, room - used);
      if (width < floor || width <= 0) {
        short += 1;
        return floor;
      }
      used += width;
      return width;
    });
    if (short <= starved || starved >= percentages.length) return widths;
    starved = short;
  }
}

/**
 * Applies `w:tcW` percentage preferences to the shared grid. Each column takes
 * the largest single-cell percentage; a merged cell's percentage is shared by
 * columns that ask none of their own in grid proportion and grows every column
 * under it when they collectively fall short. Percentages summing to less than
 * 100 are scaled up as Word does; overfull shares run left to right.
 */
export function applyPercentageCellWidths(
  grid: readonly number[],
  entries: readonly TablePreferredCellEntry[],
  totalWidth: number,
): number[] | undefined {
  const count = grid.length;
  if (count === 0) return undefined;
  const percentages: Array<number | undefined> = Array.from(
    { length: count },
    () => undefined,
  );
  const merged: Array<{ start: number; span: number; percent: number }> = [];
  for (const entry of entries) {
    const preference = parseWidthPreference(entry.width);
    if (!preference) continue;
    if (preference.kind !== "percent") return undefined;
    const start = Math.max(0, Math.floor(entry.visualColumnIndex));
    const span = Math.max(1, Math.floor(entry.colSpan));
    if (start + span > count) return undefined;
    if (span === 1) {
      percentages[start] = Math.max(
        percentages[start] ?? 0,
        preference.percent,
      );
    } else {
      merged.push({ start, span, percent: preference.percent });
    }
  }
  for (const { start, span, percent } of merged) {
    const own = percentages
      .slice(start, start + span)
      .reduce<number>((total, value) => total + (value ?? 0), 0);
    const free = grid
      .slice(start, start + span)
      .reduce<number>(
        (total, width, index) =>
          percentages[start + index] === undefined ? total + width : total,
        0,
      );
    const rest = Math.max(0, percent - own);
    if (free > 0 && rest > 0) {
      for (let index = 0; index < span; index += 1) {
        const column = start + index;
        if (percentages[column] !== undefined) continue;
        percentages[column] = (rest * grid[column]!) / free;
      }
    } else if (own > 0 && rest > 0) {
      for (let index = 0; index < span; index += 1) {
        const column = start + index;
        percentages[column] = (percentages[column]! * percent) / own;
      }
    }
  }
  const resolved = percentages as number[];
  if (resolved.some((percent) => !Number.isFinite(percent) || percent <= 0)) {
    return undefined;
  }
  const total = sum(resolved);
  const base = sum(grid) > 0 ? sum(grid) : totalWidth;
  if (!(base > 0) || !Number.isFinite(total)) return undefined;
  if (total <= 100) {
    return resolved.map((percent): number => (base * percent) / total);
  }
  const floor = Math.min(2, base / count);
  return overfullPercentShares(resolved, base, floor);
}

function applyAbsoluteFallback(
  grid: readonly number[],
  entries: readonly TablePreferredCellEntry[],
): number[] {
  const widths = [...grid];
  for (const entry of entries) {
    const preference = parseWidthPreference(entry.width);
    if (!preference || preference.kind !== "absolute") continue;
    const start = Math.max(0, Math.floor(entry.visualColumnIndex));
    const span = Math.max(1, Math.floor(entry.colSpan));
    if (start + span > widths.length) continue;
    if (span === 1) {
      widths[start] = Math.max(widths[start] ?? 0, preference.width);
      continue;
    }
    const current = sum(widths.slice(start, start + span));
    if (current >= preference.width) continue;
    const deficit = preference.width - current;
    const weightTotal = sum(widths.slice(start, start + span));
    for (let index = 0; index < span; index += 1) {
      const column = start + index;
      const weight = weightTotal > 0 ? widths[column]! / weightTotal : 1 / span;
      widths[column] = widths[column]! + deficit * weight;
    }
  }
  return widths;
}

function consistentAbsoluteEdges(
  entries: readonly TablePreferredCellEntry[],
  count: number,
): number[] | undefined {
  const rows = new Map<number, TablePreferredCellEntry[]>();
  for (const entry of entries) {
    const row = rows.get(entry.rowIndex) ?? [];
    row.push(entry);
    rows.set(entry.rowIndex, row);
  }
  if (rows.size === 0) return undefined;
  const edges: Array<number | undefined> = Array.from(
    { length: count + 1 },
    () => undefined,
  );
  edges[0] = 0;
  for (const rowEntries of rows.values()) {
    const ordered = [...rowEntries].sort(
      (a, b) => a.visualColumnIndex - b.visualColumnIndex,
    );
    let column = 0;
    let x = 0;
    for (const entry of ordered) {
      const preference = parseWidthPreference(entry.width);
      if (!preference || preference.kind !== "absolute") return undefined;
      const start = Math.max(0, Math.floor(entry.visualColumnIndex));
      const span = Math.max(1, Math.floor(entry.colSpan));
      if (start !== column) return undefined;
      column += span;
      if (column > count) return undefined;
      x += preference.width;
      const previous = edges[column];
      if (previous !== undefined && Math.abs(previous - x) > 0.01) {
        return undefined;
      }
      edges[column] = x;
    }
    if (column !== count) return undefined;
  }
  const resolved: number[] = [];
  for (let index = 0; index <= count; index += 1) {
    const edge = edges[index];
    if (edge === undefined) return undefined;
    resolved.push(edge);
  }
  const widths: number[] = [];
  for (let index = 0; index < count; index += 1) {
    const width = resolved[index + 1]! - resolved[index]!;
    if (!(width > 0)) return undefined;
    widths.push(width);
  }
  return widths;
}

/**
 * Applies absolute and percentage `w:tcW` preferences to the preferred grid.
 * Consistent complete point-width rows replace the saved grid; otherwise a
 * per-column maximum (with merged deficits shared across covered columns) is
 * used. Percentage rows follow Word's column-share rules.
 */
export function applyCellWidthPreferences(
  grid: readonly number[],
  entries: readonly TablePreferredCellEntry[],
  totalWidth: number,
): { widths: number[]; percentageCells: boolean } {
  let hasAbsolute = false;
  let hasPercent = false;
  for (const entry of entries) {
    const preference = parseWidthPreference(entry.width);
    if (!preference) continue;
    if (preference.kind === "absolute") hasAbsolute = true;
    else hasPercent = true;
  }
  if (hasPercent && !hasAbsolute) {
    const widths = applyPercentageCellWidths(grid, entries, totalWidth);
    if (widths) return { widths, percentageCells: true };
  }
  if (hasAbsolute) {
    const consistent = consistentAbsoluteEdges(entries, grid.length);
    return {
      widths: consistent ?? applyAbsoluteFallback(grid, entries),
      percentageCells: false,
    };
  }
  return { widths: [...grid], percentageCells: false };
}
