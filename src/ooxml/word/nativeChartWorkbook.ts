import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import { strFromU8, unzipSync } from "fflate";
import { parseOpcRelationships } from "@/ooxml/opc/packageXml.js";

import { decodeBase64Bytes, pathKey } from "./nativeChartWorkbookEncoding.js";
import {
  MAX_ROWS,
  MAX_COLUMNS,
  cellReference,
  parseSheetCellReference,
  hasControlCharacters,
  type ParsedChartFormulaCell,
} from "./nativeChartWorkbookFormula.js";

export {
  decodeBase64Bytes,
  encodeBase64Bytes,
} from "./nativeChartWorkbookEncoding.js";
export {
  parseChartFormula,
  type ParsedChartFormulaCell,
  type ParsedChartFormulaRange,
} from "./nativeChartWorkbookFormula.js";
export {
  patchNativeWorkbookEntries,
  type NativeWorkbookPatchResult,
} from "./nativeChartWorkbookArchive.js";

const SPREADSHEET_NS =
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAX_SHEET_XML = 20_000_000;
const MAX_WORKBOOK_XML = 4_000_000;
const MAX_WORKBOOK_BYTES = 64_000_000;
const MAX_CELL_TEXT = 32_767;

export type CellWriteValue =
  | { kind: "blank" }
  | { kind: "number"; value: number }
  | { kind: "string"; value: string };

export interface SheetCellWrite extends ParsedChartFormulaCell {
  value: CellWriteValue;
}

export interface NativeWorkbookSheet {
  name: string;
  path: string;
}

export interface NativeWorkbookPackage {
  bytes: Uint8Array;
  entries: Record<string, Uint8Array>;
  sheets: NativeWorkbookSheet[];
}

export type NativeWorkbookReadResult =
  | { kind: "ok"; workbook: NativeWorkbookPackage }
  | { kind: "unsupported"; reason: string };

export type NativeWorkbookSheetPatchResult =
  { kind: "ok"; sheetXml: string } | { kind: "unsupported"; reason: string };

function textOf(bytes: Uint8Array): string {
  return strFromU8(bytes);
}

function parseXmlDocument(xml: string, reason: string): XmlDocument {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(xml)) {
    throw new Error(reason);
  }
  return new DOMParser({
    onError: (): never => {
      throw new Error(reason);
    },
  }).parseFromString(xml, "application/xml");
}

function elementChildren(parent: XmlElement): XmlElement[] {
  const result: XmlElement[] = [];
  for (let i = 0; i < parent.childNodes.length; i += 1) {
    const node = parent.childNodes[i];
    if (node && node.nodeType === 1) result.push(node as XmlElement);
  }
  return result;
}

function spreadsheetChildren(parent: XmlElement, name?: string): XmlElement[] {
  return elementChildren(parent).filter(
    (node) =>
      node.namespaceURI === SPREADSHEET_NS &&
      (name === undefined || node.localName === name),
  );
}

function relationshipsPathFor(partPath: string): string {
  const slash = partPath.lastIndexOf("/");
  if (slash < 0) return `_rels/${partPath}.rels`;
  return `${partPath.slice(0, slash)}/_rels/${partPath.slice(slash + 1)}.rels`;
}

function resolveRelationshipId(
  element: XmlElement,
  attributeName: string,
): string | undefined {
  const direct = element.getAttributeNS(R, attributeName);
  if (direct) return direct;
  for (let i = 0; i < element.attributes.length; i += 1) {
    const attribute = element.attributes.item(i);
    if (
      attribute &&
      attribute.namespaceURI === R &&
      attribute.localName === attributeName
    ) {
      return attribute.value;
    }
  }
  return undefined;
}

