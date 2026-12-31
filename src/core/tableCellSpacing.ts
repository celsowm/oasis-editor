import type {
  EditorDocxWidthValue,
  EditorNamedStyle,
  EditorTableNode,
  EditorTableStyle,
} from "./model.js";
import { resolveEffectiveTableStyle } from "./tableStyleResolver.js";
import { PX_PER_POINT } from "./units.js";

/**
 * Resolve a `w:tblCellSpacing` value to CSS pixels. Numeric values are points
 * (the editor model's unit); strings may use `pt`, `px`, `auto`/`nil`, or a
 * percentage of the table width.
 */
export function parseTableCellSpacingPx(
  value: EditorDocxWidthValue | undefined,
  referenceWidthPx = 0,
): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.max(0, value * PX_PER_POINT);
  }
  if (typeof value !== "string") return 0;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed || trimmed === "auto" || trimmed === "nil") return 0;
  if (trimmed.endsWith("%")) {
    const percent = Number.parseFloat(trimmed.slice(0, -1));
    return Number.isFinite(percent) && referenceWidthPx > 0
      ? Math.max(0, (referenceWidthPx * percent) / 100)
      : 0;
  }
  if (trimmed.endsWith("pt")) {
    const points = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(points) ? Math.max(0, points * PX_PER_POINT) : 0;
  }
  if (trimmed.endsWith("px")) {
    const pixels = Number.parseFloat(trimmed.slice(0, -2));
    return Number.isFinite(pixels) ? Math.max(0, pixels) : 0;
  }
  const parsed = Number.parseFloat(trimmed);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

/** Resolve a table style's width (`w:tblW`) in CSS pixels. */
export function resolveTableWidthFromStylePx(
  style: EditorTableStyle | undefined,
  contentWidthPx: number,
): number {
  const raw = style?.width;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return Math.max(24, raw * PX_PER_POINT);
  }
  if (typeof raw === "string" && raw.trim().endsWith("%")) {
    const value = Number.parseFloat(raw.trim().slice(0, -1));
    if (Number.isFinite(value)) {
      return Math.max(24, contentWidthPx * (value / 100));
    }
  }
  return contentWidthPx;
}

export function resolveTableWidthPx(
  table: EditorTableNode,
  contentWidthPx: number,
  styles?: Record<string, EditorNamedStyle>,
): number {
  return resolveTableWidthFromStylePx(
    resolveEffectiveTableStyle(table, styles),
    contentWidthPx,
  );
}

/**
 * Effective `w:tblCellSpacing` per row. A row's `w:trPr/w:tblCellSpacing`
 * wins over its `w:tblPrEx` exception, which wins over the table value.
 */
export function resolveTableRowCellSpacingsPx(options: {
  table: EditorTableNode;
  tableStyle: EditorTableStyle | undefined;
  tableWidthPx: number;
}): number[] {
  const { table, tableStyle, tableWidthPx } = options;
  return table.rows.map((row) => {
    const value =
      row.style?.cellSpacing ??
      row.propertyExceptions?.cellSpacing ??
      tableStyle?.cellSpacing;
    return parseTableCellSpacingPx(value, tableWidthPx);
  });
}

export function resolveTableRowTableWidthPx(options: {
  table: EditorTableNode;
  rowIndex: number;
  contentWidthPx: number;
  fallbackTableWidthPx: number;
}): number {
  const { table, rowIndex, contentWidthPx, fallbackTableWidthPx } = options;
  const exceptionWidth = table.rows[rowIndex]?.propertyExceptions?.width;
  return exceptionWidth !== undefined
    ? resolveTableWidthFromStylePx({ width: exceptionWidth }, contentWidthPx)
    : fallbackTableWidthPx;
}

export interface RowColumnGeometry {
  columnWidths: number[];
  columnOffsets: number[];
}

/**
 * Horizontal cell geometry per row. Columns keep the shared grid unless a row
 * overrides cell spacing; that row's columns scale into the same table width
 * with its own spacing gaps.
 */
export function buildRowColumnGeometry(options: {
  baseColumnWidths: readonly number[];
  tableWidthPx: number;
  rowSpacingsPx: readonly number[];
  rowTableWidthsPx?: readonly number[];
}): RowColumnGeometry[] {
  const { baseColumnWidths, tableWidthPx, rowSpacingsPx, rowTableWidthsPx } =
    options;
  const count = baseColumnWidths.length;
  const baseSum = baseColumnWidths.reduce(
    (total, width): number => total + width,
    0,
  );
  return rowSpacingsPx.map((spacing, rowIndex): RowColumnGeometry => {
    const targetWidth = rowTableWidthsPx?.[rowIndex] ?? tableWidthPx;
    const budget = Math.max(count, targetWidth - (count + 1) * spacing);
    const scale =
      baseSum > 0 && Math.abs(budget - baseSum) > 1e-6 ? budget / baseSum : 1;
    const columnWidths = baseColumnWidths.map((width): number => width * scale);
    const columnOffsets: number[] = [spacing];
    for (let index = 0; index < count; index += 1) {
      columnOffsets[index + 1] =
        columnOffsets[index]! + columnWidths[index]! + spacing;
    }
    return { columnWidths, columnOffsets };
  });
}

export function buildTableRowOffsets(
  rowHeights: readonly number[],
  rowSpacingsPx: readonly number[],
): number[] {
  const rowOffsets: number[] = [];
  if (rowHeights.length === 0) return rowOffsets;
  let cumulativeY = rowSpacingsPx[0] ?? 0;
  for (let rowIndex = 0; rowIndex < rowHeights.length; rowIndex += 1) {
    rowOffsets[rowIndex] = cumulativeY;
    const current = rowSpacingsPx[rowIndex] ?? 0;
    const next =
      rowIndex + 1 < rowHeights.length
        ? (rowSpacingsPx[rowIndex + 1] ?? current)
        : current;
    cumulativeY += (rowHeights[rowIndex] ?? 0) + Math.max(current, next);
  }
  return rowOffsets;
}

export function resolveTableHeightFromRowOffsets(
  rowHeights: readonly number[],
  rowOffsets: readonly number[],
  rowSpacingsPx: readonly number[],
): number {
  if (rowHeights.length === 0) return 0;
  const last = rowHeights.length - 1;
  return (
    (rowOffsets[last] ?? 0) +
    (rowHeights[last] ?? 0) +
    (rowSpacingsPx[last] ?? 0)
  );
}
