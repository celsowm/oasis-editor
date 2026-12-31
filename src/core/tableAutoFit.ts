import type { TableCellLayoutEntry } from "./tableLayout.js";

/**
 * Pure column-width distribution for Word's "AutoFit to Contents".
 *
 * Each column reports a `min` (its longest unbreakable content plus cell
 * chrome) and a `max` (its content laid on one line plus chrome). The result
 * never goes below `min`; when every column fits on one line the widths are the
 * `max` values; otherwise the space left after the minimums is shared in
 * proportion to each column's willingness to grow (`max - min`).
 *
 * Observed WordCraft behavior (scripts/wordcraft-oracle): short content keeps
 * natural widths, one wide column does not steal width from the others, and
 * content that cannot wrap makes the table wider than the available space.
 */
export interface AutoFitColumn {
  min: number;
  max: number;
}

/** Measure per-column content constraints before sharing or fitting the grid. */
export function measureAutoFitColumns(
  entries: readonly TableCellLayoutEntry[],
  count: number,
  grid: readonly number[] | undefined,
  spacing: number,
  measure: (entry: TableCellLayoutEntry) => AutoFitColumn,
): AutoFitColumn[] {
  const columns = Array.from({ length: count }, () => ({ min: 1, max: 1 }));
  const ordered = [...entries].sort((a, b) => a.colSpan - b.colSpan);
  for (const entry of ordered) {
    const { visualColumnIndex: start, colSpan } = entry;
    const measured = measure(entry);
    const covered = columns.slice(start, start + colSpan);
    const gap = (colSpan - 1) * spacing;
    const weights = covered.map((_, index) =>
      Math.max(0, grid?.[start + index] ?? 0),
    );
    const total = sum(weights);
    for (const key of ["min", "max"] as const) {
      const deficit =
        measured[key] - gap - sum(covered.map((column) => column[key]));
      if (deficit <= 0) continue;
      covered.forEach((column, index) => {
        column[key] +=
          deficit * (total > 0 ? weights[index]! / total : 1 / colSpan);
        column.max = Math.max(column.min, column.max);
      });
    }
  }
  return columns;
}

/** Apply single-cell constraints first, then grow only the columns covered by each span. */
export function resolveAutoFitContentWidths(
  entries: readonly TableCellLayoutEntry[],
  count: number,
  available: number,
  grid: readonly number[] | undefined,
  spacing: number,
  measure: (entry: TableCellLayoutEntry) => AutoFitColumn,
): number[] {
  return distributeAutoFitWidths(
    measureAutoFitColumns(entries, count, grid, spacing, measure),
    available,
  );
}

/**
 * Word's non-automatic AutoFit pass: keep the preferred grid, but no column
 * may fall below its longest unbreakable word. Donors above their own minimum
 * give up space proportionally (or equally across percentage-sized columns).
 */
export function resolvePreferredAutoFitWidths(
  columns: readonly AutoFitColumn[],
  preferred: readonly number[],
  available: number,
  percentageCells = false,
): number[] {
  if (columns.length !== preferred.length || !(available > 0)) {
    return [...preferred];
  }
  const widths = preferred.map((width, index) =>
    Math.max(1, finiteOr(width, columns[index]!.min)),
  );
  const minimums = columns.map((column) =>
    Math.max(1, finiteOr(column.min, 1)),
  );
  const short = widths.reduce(
    (total, width, index) => total + Math.max(0, minimums[index]! - width),
    0,
  );
  if (short < 0.01) return widths;
  if (percentageCells) {
    const rooms = widths
      .map((width, index) => width - minimums[index]!)
      .filter((room) => room > 0)
      .sort((a, b) => a - b);
    let remaining = short;
    let share = 0;
    for (let index = 0; index < rooms.length; index += 1) {
      share = remaining / (rooms.length - index);
      if (share <= rooms[index]!) break;
      remaining -= rooms[index]!;
    }
    return widths.map((width, index) =>
      width < minimums[index]!
        ? minimums[index]!
        : width - Math.min(width - minimums[index]!, share),
    );
  }
  const total = sum(widths);
  const room = total - sum(minimums);
  const more = widths.reduce(
    (value, width, index) => value + Math.max(0, width - minimums[index]!),
    0,
  );
  const scale = more > 0 ? Math.min(1, Math.max(0, room / more)) : 0;
  const fitted = widths.map(
    (width, index) =>
      minimums[index]! + Math.max(0, width - minimums[index]!) * scale,
  );
  const fittedTotal = sum(fitted);
  const cap = Math.max(available, total);
  return fittedTotal > cap
    ? fitted.map((width) => (width * cap) / fittedTotal)
    : fitted;
}

export function distributeAutoFitWidths(
  columns: readonly AutoFitColumn[],
  available: number,
  floor = 1,
): number[] {
  const safe = columns.map((column): AutoFitColumn => {
    const min = Math.max(floor, finiteOr(column.min, floor));
    return { min, max: Math.max(min, finiteOr(column.max, min)) };
  });
  const totalMax = sum(safe.map((column): number => column.max));
  const totalMin = sum(safe.map((column): number => column.min));
  if (!(available > 0) || totalMax <= available) {
    return safe.map((column): number => column.max);
  }
  if (totalMin >= available) {
    return safe.map((column): number => column.min);
  }
  const growth = totalMax - totalMin;
  const spare = available - totalMin;
  return safe.map(
    (column): number =>
      column.min + (spare * (column.max - column.min)) / growth,
  );
}

/** Scales `widths` so they add up to `available` (AutoFit to Window). */
export function scaleWidthsToAvailable(
  widths: readonly number[],
  available: number,
  floor = 1,
): number[] {
  const safe = widths.map((width): number =>
    Math.max(floor, finiteOr(width, floor)),
  );
  const total = sum(safe);
  if (!(available > 0) || total <= 0) return safe;
  return safe.map((width): number => (width * available) / total);
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value): number => total + value, 0);
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}
