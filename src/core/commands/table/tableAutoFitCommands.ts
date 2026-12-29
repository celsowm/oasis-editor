import type {
  EditorState,
  EditorTableCellNode,
  EditorTableNode,
  EditorTableStyle,
} from "@/core/model.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import {
  resolveAutoFitContentWidths,
  scaleWidthsToAvailable,
} from "@/core/tableAutoFit.js";
import { setTableColumnWidths } from "./tableColumnCommands.js";
import {
  patchStyleValue,
  createTableRevisionMetadata,
  getBlocksForZone,
  readInnermostTableAtPath,
  resolveActiveTableLocation,
  updateActiveTableBlocks,
} from "./tableCommandUtils.js";

/** The sizing modes WordCraft's "AutoFit" command accepts. */
export type TableAutoFitMode = "contents" | "window" | "fixed";

/**
 * Injected by the UI layer so core stays free of text measurement. All values
 * are in points and already include the cell's horizontal chrome.
 */
export interface TableAutoFitMeasurer {
  /** Width available to the table (page text width, or the cell for nested). */
  availableWidthPt: number;
  /** Minimum (longest unbreakable) and maximum (single line) cell width. */
  measureCell(cell: EditorTableCellNode): { min: number; max: number };
}

/**
 * True when the caret sits inside a table that can be auto-fit.
 */
export function canSetActiveTableAutoFit(state: EditorState): boolean {
  return resolveActiveTableLocation(state) !== null;
}

/**
 * Word's "AutoFit" command, matching WordCraft's `table.autofit` mode payload:
 * - `contents`: size the table to fit its contents (`autofit` layout).
 * - `window`: size the table to span the page (`autofit` layout, 100% width).
 * - `fixed`: keep the current column widths (`fixed` layout).
 *
 * A no-op when the caret is outside a table.
 */
export function setActiveTableAutoFit(
  state: EditorState,
  mode: TableAutoFitMode,
  measurer?: TableAutoFitMeasurer,
): EditorState {
  const nextLayout: "fixed" | "autofit" =
    mode === "fixed" ? "fixed" : "autofit";

  const flagged = updateActiveTableBlocks(state, (table): EditorTableNode => {
    let style = table.style;
    if (state.trackChangesEnabled && !style?.revision) {
      style = {
        ...(style ?? {}),
        revision: {
          ...createTableRevisionMetadata(),
          type: "property",
          previous: { ...(style ?? {}) },
        },
      };
    }
    let nextStyle = patchStyleValue(style, "layout", nextLayout);
    if (mode === "window") {
      nextStyle = patchStyleValue(nextStyle, "width", "100%");
    } else if (mode === "contents") {
      // Auto-size to contents clears any explicit width.
      nextStyle = patchStyleValue(nextStyle, "width", null);
    }
    return { ...table, style: nextStyle as EditorTableStyle | undefined };
  });
  if (!measurer || mode === "fixed" || flagged === state) return flagged;
  return applyMeasuredWidths(flagged, mode, measurer);
}

/**
 * Writes the computed grid for `contents`/`window` when the user invokes AutoFit.
 */
function applyMeasuredWidths(
  state: EditorState,
  mode: "contents" | "window",
  measurer: TableAutoFitMeasurer,
): EditorState {
  const target = resolveActiveTableLocation(state);
  if (!target) return state;
  const blocks = getBlocksForZone(
    state.document,
    target.activeSectionIndex,
    target.loc.zone,
  );
  const table = readInnermostTableAtPath(blocks, target.loc.tablePath);
  if (!table) return state;

  const layout = buildTableCellLayout(table);
  const columnCount = Math.max(
    1,
    ...layout.map((entry): number => entry.visualColumnIndex + entry.colSpan),
  );
  let widths: number[];
  if (mode === "contents") {
    const spacing =
      typeof table.style?.cellSpacing === "number"
        ? table.style.cellSpacing
        : 0;
    const budget = Math.max(
      columnCount,
      measurer.availableWidthPt - (columnCount + 1) * spacing,
    );
    widths = resolveAutoFitContentWidths(
      layout,
      columnCount,
      budget,
      table.gridCols,
      spacing,
      ({ cell }) => measurer.measureCell(cell),
    );
  } else {
    const current = Array.from(
      { length: columnCount },
      (_, index): number => table.gridCols?.[index] ?? 1,
    );
    widths = scaleWidthsToAvailable(current, measurer.availableWidthPt);
  }
  const byColumn: Record<number, number> = {};
  widths.forEach((width, index): void => {
    byColumn[index] = Math.round(width * 100) / 100;
  });
  return setTableColumnWidths(state, table.id, byColumn);
}
