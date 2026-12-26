import type { EditorDocxSourcePackage } from "@/core/model.js";
import {
  patchNativeWorkbookSheet,
  readNativeWorkbook,
  resolveWorkbookSheet,
  type SheetCellWrite,
  type CellWriteValue,
  type ParsedChartFormulaRange,
} from "./nativeChartWorkbook.js";
import { inspectDocxOpaqueObjects } from "./opaqueObjects.js";
import { fail } from "./nativeChartDataXml.js";
export interface PendingWorkbookWrites {
  bySheet: Map<string, Map<string, SheetCellWrite>>;
}

export function recordWrites(
  writes: PendingWorkbookWrites,
  range: ParsedChartFormulaRange | undefined,
  values: readonly CellWriteValue[],
): void {
  if (!range) return;
  if (range.cellCount !== values.length) fail("formula-cell-count-mismatch");
  let sheet = writes.bySheet.get(range.sheetName);
  if (!sheet) {
    sheet = new Map();
    writes.bySheet.set(range.sheetName, sheet);
  }
  for (let index = 0; index < values.length; index += 1) {
    const cell = range.cellAt(index);
    if (!cell) fail("formula-cell-count-mismatch");
    const key = `${cell.row}:${cell.col}`;
    const existing = sheet.get(key);
    if (
      existing &&
      JSON.stringify(existing.value) !== JSON.stringify(values[index])
    ) {
      fail("conflicting-workbook-write");
    }
    sheet.set(key, { ...cell, value: values[index]! });
  }
}

export function pendingWrites(
  source: EditorDocxSourcePackage,
  workbookPath: string | undefined,
  pending: PendingWorkbookWrites,
): Array<{ path: string; xml: string }> {
  if (pending.bySheet.size === 0) return [];
  if (!workbookPath) fail("missing-workbook");
  const workbookPart = Object.hasOwn(source.parts, workbookPath)
    ? source.parts[workbookPath]
    : undefined;
  if (
    !workbookPart ||
    workbookPart.kind !== "binary" ||
    workbookPart.encoding !== "base64"
  ) {
    fail("unsupported-workbook-part");
  }
  const read = readNativeWorkbook(workbookPart.data);
  if (read.kind !== "ok") fail(read.reason);
  const updates: Array<{ path: string; xml: string }> = [];
  for (const [sheetName, sheetWrites] of pending.bySheet) {
    const sheet = resolveWorkbookSheet(read.workbook, sheetName);
    if (!sheet) fail("missing-workbook-sheet");
    const patched = patchNativeWorkbookSheet(
      read.workbook,
      sheet.path,
      Array.from(sheetWrites.values()),
    );
    if (patched.kind !== "ok") fail(patched.reason);
    updates.push({ path: sheet.path, xml: patched.sheetXml });
  }
  updates.sort((left, right) => left.path.localeCompare(right.path));
  return updates;
}

export function assertExclusiveWorkbook(
  source: EditorDocxSourcePackage,
  object: {
    ownerPath: string;
    ordinal: number;
    signature: string;
    workbookPath?: string;
  },
): void {
  if (!object.workbookPath) return;
  for (const other of inspectDocxOpaqueObjects(source).objects) {
    if (
      other.ownerPath === object.ownerPath &&
      other.ordinal === object.ordinal &&
      other.signature === object.signature
    ) {
      continue;
    }
    if (other.partPaths.includes(object.workbookPath)) {
      fail("shared-workbook");
    }
  }
}

export function validateWorkbookRanges(
  source: EditorDocxSourcePackage,
  workbookPath: string | undefined,
  ranges: ParsedChartFormulaRange[],
): void {
  if (!workbookPath) fail("missing-workbook");
  const workbookPart = source.parts[workbookPath];
  if (
    !workbookPart ||
    workbookPart.kind !== "binary" ||
    workbookPart.encoding !== "base64"
  )
    fail("unsupported-workbook-part");
  const read = readNativeWorkbook(workbookPart.data);
  if (read.kind !== "ok") fail(read.reason);
  const checked = new Set<string>();
  for (const range of ranges) {
    const sheet = resolveWorkbookSheet(read.workbook, range.sheetName);
    if (!sheet) fail("missing-workbook-sheet");
    const cells = range.cells();
    const key =
      sheet.path +
      ":" +
      cells.map((cell) => `${cell.row}:${cell.col}`).join(",");
    if (checked.has(key)) continue;
    checked.add(key);
    // Probe the same constraints as a real write and discard the resulting XML.
    const writes: SheetCellWrite[] = cells.map((cell) => ({
      ...cell,
      value: { kind: "blank" },
    }));
    const patched = patchNativeWorkbookSheet(read.workbook, sheet.path, writes);
    if (patched.kind !== "ok") fail(patched.reason);
  }
}
