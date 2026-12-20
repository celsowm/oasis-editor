import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import { strFromU8, strToU8, unzipSync } from "fflate";
import { parseOpcRelationships } from "@/ooxml/opc/packageXml.js";

const SPREADSHEET_NS =
  "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const MAX_SHEET_XML = 20_000_000;
const MAX_WORKBOOK_XML = 4_000_000;
const MAX_WORKBOOK_BYTES = 64_000_000;
const MAX_ROWS = 1_048_576;
const MAX_COLUMNS = 16_384;
const MAX_CELL_TEXT = 32_767;
const MAX_FORMULA_CELLS = 10_000;

export type CellWriteValue =
  | { kind: "blank" }
  | { kind: "number"; value: number }
  | { kind: "string"; value: string };

export interface ParsedChartFormulaCell {
  row: number;
  col: number;
}

export interface ParsedChartFormulaRange {
  sheetName: string;
  start: ParsedChartFormulaCell;
  end: ParsedChartFormulaCell;
  cellCount: number;
  cellAt(index: number): ParsedChartFormulaCell | undefined;
  cells(): ParsedChartFormulaCell[];
}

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

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const BASE64_DECODE: Int16Array = ((): Int16Array => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

function decodeBase64(value: string): Uint8Array | undefined {
  if (value.length === 0 || value.length % 4 !== 0) return undefined;
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(value)) return undefined;
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (padding > 0 && value.length < 4) return undefined;
  const output = new Uint8Array((value.length / 4) * 3 - padding);
  let out = 0;
  for (let i = 0; i < value.length; i += 4) {
    const a = BASE64_DECODE[value.charCodeAt(i)]!;
    const b = BASE64_DECODE[value.charCodeAt(i + 1)]!;
    const cChar = value[i + 2]!;
    const dChar = value[i + 3]!;
    const c = cChar === "=" ? 0 : BASE64_DECODE[cChar.charCodeAt(0)]!;
    const d = dChar === "=" ? 0 : BASE64_DECODE[dChar.charCodeAt(0)]!;
    if (a < 0 || b < 0 || c < 0 || d < 0) return undefined;
    if (cChar === "=" && dChar !== "=") return undefined;
    if (cChar === "=" && i + 4 !== value.length) return undefined;
    if (dChar === "=" && i + 4 !== value.length) return undefined;
    output[out++] = (a << 2) | (b >> 4);
    if (cChar !== "=") output[out++] = ((b & 0x0f) << 4) | (c >> 2);
    if (dChar !== "=") output[out++] = ((c & 0x03) << 6) | d;
  }
  return output;
}

export function decodeBase64Bytes(value: string): Uint8Array | undefined {
  return decodeBase64(value);
}

export function encodeBase64Bytes(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const chunkSize = 0x3000;
  for (let start = 0; start < bytes.length; start += chunkSize) {
    const end = Math.min(bytes.length, start + chunkSize);
    let chunk = "";
    for (let i = start; i < end; i += 3) {
      const a = bytes[i]!;
      const b = i + 1 < end ? bytes[i + 1]! : 0;
      const c = i + 2 < end ? bytes[i + 2]! : 0;
      const triple = (a << 16) | (b << 8) | c;
      chunk += BASE64_ALPHABET[(triple >> 18) & 63];
      chunk += BASE64_ALPHABET[(triple >> 12) & 63];
      chunk += i + 1 < end ? BASE64_ALPHABET[(triple >> 6) & 63] : "=";
      chunk += i + 2 < end ? BASE64_ALPHABET[triple & 63] : "=";
    }
    chunks.push(chunk);
  }
  return chunks.join("");
}

function pathKey(path: string): string | undefined {
  const normalized = path.replaceAll("\\", "/").replace(/^\/+/, "");
  if (!normalized || normalized.endsWith("/")) return undefined;
  const segments = normalized.split("/");
  if (
    segments.some((segment) => !segment || segment === "." || segment === "..")
  ) {
    return undefined;
  }
  return segments.join("/");
}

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

function columnName(col: number): string {
  let value = col + 1;
  let column = "";
  while (value > 0) {
    const remainder = (value - 1) % 26;
    column = String.fromCharCode(65 + remainder) + column;
    value = Math.floor((value - 1) / 26);
  }
  return column;
}

function cellReference(row: number, col: number): string {
  return `${columnName(col)}${row + 1}`;
}

