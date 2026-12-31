import type {
  EditorState,
  EditorTableCellNode,
  EditorTableNode,
} from "@/core/model.js";
import { paragraphOffsetToPosition } from "@/core/model.js";
import { createEditorParagraph } from "@/core/editorState.js";
import { evaluateFormula } from "@/core/document/formulaFields.js";
import {
  buildTableCellValues,
  collectDirectionNumbers,
  formatTableFormulaNumber,
} from "@/core/document/tableFormulaCells.js";
import { withSelection } from "@/core/selection/rangeEditing.js";

import {
  getActiveTableStory,
  readInnermostTableAtPath,
  resolveActiveTableLocation,
  updateActiveTableBlocks,
} from "./tableCommandUtils.js";

/** Which cells a formula's range gathers its operands from. */
export type TableFormulaDirection = "ABOVE" | "BELOW" | "LEFT" | "RIGHT";

/** The functions this formula evaluator supports (Word's table formula set). */
export type TableFormulaFunction = "SUM" | "AVERAGE" | "COUNT" | "MIN" | "MAX";

/** The explicit, supported function scope. Anything else parses to null. */
export const SUPPORTED_TABLE_FORMULA_FUNCTIONS: readonly TableFormulaFunction[] =
  ["SUM", "AVERAGE", "COUNT", "MIN", "MAX"];

/** A parsed `=FUNCTION(DIRECTION)` formula. */
export interface ParsedTableFormula {
  function: TableFormulaFunction;
  direction: TableFormulaDirection;
}

/** True when the caret sits inside a table whose cells can be formula-targeted. */
export function canEvaluateActiveTableFormula(state: EditorState): boolean {
  return resolveActiveTableLocation(state) !== null;
}

/**
 * Parses a Word-style table formula such as `=SUM(ABOVE)`. Returns null when the
 * text is not a formula with a supported function and direction.
 */
export function parseTableFormula(raw: string): ParsedTableFormula | null {
  const match = /^\s*=\s*([A-Z]+)\s*\(\s*([A-Z]+)\s*\)\s*$/i.exec(raw);
  if (!match) return null;
  const fn = match[1]!.toUpperCase() as TableFormulaFunction;
  const direction = match[2]!.toUpperCase() as TableFormulaDirection;
  if (!SUPPORTED_TABLE_FORMULA_FUNCTIONS.includes(fn)) return null;
  if (!["ABOVE", "BELOW", "LEFT", "RIGHT"].includes(direction)) return null;
  return { function: fn, direction };
}

/**
 * Word's table "Formula": evaluate a `=FUNCTION(DIRECTION)` formula over the
 * numeric values in the cells adjacent to the active cell (per `direction`),
 * and write the result into the active cell. A no-op when the caret is outside
 * a table or the formula/range has no numeric operands.
 */
export function evaluateActiveTableFormula(
  state: EditorState,
  raw: string,
): EditorState {
  const target = resolveActiveTableLocation(state);
  if (!target) return state;
  const story = getActiveTableStory(state);
  if (!story) return state;
  const table = readInnermostTableAtPath(story, target.loc.tablePath);
  if (!table) return state;

  const decimalSymbol = state.document.settings?.decimalSymbol;
  const parsed = parseTableFormula(raw);
  let result: number;
  if (parsed) {
    const values = collectDirectionNumbers(
      table,
      parsed.direction,
      target.loc,
      decimalSymbol,
    );
    if (values.length === 0) return state;
    result = applyFormula(parsed.function, values);
  } else {
    const expression = raw.trim().replace(/^=/, "").trim();
    if (!expression) return state;
    const active = {
      rowIndex: target.loc.rowIndex,
      cellIndex: target.loc.cellIndex,
    };
    const evaluated = evaluateFormula(expression, {
      cells: buildTableCellValues(table),
      directionValues: {
        ABOVE: collectDirectionNumbers(table, "ABOVE", active, decimalSymbol),
        BELOW: collectDirectionNumbers(table, "BELOW", active, decimalSymbol),
        LEFT: collectDirectionNumbers(table, "LEFT", active, decimalSymbol),
        RIGHT: collectDirectionNumbers(table, "RIGHT", active, decimalSymbol),
      },
      decimalSymbol,
      listSeparator: state.document.settings?.listSeparator,
    });
    if (evaluated === undefined) return state;
    result = typeof evaluated === "boolean" ? (evaluated ? 1 : 0) : evaluated;
    if (!Number.isFinite(result)) return state;
  }
  const resultText = formatFormulaResult(result, decimalSymbol);

  const rowIndex = target.loc.rowIndex;
  const cellIndex = target.loc.cellIndex;
  const update = (current: EditorTableNode): EditorTableNode => ({
    ...current,
    rows: current.rows.map((row, rowIndexI): typeof row => {
      if (rowIndexI !== rowIndex) return row;
      return {
        ...row,
        cells: row.cells.map((cell, cellIndexI): EditorTableCellNode => {
          if (cellIndexI !== cellIndex) return cell;
          return { ...cell, blocks: [createEditorParagraph(resultText)] };
        }),
      };
    }),
  });

  const next = updateActiveTableBlocks(state, update);
  if (next === state) return state;
  const resultParagraph = createEditorParagraph(resultText);
  return {
    ...next,
    selection: withSelection(
      paragraphOffsetToPosition(resultParagraph, resultText.length),
    ),
  };
}

/**
 * Applies a supported table formula over `values` -> `number` result. SUM,
 * AVERAGE, MIN, MAX require at least one value; COUNT always succeeds (0 for an
 * empty set).
 */
export function applyFormula(
  fn: TableFormulaFunction,
  values: readonly number[],
): number {
  switch (fn) {
    case "SUM":
      return values.reduce((sum, value) => sum + value, 0);
    case "AVERAGE":
      return values.length > 0
        ? values.reduce((sum, value) => sum + value, 0) / values.length
        : 0;
    case "COUNT":
      return values.length;
    case "MIN":
      return values.length > 0 ? Math.min(...values) : 0;
    case "MAX":
      return values.length > 0 ? Math.max(...values) : 0;
  }
}

/** Renders a formula result as text, trimming trailing fractional zeros. */
export function formatFormulaResult(
  result: number,
  decimalSymbol?: string,
): string {
  return formatTableFormulaNumber(result, decimalSymbol);
}