function readWorkbook(bytes: Uint8Array): NativeWorkbookReadResult {
  if (bytes.length === 0 || bytes.length > MAX_WORKBOOK_BYTES) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  let unpacked: Record<string, Uint8Array>;
  try {
    unpacked = unzipSync(bytes);
  } catch {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  const entries: Record<string, Uint8Array> = {};
  for (const [rawPath, data] of Object.entries(unpacked)) {
    if (rawPath.endsWith("/")) continue;
    const path = pathKey(rawPath);
    if (!path || Object.hasOwn(entries, path)) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    entries[path] = data;
  }

  let workbookPath = "xl/workbook.xml";
  const rootRelsBytes = entries["_rels/.rels"];
  if (rootRelsBytes) {
    const rootRelsXml = textOf(rootRelsBytes);
    let rootRels: ReturnType<typeof parseOpcRelationships>;
    try {
      parseXmlDocument(rootRelsXml, "malformed-workbook-package");
      rootRels = parseOpcRelationships(rootRelsXml);
    } catch {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    const officeDocument = rootRels.filter(
      (rel) =>
        rel.type === R + "/officeDocument" ||
        rel.type.endsWith("/officeDocument"),
    );
    if (officeDocument.length > 1) {
      return { kind: "unsupported", reason: "unsupported-workbook-package" };
    }
    if (officeDocument.length === 1) {
      const rel = officeDocument[0]!;
      if (rel.targetMode === "External") {
        return { kind: "unsupported", reason: "unsupported-workbook-package" };
      }
      const target = pathKey(
        rel.target.startsWith("/") ? rel.target : rel.target,
      );
      if (!target) {
        return { kind: "unsupported", reason: "unsupported-workbook-package" };
      }
      workbookPath = target;
    }
  }
  const workbookBytes = entries[workbookPath];
  if (!workbookBytes) {
    return { kind: "unsupported", reason: "missing-workbook-part" };
  }
  if (workbookBytes.length > MAX_WORKBOOK_XML) {
    return { kind: "unsupported", reason: "unsupported-workbook-package" };
  }
  let workbookDocument: XmlDocument;
  try {
    workbookDocument = parseXmlDocument(
      textOf(workbookBytes),
      "malformed-workbook-xml",
    );
  } catch {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  const workbookRoot =
    workbookDocument.documentElement as unknown as XmlElement | null;
  if (
    !workbookRoot ||
    workbookRoot.namespaceURI !== SPREADSHEET_NS ||
    workbookRoot.localName !== "workbook"
  ) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  const sheetsNode = spreadsheetChildren(workbookRoot, "sheets")[0];
  if (!sheetsNode) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  const relsPath = relationshipsPathFor(workbookPath);
  const relsBytes = entries[relsPath];
  if (!relsBytes) {
    return { kind: "unsupported", reason: "missing-workbook-relationships" };
  }
  let relationships: ReturnType<typeof parseOpcRelationships>;
  try {
    const relsXml = textOf(relsBytes);
    parseXmlDocument(relsXml, "malformed-workbook-relationships");
    relationships = parseOpcRelationships(relsXml);
  } catch {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  const relsById = new Map<string, (typeof relationships)[number]>();
  for (const rel of relationships) {
    if (relsById.has(rel.id)) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    relsById.set(rel.id, rel);
  }
  const sheets: NativeWorkbookSheet[] = [];
  const seenNames = new Set<string>();
  const seenPaths = new Set<string>();
  for (const sheetElement of spreadsheetChildren(sheetsNode, "sheet")) {
    const name = sheetElement.getAttribute("name");
    const relId = resolveRelationshipId(sheetElement, "id");
    if (!name || !relId) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    const rel = relsById.get(relId);
    if (
      !rel ||
      rel.targetMode === "External" ||
      !(rel.type === R + "/worksheet" || rel.type.endsWith("/worksheet"))
    ) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    const ownerDirectory = workbookPath.includes("/")
      ? workbookPath.slice(0, workbookPath.lastIndexOf("/") + 1)
      : "";
    const rawPath = rel.target.startsWith("/")
      ? rel.target.slice(1)
      : `${ownerDirectory}${rel.target}`;
    const path = pathKey(rawPath);
    if (!path || !entries[path]) {
      return { kind: "unsupported", reason: "missing-workbook-sheet" };
    }
    if (seenNames.has(name) || seenPaths.has(path)) {
      return { kind: "unsupported", reason: "duplicate-workbook-sheet" };
    }
    seenNames.add(name);
    seenPaths.add(path);
    sheets.push({ name, path });
  }
  if (sheets.length === 0) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  return { kind: "ok", workbook: { bytes, entries, sheets } };
}

export function readNativeWorkbook(base64: string): NativeWorkbookReadResult {
  const bytes = decodeBase64Bytes(base64);
  if (!bytes) {
    return { kind: "unsupported", reason: "invalid-workbook-base64" };
  }
  return readWorkbook(bytes);
}

export function resolveWorkbookSheet(
  workbook: NativeWorkbookPackage,
  sheetName: string,
): NativeWorkbookSheet | undefined {
  const exact = workbook.sheets.filter((sheet) => sheet.name === sheetName);
  if (exact.length === 1) return exact[0];
  const folded = workbook.sheets.filter(
    (sheet) => sheet.name.toLowerCase() === sheetName.toLowerCase(),
  );
  return folded.length === 1 ? folded[0] : undefined;
}

interface SheetCellState {
  row: number;
  col: number;
  element: XmlElement;
}

interface SheetState {
  cells: Map<string, SheetCellState>;
  rows: Map<number, XmlElement>;
}

function keyOf(row: number, col: number): string {
  return `${row}:${col}`;
}

function parseSheetState(sheetData: XmlElement): SheetState | undefined {
  const cells = new Map<string, SheetCellState>();
  const rows = new Map<number, XmlElement>();
  let lastRow = -1;
  for (const child of elementChildren(sheetData)) {
    if (child.namespaceURI !== SPREADSHEET_NS || child.localName !== "row") {
      return undefined;
    }
    const rawRow = child.getAttribute("r");
    let rowIndex: number;
    if (rawRow != null) {
      if (!/^[1-9]\d{0,6}$/.test(rawRow)) return undefined;
      rowIndex = Number(rawRow) - 1;
      if (rowIndex < 0 || rowIndex >= MAX_ROWS || rowIndex <= lastRow) {
        return undefined;
      }
    } else {
      rowIndex = lastRow + 1;
      if (rowIndex >= MAX_ROWS) return undefined;
    }
    lastRow = rowIndex;
    rows.set(rowIndex, child);
    let lastCol = -1;
    for (const cellElement of elementChildren(child)) {
      if (
        cellElement.namespaceURI !== SPREADSHEET_NS ||
        cellElement.localName !== "c"
      ) {
        continue;
      }
      const ref = cellElement.getAttribute("r");
      let cellRef: ParsedChartFormulaCell | undefined;
      if (ref != null) {
        cellRef = parseSheetCellReference(ref);
        if (!cellRef || cellRef.row !== rowIndex) return undefined;
        if (cellRef.col <= lastCol) return undefined;
      } else {
        const col = lastCol + 1;
        if (col >= MAX_COLUMNS) return undefined;
        cellRef = { row: rowIndex, col };
      }
      if (cellRef.col >= MAX_COLUMNS) return undefined;
      const key = keyOf(rowIndex, cellRef.col);
      if (cells.has(key)) return undefined;
      cells.set(key, {
        row: rowIndex,
        col: cellRef.col,
        element: cellElement,
      });
      lastCol = cellRef.col;
    }
  }
  return { cells, rows };
}

function createSpreadsheetElement(
  document: XmlDocument,
  root: XmlElement,
  localName: string,
): XmlElement {
  const prefix = root.prefix;
  return document.createElementNS(
    SPREADSHEET_NS,
    prefix ? `${prefix}:${localName}` : localName,
  ) as unknown as XmlElement;
}

function ensureExplicitRowReferences(
  rowElement: XmlElement,
  rowIndex: number,
): void {
  let lastCol = -1;
  for (const cellElement of elementChildren(rowElement)) {
    if (
      cellElement.namespaceURI !== SPREADSHEET_NS ||
      cellElement.localName !== "c"
    ) {
      continue;
    }
    const ref = cellElement.getAttribute("r");
    if (ref) {
      const parsed = parseSheetCellReference(ref);
      if (parsed) lastCol = parsed.col;
    } else {
      const col = lastCol + 1;
      cellElement.setAttribute("r", cellReference(rowIndex, col));
      lastCol = col;
    }
  }
}

function hasFormulaChild(cell: XmlElement): boolean {
  return elementChildren(cell).some(
    (child) =>
      child.localName === "f" &&
      (child.namespaceURI === SPREADSHEET_NS || child.namespaceURI == null),
  );
}

function validateCellText(value: string): boolean {
  if (value.length > MAX_CELL_TEXT) return false;
  return !hasControlCharacters(value, true);
}

function applyCellValue(
  document: XmlDocument,
  root: XmlElement,
  cell: XmlElement,
  value: CellWriteValue,
): string | undefined {
  if (hasFormulaChild(cell)) return "unsupported-formula-cell";
  const preservedLeading: XmlElement[] = [];
  const preservedTrailing: XmlElement[] = [];
  for (const child of elementChildren(cell)) {
    if (child.namespaceURI !== SPREADSHEET_NS) continue;
    if (
      child.localName === "v" ||
      child.localName === "is" ||
      child.localName === "f"
    ) {
      continue;
    }
    if (child.localName === "extLst") preservedTrailing.push(child);
    else preservedLeading.push(child);
  }
  for (const child of elementChildren(cell)) cell.removeChild(child);
  for (const child of preservedLeading) cell.appendChild(child);
  if (cell.hasAttribute("t")) cell.removeAttribute("t");
  if (value.kind === "number") {
    if (!Number.isFinite(value.value)) return "invalid-number-cell";
    const v = createSpreadsheetElement(document, root, "v");
    const serialized = Object.is(value.value, -0) ? "0" : String(value.value);
    v.appendChild(document.createTextNode(serialized));
    cell.appendChild(v);
  } else if (value.kind === "string") {
    if (!validateCellText(value.value)) return "unsupported-string-cell";
    cell.setAttribute("t", "inlineStr");
    const is = createSpreadsheetElement(document, root, "is");
    const t = createSpreadsheetElement(document, root, "t");
    t.setAttributeNS(
      "http://www.w3.org/XML/1998/namespace",
      "xml:space",
      "preserve",
    );
    t.appendChild(document.createTextNode(value.value));
    is.appendChild(t);
    cell.appendChild(is);
  }
  for (const child of preservedTrailing) cell.appendChild(child);
  return undefined;
}

function insertChildCell(
  document: XmlDocument,
  root: XmlElement,
  row: XmlElement,
  cell: XmlElement,
  col: number,
): void {
  for (const child of elementChildren(row)) {
    if (child.namespaceURI === SPREADSHEET_NS && child.localName === "c") {
      const ref = parseSheetCellReference(child.getAttribute("r") ?? "");
      if (ref && ref.col > col) {
        row.insertBefore(cell, child);
        return;
      }
    } else if (
      child.namespaceURI === SPREADSHEET_NS &&
      child.localName === "extLst"
    ) {
      row.insertBefore(cell, child);
      return;
    }
  }
  row.appendChild(cell);
}

function insertSheetData(document: XmlDocument, root: XmlElement): XmlElement {
  const sheetData = createSpreadsheetElement(document, root, "sheetData");
  const successors = new Set([
    "sheetCalcPr",
    "sheetProtection",
    "protectedRanges",
    "scenarios",
    "autoFilter",
    "sortState",
    "dataConsolidate",
    "customSheetViews",
    "mergeCells",
    "phoneticPr",
    "conditionalFormatting",
    "dataValidations",
    "hyperlinks",
    "printOptions",
    "pageMargins",
    "pageSetup",
    "headerFooter",
    "rowBreaks",
    "colBreaks",
    "customProperties",
    "cellWatches",
    "ignoredErrors",
    "smartTags",
    "drawing",
    "drawingHF",
    "picture",
    "oleObjects",
    "controls",
    "webPublishItems",
    "tableParts",
    "extLst",
  ]);
  const next = elementChildren(root).find(
    (child) =>
      child.namespaceURI === SPREADSHEET_NS &&
      successors.has(child.localName ?? ""),
  );
  if (next) root.insertBefore(sheetData, next);
  else root.appendChild(sheetData);
  return sheetData;
}

function patchSheetXml(
  workbook: NativeWorkbookPackage,
  sheetPath: string,
  writes: readonly SheetCellWrite[],
): NativeWorkbookSheetPatchResult {
  const path = pathKey(sheetPath);
  const entry = path ? workbook.entries[path] : undefined;
  if (!entry) {
    return { kind: "unsupported", reason: "missing-workbook-entry" };
  }
  if (writes.length === 0) {
    return { kind: "ok", sheetXml: textOf(entry) };
  }
  if (entry.length > MAX_SHEET_XML) {
    return { kind: "unsupported", reason: "unsupported-sheet-xml" };
  }
  let document: XmlDocument;
  try {
    document = parseXmlDocument(textOf(entry), "malformed-sheet-xml");
  } catch {
    return { kind: "unsupported", reason: "malformed-sheet-xml" };
  }
  const root = document.documentElement as unknown as XmlElement | null;
  if (
    !root ||
    root.namespaceURI !== SPREADSHEET_NS ||
    root.localName !== "worksheet"
  ) {
    return { kind: "unsupported", reason: "not-worksheet" };
  }
  let sheetData = spreadsheetChildren(root, "sheetData")[0];
  if (!sheetData) {
    sheetData = insertSheetData(document, root);
  }
  const state = parseSheetState(sheetData);
  if (!state) {
    return { kind: "unsupported", reason: "unsupported-sheet-layout" };
  }
  const seenWrites = new Set<string>();
  const byRow = new Map<number, SheetCellWrite[]>();
  for (const write of writes) {
    if (
      !Number.isInteger(write.row) ||
      !Number.isInteger(write.col) ||
      write.row < 0 ||
      write.row >= MAX_ROWS ||
      write.col < 0 ||
      write.col >= MAX_COLUMNS
    ) {
      return { kind: "unsupported", reason: "invalid-cell-write" };
    }
    const key = keyOf(write.row, write.col);
    if (seenWrites.has(key)) {
      return { kind: "unsupported", reason: "duplicate-cell-write" };
    }
    seenWrites.add(key);
    const bucket = byRow.get(write.row);
    if (bucket) bucket.push(write);
    else byRow.set(write.row, [write]);
  }
  const newRowIndexes = Array.from(byRow.keys())
    .filter((row) => !state.rows.has(row))
    .sort((left, right) => left - right);
  if (newRowIndexes.length > 0) {
    for (const [rowIndex, rowElement] of state.rows) {
      if (!rowElement.getAttribute("r")) {
        rowElement.setAttribute("r", String(rowIndex + 1));
      }
    }
  }
  const sortedRows = Array.from(byRow.keys()).sort(
    (left, right) => left - right,
  );
  for (const rowIndex of sortedRows) {
    let rowElement = state.rows.get(rowIndex);
    if (!rowElement) {
      const created = createSpreadsheetElement(document, root, "row");
      created.setAttribute("r", String(rowIndex + 1));
      let inserted = false;
      for (const child of elementChildren(sheetData)) {
        if (
          child.namespaceURI === SPREADSHEET_NS &&
          child.localName === "row"
        ) {
          const raw = child.getAttribute("r");
          const existing = raw ? Number(raw) - 1 : undefined;
          if (existing !== undefined && existing > rowIndex) {
            sheetData.insertBefore(created, child);
            inserted = true;
            break;
          }
        }
      }
      if (!inserted) sheetData.appendChild(created);
      rowElement = created;
      state.rows.set(rowIndex, rowElement);
    }
    const rowWrites = byRow
      .get(rowIndex)!
      .slice()
      .sort((left, right) => left.col - right.col);
    const createsCell = rowWrites.some(
      (write) =>
        !state.cells.has(keyOf(rowIndex, write.col)) &&
        write.value.kind !== "blank",
    );
    if (createsCell) {
      ensureExplicitRowReferences(rowElement, rowIndex);
    }
    for (const write of rowWrites) {
      const key = keyOf(rowIndex, write.col);
      const existing = state.cells.get(key);
      if (existing) {
        const error = applyCellValue(
          document,
          root,
          existing.element,
          write.value,
        );
        if (error) return { kind: "unsupported", reason: error };
      } else {
        if (write.value.kind === "blank") continue;
        const cell = createSpreadsheetElement(document, root, "c");
        cell.setAttribute("r", cellReference(rowIndex, write.col));
        const error = applyCellValue(document, root, cell, write.value);
        if (error) return { kind: "unsupported", reason: error };
        insertChildCell(document, root, rowElement, cell, write.col);
        state.cells.set(key, {
          row: rowIndex,
          col: write.col,
          element: cell,
        });
      }
    }
  }
  return {
    kind: "ok",
    sheetXml: new XMLSerializer().serializeToString(document),
  };
}

export function patchNativeWorkbookSheet(
  workbook: NativeWorkbookPackage,
  sheetPath: string,
  writes: readonly SheetCellWrite[],
): NativeWorkbookSheetPatchResult {
  if (writes.length === 0) {
    const path = pathKey(sheetPath);
    const entry = path ? workbook.entries[path] : undefined;
    if (!entry) {
      return { kind: "unsupported", reason: "missing-workbook-entry" };
    }
    return { kind: "ok", sheetXml: textOf(entry) };
  }
  return patchSheetXml(workbook, sheetPath, writes);
}