function parseCellReference(
  reference: string,
): ParsedChartFormulaCell | undefined {
  const match = /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})$/.exec(reference);
  if (!match) return undefined;
  let col = 0;
  const letters = match[1]!.toUpperCase();
  for (const character of letters) {
    col = col * 26 + (character.charCodeAt(0) - 64);
  }
  col -= 1;
  const row = Number(match[2]) - 1;
  if (
    !Number.isSafeInteger(row) ||
    row < 0 ||
    row >= MAX_ROWS ||
    col < 0 ||
    col >= MAX_COLUMNS
  ) {
    return undefined;
  }
  return { row, col };
}

function parseSheetCellReference(
  reference: string,
): ParsedChartFormulaCell | undefined {
  const match = /^([A-Za-z]{1,3})([1-9]\d{0,6})$/.exec(reference);
  if (!match) return undefined;
  let col = 0;
  for (const character of match[1]!.toUpperCase()) {
    col = col * 26 + (character.charCodeAt(0) - 64);
  }
  col -= 1;
  const row = Number(match[2]) - 1;
  if (
    !Number.isSafeInteger(row) ||
    row < 0 ||
    row >= MAX_ROWS ||
    col < 0 ||
    col >= MAX_COLUMNS
  ) {
    return undefined;
  }
  return { row, col };
}

function parseSheetNameFormula(formula: string):
  | {
      sheetName: string;
      remainder: string;
    }
  | undefined {
  if (!formula || formula.length > 512) return undefined;
  if (formula.startsWith("'")) {
    let sheetName = "";
    let index = 1;
    let closed = false;
    while (index < formula.length) {
      const character = formula[index]!;
      if (character === "'") {
        if (formula[index + 1] === "'") {
          sheetName += "'";
          index += 2;
          continue;
        }
        index += 1;
        closed = true;
        break;
      }
      sheetName += character;
      index += 1;
    }
    if (!closed || formula[index] !== "!") return undefined;
    if (!validSheetName(sheetName)) return undefined;
    return { sheetName, remainder: formula.slice(index + 1) };
  }
  const bang = formula.indexOf("!");
  if (bang <= 0) return undefined;
  const sheetName = formula.slice(0, bang);
  if (!/^[A-Za-z_\\][A-Za-z0-9_.]*$/.test(sheetName)) return undefined;
  if (!validSheetName(sheetName)) return undefined;
  return { sheetName, remainder: formula.slice(bang + 1) };
}

function hasControlCharacters(
  value: string,
  allowTextWhitespace = false,
): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code > 0x1f) continue;
    if (
      allowTextWhitespace &&
      (code === 0x09 || code === 0x0a || code === 0x0d)
    ) {
      continue;
    }
    return true;
  }
  return false;
}

const INVALID_SHEET_NAME_CHARACTERS = new Set([
  "[",
  "]",
  ":",
  "*",
  "?",
  "/",
  "\\",
]);

function validSheetName(name: string): boolean {
  if (name.length === 0 || name.length > 64 || hasControlCharacters(name)) {
    return false;
  }
  for (const character of name) {
    if (INVALID_SHEET_NAME_CHARACTERS.has(character)) return false;
  }
  return true;
}

/**
 * Parse the bounded direct-reference formula subset supported by chart data
 * editing: one sheet name followed by a single cell or one-dimensional
 * contiguous range with optional `$` anchors. Functions, names, external
 * workbook prefixes and 2-D ranges fail closed.
 */
export function parseChartFormula(
  raw: string,
): ParsedChartFormulaRange | undefined {
  let formula = raw.trim();
  if (formula.startsWith("=")) formula = formula.slice(1).trim();
  const sheet = parseSheetNameFormula(formula);
  if (!sheet) return undefined;
  const match =
    /^\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6})(?::\$?([A-Za-z]{1,3})\$?([1-9]\d{0,6}))?$/.exec(
      sheet.remainder.trim(),
    );
  if (!match) return undefined;
  const parsePart = (
    letters: string,
    rowText: string,
  ): ParsedChartFormulaCell | undefined =>
    parseCellReference(`${letters}${rowText}`);
  const start = parsePart(match[1]!, match[2]!);
  const end = match[3] !== undefined ? parsePart(match[3]!, match[4]!) : start;
  if (!start || !end) return undefined;
  if (end.row < start.row || end.col < start.col) return undefined;
  const sameRow = start.row === end.row;
  const sameColumn = start.col === end.col;
  if (!sameRow && !sameColumn) return undefined;
  const cellCount = sameRow ? end.col - start.col + 1 : end.row - start.row + 1;
  if (cellCount < 1 || cellCount > MAX_FORMULA_CELLS) return undefined;
  const cellAt = (index: number): ParsedChartFormulaCell | undefined => {
    if (!Number.isInteger(index) || index < 0 || index >= cellCount) {
      return undefined;
    }
    return sameRow
      ? { row: start.row, col: start.col + index }
      : { row: start.row + index, col: start.col };
  };
  return {
    sheetName: sheet.sheetName,
    start,
    end,
    cellCount,
    cellAt,
    cells: (): ParsedChartFormulaCell[] =>
      Array.from({ length: cellCount }, (_, index) => cellAt(index)!),
  };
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
  const bytes = decodeBase64(base64);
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

