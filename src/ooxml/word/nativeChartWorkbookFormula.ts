export const MAX_ROWS = 1_048_576;
export const MAX_COLUMNS = 16_384;
const MAX_FORMULA_CELLS = 10_000;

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

export function cellReference(row: number, col: number): string {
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

export function parseSheetCellReference(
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

export function hasControlCharacters(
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
