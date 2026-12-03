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