interface RawZipEntry {
  versionMadeBy: number;
  versionNeeded: number;
  flags: number;
  method: number;
  modTime: number;
  modDate: number;
  crc: number;
  compressedSize: number;
  uncompressedSize: number;
  diskStart: number;
  internalAttrs: number;
  externalAttrs: number;
  nameBytes: Uint8Array;
  localExtra: Uint8Array;
  centralExtra: Uint8Array;
  comment: Uint8Array;
  payload: Uint8Array;
}

export type NativeWorkbookPatchResult =
  | { kind: "ok"; workbookBase64: string }
  | { kind: "unsupported"; reason: string };

const ZIP_EOCD_SIGNATURE = 0x06054b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;
const ZIP_LOCAL_SIGNATURE = 0x04034b50;
const MAX_ZIP32 = 0xffffffff;

function readU16(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function writeU16(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

function writeU32(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

const CRC_TABLE: Uint32Array = ((): Uint32Array => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let value = i;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[i] = value >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function concatParts(parts: readonly Uint8Array[]): Uint8Array {
  let length = 0;
  for (const part of parts) length += part.length;
  const result = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function decodeEntryName(
  nameBytes: Uint8Array,
  flags: number,
): string | undefined {
  if ((flags & 0x0800) === 0) {
    for (const byte of nameBytes) {
      if (byte >= 0x80) return undefined;
    }
  }
  try {
    return strFromU8(nameBytes);
  } catch {
    return undefined;
  }
}

function parseRawZipEntries(
  bytes: Uint8Array,
):
  | { kind: "ok"; entries: RawZipEntry[] }
  | { kind: "unsupported"; reason: string } {
  if (bytes.length < 22) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65557);
  for (let offset = bytes.length - 22; offset >= searchStart; offset -= 1) {
    if (readU32(bytes, offset) === ZIP_EOCD_SIGNATURE) {
      const commentLength = readU16(bytes, offset + 20);
      if (offset + 22 + commentLength === bytes.length) {
        eocdOffset = offset;
        break;
      }
    }
  }
  if (eocdOffset < 0) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  const diskNumber = readU16(bytes, eocdOffset + 4);
  const centralDisk = readU16(bytes, eocdOffset + 6);
  const entriesOnDisk = readU16(bytes, eocdOffset + 8);
  const totalEntries = readU16(bytes, eocdOffset + 10);
  const centralSize = readU32(bytes, eocdOffset + 12);
  const centralOffset = readU32(bytes, eocdOffset + 16);
  if (
    diskNumber !== 0 ||
    centralDisk !== 0 ||
    entriesOnDisk !== totalEntries ||
    totalEntries === 0xffff ||
    centralSize === MAX_ZIP32 ||
    centralOffset === MAX_ZIP32 ||
    centralOffset + centralSize > eocdOffset
  ) {
    return { kind: "unsupported", reason: "unsupported-workbook-package" };
  }
  const entries: RawZipEntry[] = [];
  let cursor = centralOffset;
  for (let index = 0; index < totalEntries; index += 1) {
    if (cursor + 46 > centralOffset + centralSize) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    if (readU32(bytes, cursor) !== ZIP_CENTRAL_SIGNATURE) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    const versionMadeBy = readU16(bytes, cursor + 4);
    const versionNeeded = readU16(bytes, cursor + 6);
    const flags = readU16(bytes, cursor + 8);
    const method = readU16(bytes, cursor + 10);
    const modTime = readU16(bytes, cursor + 12);
    const modDate = readU16(bytes, cursor + 14);
    const crc = readU32(bytes, cursor + 16);
    const compressedSize = readU32(bytes, cursor + 20);
    const uncompressedSize = readU32(bytes, cursor + 24);
    const nameLength = readU16(bytes, cursor + 28);
    const extraLength = readU16(bytes, cursor + 30);
    const commentLength = readU16(bytes, cursor + 32);
    const diskStart = readU16(bytes, cursor + 34);
    const internalAttrs = readU16(bytes, cursor + 36);
    const externalAttrs = readU32(bytes, cursor + 38);
    const localHeaderOffset = readU32(bytes, cursor + 42);
    const end = cursor + 46 + nameLength + extraLength + commentLength;
    if (end > centralOffset + centralSize) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    if (
      diskStart !== 0 ||
      (flags & 0x0001) !== 0 ||
      (flags & 0x0040) !== 0 ||
      compressedSize === MAX_ZIP32 ||
      uncompressedSize === MAX_ZIP32 ||
      localHeaderOffset === MAX_ZIP32
    ) {
      return { kind: "unsupported", reason: "unsupported-workbook-package" };
    }
    const nameBytes = bytes.slice(cursor + 46, cursor + 46 + nameLength);
    const centralExtra = bytes.slice(
      cursor + 46 + nameLength,
      cursor + 46 + nameLength + extraLength,
    );
    const comment = bytes.slice(cursor + 46 + nameLength + extraLength, end);
    if (localHeaderOffset + 30 > centralOffset) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    if (readU32(bytes, localHeaderOffset) !== ZIP_LOCAL_SIGNATURE) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    const localNameLength = readU16(bytes, localHeaderOffset + 26);
    const localExtraLength = readU16(bytes, localHeaderOffset + 28);
    const localExtra = bytes.slice(
      localHeaderOffset + 30 + localNameLength,
      localHeaderOffset + 30 + localNameLength + localExtraLength,
    );
    const dataStart =
      localHeaderOffset + 30 + localNameLength + localExtraLength;
    if (dataStart + compressedSize > centralOffset) {
      return { kind: "unsupported", reason: "invalid-workbook-package" };
    }
    entries.push({
      versionMadeBy,
      versionNeeded,
      flags,
      method,
      modTime,
      modDate,
      crc,
      compressedSize,
      uncompressedSize,
      diskStart,
      internalAttrs,
      externalAttrs,
      nameBytes,
      localExtra,
      centralExtra,
      comment,
      payload: bytes.slice(dataStart, dataStart + compressedSize),
    });
    cursor = end;
  }
  if (cursor !== centralOffset + centralSize) {
    return { kind: "unsupported", reason: "invalid-workbook-package" };
  }
  return { kind: "ok", entries };
}

function buildRawZip(entries: readonly RawZipEntry[]): Uint8Array | undefined {
  if (entries.length >= 0xffff) return undefined;
  const parts: Uint8Array[] = [];
  const centralRecords: Uint8Array[] = [];
  let offset = 0;
  for (const entry of entries) {
    if (
      entry.nameBytes.length > 0xffff ||
      entry.localExtra.length > 0xffff ||
      entry.centralExtra.length > 0xffff ||
      entry.comment.length > 0xffff ||
      entry.compressedSize > MAX_ZIP32 ||
      entry.uncompressedSize > MAX_ZIP32 ||
      offset > MAX_ZIP32
    ) {
      return undefined;
    }
    const local = new Uint8Array(
      30 + entry.nameBytes.length + entry.localExtra.length,
    );
    writeU32(local, 0, ZIP_LOCAL_SIGNATURE);
    writeU16(local, 4, entry.versionNeeded);
    writeU16(local, 6, entry.flags & ~0x0008);
    writeU16(local, 8, entry.method);
    writeU16(local, 10, entry.modTime);
    writeU16(local, 12, entry.modDate);
    writeU32(local, 14, entry.crc);
    writeU32(local, 18, entry.compressedSize);
    writeU32(local, 22, entry.uncompressedSize);
    writeU16(local, 26, entry.nameBytes.length);
    writeU16(local, 28, entry.localExtra.length);
    local.set(entry.nameBytes, 30);
    local.set(entry.localExtra, 30 + entry.nameBytes.length);
    parts.push(local, entry.payload);

    const central = new Uint8Array(
      46 +
        entry.nameBytes.length +
        entry.centralExtra.length +
        entry.comment.length,
    );
    writeU32(central, 0, ZIP_CENTRAL_SIGNATURE);
    writeU16(central, 4, entry.versionMadeBy);
    writeU16(central, 6, entry.versionNeeded);
    writeU16(central, 8, entry.flags & ~0x0008);
    writeU16(central, 10, entry.method);
    writeU16(central, 12, entry.modTime);
    writeU16(central, 14, entry.modDate);
    writeU32(central, 16, entry.crc);
    writeU32(central, 20, entry.compressedSize);
    writeU32(central, 24, entry.uncompressedSize);
    writeU16(central, 28, entry.nameBytes.length);
    writeU16(central, 30, entry.centralExtra.length);
    writeU16(central, 32, entry.comment.length);
    writeU16(central, 34, 0);
    writeU16(central, 36, entry.internalAttrs);
    writeU32(central, 38, entry.externalAttrs);
    writeU32(central, 42, offset);
    let cursor = 46;
    central.set(entry.nameBytes, cursor);
    cursor += entry.nameBytes.length;
    central.set(entry.centralExtra, cursor);
    cursor += entry.centralExtra.length;
    central.set(entry.comment, cursor);
    centralRecords.push(central);

    offset += local.length + entry.payload.length;
  }
  const centralDirectory = concatParts(centralRecords);
  if (offset > MAX_ZIP32 || centralDirectory.length > MAX_ZIP32) {
    return undefined;
  }
  const eocd = new Uint8Array(22);
  writeU32(eocd, 0, ZIP_EOCD_SIGNATURE);
  writeU16(eocd, 4, 0);
  writeU16(eocd, 6, 0);
  writeU16(eocd, 8, entries.length);
  writeU16(eocd, 10, entries.length);
  writeU32(eocd, 12, centralDirectory.length);
  writeU32(eocd, 16, offset);
  writeU16(eocd, 20, 0);
  return concatParts([...parts, centralDirectory, eocd]);
}

/**
 * Replace only the named ZIP entries in an XLSX package. Every untouched
 * entry keeps its original compressed bytes, local metadata and central
 * directory order; replacement entries are stored uncompressed so the
 * bounded patch never guesses an unrelated compression strategy.
 */
export function patchNativeWorkbookEntries(
  base64: string,
  updates: ReadonlyArray<{ path: string; xml: string }>,
): NativeWorkbookPatchResult {
  if (updates.length === 0) return { kind: "ok", workbookBase64: base64 };
  const bytes = decodeBase64(base64);
  if (!bytes || bytes.length === 0) {
    return { kind: "unsupported", reason: "invalid-workbook-base64" };
  }
  const parsed = parseRawZipEntries(bytes);
  if (parsed.kind !== "ok") return parsed;
  const replacements = new Map<string, Uint8Array>();
  for (const update of updates) {
    const path = pathKey(update.path);
    if (!path || replacements.has(path)) {
      return { kind: "unsupported", reason: "invalid-workbook-update" };
    }
    replacements.set(path, strToU8(update.xml));
  }
  const seen = new Set<string>();
  const nextEntries: RawZipEntry[] = [];
  for (const entry of parsed.entries) {
    const name = decodeEntryName(entry.nameBytes, entry.flags);
    if (name === undefined) {
      return { kind: "unsupported", reason: "unsupported-workbook-entry-name" };
    }
    if (name.replaceAll("\\", "/").endsWith("/")) {
      nextEntries.push(entry);
      continue;
    }
    const path = pathKey(name);
    if (!path || seen.has(path)) {
      return { kind: "unsupported", reason: "duplicate-workbook-entry" };
    }
    seen.add(path);
    const replacement = replacements.get(path);
    if (replacement) {
      nextEntries.push({
        ...entry,
        flags: entry.flags & ~0x0008,
        method: 0,
        crc: crc32(replacement),
        compressedSize: replacement.length,
        uncompressedSize: replacement.length,
        localExtra: new Uint8Array(0),
        centralExtra: new Uint8Array(0),
        payload: replacement,
      });
    } else {
      nextEntries.push(entry);
    }
  }
  for (const path of replacements.keys()) {
    if (!seen.has(path)) {
      return { kind: "unsupported", reason: "missing-workbook-entry" };
    }
  }
  const rebuilt = buildRawZip(nextEntries);
  if (!rebuilt) {
    return { kind: "unsupported", reason: "unsupported-workbook-package" };
  }
  return { kind: "ok", workbookBase64: encodeBase64Bytes(rebuilt) };
}
