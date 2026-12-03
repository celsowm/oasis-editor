/** Word's cell-margin presets for the inline Table Layout control. */
const CELL_MARGIN_PRESETS: Record<
  string,
  import("@/core/commands/table.js").TableCellMargins
> = {
  narrow: { top: 0, bottom: 0, left: 2, right: 2 },
  normal: { top: 0, bottom: 0, left: 7, right: 7 },
  wide: { top: 4, bottom: 4, left: 14, right: 14 },
};

import type { OasisPlugin } from "@/core/plugin.js";
import { QUICK_TABLE_KINDS } from "@/core/commands/table.js";
import type {
  QuickTableKind,
  TableAltTextPayload,
  TableCellAlignmentState,
  TableStyleSpec,
} from "@/core/commands/table.js";
import type {
  ActionCommandBuilder,
  ValueCommandBuilder,
} from "../essentialsCommandBuilders.js";
import {
  boolOrNull,
  numOrNull,
  strOrNull,
} from "../essentialsCommandBuilders.js";
import type {
  EssentialsFeatureGate,
  EssentialsTableCapability,
} from "../essentialsCapabilities.js";

function altTextOrEmpty(payload: unknown): TableAltTextPayload {
  const source = (payload ?? {}) as Record<string, unknown>;
  const read = (value: unknown): string | null | undefined =>
    value === undefined ? undefined : strOrNull(value);
  return {
    title: read(source.title),
    description: read(source.description),
  };
}

function styleSpecOrNull(payload: unknown): TableStyleSpec | null {
  if (!payload || typeof payload !== "object") return null;
  return payload as TableStyleSpec;
}

interface TableGroupDeps {
  gate: EssentialsFeatureGate;
  table: EssentialsTableCapability;
  actionCommand: ActionCommandBuilder;
  valueCommand: ValueCommandBuilder;
}

export function buildTableCommands({
  gate,
  table,
  actionCommand,
  valueCommand,
}: TableGroupDeps): NonNullable<OasisPlugin["commands"]> {
  return {
    tableContext: actionCommand(
      "tableContext",
      (): void => {},
      (): { isEnabled: boolean; isActive: boolean; value: string | null } => ({
        isEnabled: table.insideTable(),
        isActive: table.insideTable(),
        value: table.selectionLabel(),
      }),
    ),
    tableMerge: actionCommand(
      "tableMerge",
      (): void => table.merge(),
      (): { isEnabled: boolean } => ({
        isEnabled: gate.isCommandEnabled("tableMerge") && table.canMerge(),
      }),
    ),
    tableSplit: actionCommand(
      "tableSplit",
      (): void => table.split(),
      (): { isEnabled: boolean } => ({
        isEnabled: gate.isCommandEnabled("tableSplit") && table.canSplit(),
      }),
    ),
    tableToText: actionCommand(
      "tableToText",
      (): void => table.convertToText(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableToText") && table.canConvertToText(),
      }),
    ),
    textToTable: actionCommand(
      "textToTable",
      (): void => table.convertToTable(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("textToTable") && table.canConvertToTable(),
      }),
    ),
    tableSplitAtRow: actionCommand(
      "tableSplitAtRow",
      (): void => table.splitTableAtRow(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSplitAtRow") &&
          table.canSplitTableAtRow(),
      }),
    ),
    tableSortAscending: actionCommand(
      "tableSortAscending",
      (): void => table.sortTable("ascending"),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSortAscending") && table.canSortTable(),
      }),
    ),
    tableSortDescending: actionCommand(
      "tableSortDescending",
      (): void => table.sortTable("descending"),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSortDescending") && table.canSortTable(),
      }),
    ),
    tableDelete: actionCommand(
      "tableDelete",
      (): void => table.deleteTable(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableDelete") && table.canDeleteTable(),
      }),
    ),
    tableRepeatHeaderRows: actionCommand(
      "tableRepeatHeaderRows",
      (): void => table.toggleRepeatHeaderRows(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableRepeatHeaderRows") &&
          table.canToggleRepeatHeaderRows(),
        isActive: table.isRepeatHeaderRowsActive(),
      }),
    ),
    tableEraser: actionCommand(
      "tableEraser",
      (): void => table.toggleTableEraser(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: gate.isCommandEnabled("tableEraser"),
        isActive: table.isTableEraserActive(),
      }),
    ),
    tableToggleRtl: actionCommand(
      "tableToggleRtl",
      (): void => table.toggleTableRtl(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableToggleRtl") && table.canToggleTableRtl(),
        isActive: table.isTableRtlActive(),
      }),
    ),
    tableInsertColumnBefore: actionCommand(
      "tableInsertColumnBefore",
      (): void => table.insertColumnBefore(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableInsertColumnBefore") &&
          table.canEditColumn(),
      }),
    ),
    tableInsertColumnAfter: actionCommand(
      "tableInsertColumnAfter",
      (): void => table.insertColumnAfter(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableInsertColumnAfter") &&
          table.canEditColumn(),
      }),
    ),
    tableDeleteColumn: actionCommand(
      "tableDeleteColumn",
      (): void => table.deleteColumn(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableDeleteColumn") && table.canEditColumn(),
      }),
    ),
    tableInsertRowBefore: actionCommand(
      "tableInsertRowBefore",
      (): void => table.insertRowBefore(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableInsertRowBefore") && table.canEditRow(),
      }),
    ),
    tableInsertRowAfter: actionCommand(
      "tableInsertRowAfter",
      (): void => table.insertRowAfter(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableInsertRowAfter") && table.canEditRow(),
      }),
    ),
    tableDeleteRow: actionCommand(
      "tableDeleteRow",
      (): void => table.deleteRow(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableDeleteRow") && table.canEditRow(),
      }),
    ),
    tableDeleteCells: actionCommand(
      "tableDeleteCells",
      (): void => table.deleteCell(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableDeleteCells") && table.canDeleteCell(),
      }),
    ),
    tableCellShading: actionCommand("tableCellShading", (p): void =>
      table.cellShading((p as string) ?? null),
    ),
    tableCellBorders: actionCommand("tableCellBorders", (): void =>
      table.cellBorders(),
    ),
    tableCellNoBorders: actionCommand("tableCellNoBorders", (): void =>
      table.cellNoBorders(),
    ),
    tableApplyBorderPreset: actionCommand("tableApplyBorderPreset", (p): void =>
      table.applyBorderPreset(
        p as import("@/core/commands/table.js").TableBorderPreset,
      ),
    ),
    toggleTableDrawBorders: actionCommand(
      "toggleTableDrawBorders",
      (): void => table.toggleDrawingBorders(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.isDrawingBorders(),
      }),
    ),
    toggleTableGridlines: actionCommand(
      "toggleTableGridlines",
      (): void => table.toggleGridlines(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.isShowingGridlines(),
      }),
    ),
    tableWidth100: actionCommand("tableWidth100", (): void => table.width100()),
    tableAlignLeft: actionCommand("tableAlignLeft", (): void =>
      table.alignLeft(),
    ),
    tableAlignCenter: actionCommand("tableAlignCenter", (): void =>
      table.alignCenter(),
    ),
    tableAlignRight: actionCommand("tableAlignRight", (): void =>
      table.alignRight(),
    ),
    tableSetCellAlignment: actionCommand(
      "tableSetCellAlignment",
      (p): void =>
        table.setCellAlignment(
          p as import("@/core/commands/table.js").TableCellAlignment,
        ),
      (): { value: TableCellAlignmentState | null } => ({
        value: table.getCellAlignmentState(),
      }),
    ),
    tableSetCellVerticalAlign: actionCommand(
      "tableSetCellVerticalAlign",
      (p): void =>
        table.setCellVerticalAlign(p as unknown as "top" | "middle" | "bottom"),
    ),
    tableSetCellTextDirection: actionCommand(
      "tableSetCellTextDirection",
      (p): void =>
        table.setCellTextDirection(
          p as unknown as "lrTb" | "tbRl" | "btLr" | "lrTbV" | "tbRlV",
        ),
    ),
    tableSetCellWidth: actionCommand("tableSetCellWidth", (p): void =>
      table.setCellWidth(String(p)),
    ),
    tableSetCellNoWrap: actionCommand("tableSetCellNoWrap", (p): void =>
      table.setCellNoWrap(boolOrNull(p)),
    ),
    tableSetCellFitText: actionCommand("tableSetCellFitText", (p): void =>
      table.setCellFitText(boolOrNull(p)),
    ),
    tableSetRowHeight: actionCommand(
      "tableSetRowHeight",
      (p): void =>
        table.setActiveTableRowHeight(
          typeof p === "string" || typeof p === "number"
            ? { height: Number.isNaN(Number(p)) ? p : Number(p) }
            : ((p as import("@/core/commands/table.js").TableRowHeight) ?? {
                height: null,
              }),
        ),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetRowHeight") &&
          table.canSetActiveTableRowHeight(),
      }),
    ),
    tableSetBreakAcrossPages: valueCommand(
      "tableSetBreakAcrossPages",
      (p): true => (
        table.setActiveTableRowBreakAcrossPages(boolOrNull(p)),
        true
      ),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetBreakAcrossPages") &&
          table.canSetActiveTableRowBreakAcrossPages(),
      }),
    ),
    tableSetHeaderRow: valueCommand(
      "tableSetHeaderRow",
      (p): true => (table.setActiveTableRowHeader(boolOrNull(p)), true),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetHeaderRow") &&
          table.canSetActiveTableRowHeader(),
      }),
    ),
    tableSetColumnWidth: valueCommand(
      "tableSetColumnWidth",
      (p): true => (
        table.setActiveTableColumnWidth(p as unknown as number | string | null),
        true
      ),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetColumnWidth") &&
          table.canSetActiveTableColumnWidth(),
      }),
    ),
    tableSetTableWidth: valueCommand(
      "tableSetTableWidth",
      (p): true => (
        table.setActiveTableWidth(p as unknown as number | string | null),
        true
      ),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetTableWidth") &&
          table.canSetActiveTableWidth(),
      }),
    ),
    tableSetCellMargins: actionCommand(
      "tableSetCellMargins",
      (p): void =>
        table.setCellMargins(
          typeof p === "string"
            ? (CELL_MARGIN_PRESETS[p] ?? {})
            : ((p as import("@/core/commands/table.js").TableCellMargins) ??
                {}),
        ),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetCellMargins") &&
          table.canSetCellMargins(),
      }),
    ),
    insertQuickTable: actionCommand(
      "insertQuickTable",
      (p): void => {
        const kind = (p as { kind?: unknown } | null)?.kind;
        if (QUICK_TABLE_KINDS.includes(kind as QuickTableKind)) {
          table.insertQuickTable(kind as QuickTableKind);
        }
      },
      (): { isEnabled: boolean } => ({
        isEnabled: gate.isCommandEnabled("insertQuickTable"),
      }),
    ),
    tableNewStyle: actionCommand(
      "tableNewStyle",
      (p): void => {
        const spec = styleSpecOrNull(p);
        if (spec && spec.name)
          table.newTableStyle({ ...spec, name: spec.name });
      },
      (): { isEnabled: boolean } => ({
        isEnabled: gate.isCommandEnabled("tableNewStyle"),
      }),
    ),
    tableModifyStyle: actionCommand(
      "tableModifyStyle",
      (p): void => {
        const spec = styleSpecOrNull(p);
        if (!spec) return;
        const target = (p as { style?: unknown } | null)?.style;
        table.modifyTableStyle(
          spec,
          typeof target === "string" ? target : undefined,
        );
      },
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableModifyStyle") &&
          table.canModifyTableStyle(),
      }),
    ),
    tableDeleteStyle: actionCommand(
      "tableDeleteStyle",
      (p): void => {
        const target = (p as { style?: unknown } | null | undefined)?.style;
        table.deleteTableStyle(typeof target === "string" ? target : undefined);
      },
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableDeleteStyle") &&
          table.canModifyTableStyle(),
      }),
    ),
    tableSetAltText: actionCommand(
      "tableSetAltText",
      (p): void => table.setAltText(altTextOrEmpty(p)),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetAltText") && table.canSetAltText(),
      }),
    ),
    tableSetCellSpacing: actionCommand(
      "tableSetCellSpacing",
      (p): void => table.setCellSpacing(numOrNull(p)),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetCellSpacing") &&
          table.canSetCellSpacing(),
      }),
    ),
    tableSetTableIndent: actionCommand(
      "tableSetTableIndent",
      (p): void => table.setTableIndent(numOrNull(p)),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetTableIndent") &&
          table.canSetTableIndent(),
      }),
    ),
    tableSetAlignment: actionCommand(
      "tableSetAlignment",
      (p): void =>
        table.setTableAlignment(
          strOrNull(p) as "left" | "center" | "right" | null,
        ),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSetAlignment") &&
          table.canSetTableAlignment(),
      }),
    ),
    tableFormula: actionCommand(
      "tableFormula",
      (p): void => table.evaluateTableFormula(String(p)),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableFormula") &&
          table.canEvaluateTableFormula(),
      }),
    ),
    tableSelectCell: actionCommand(
      "tableSelectCell",
      (): void => table.selectTablePart("cell"),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSelectCell") && table.canSelectTable(),
      }),
    ),
    tableSelectRow: actionCommand(
      "tableSelectRow",
      (): void => table.selectTablePart("row"),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSelectRow") && table.canSelectTable(),
      }),
    ),
    tableSelectColumn: actionCommand(
      "tableSelectColumn",
      (): void => table.selectTablePart("column"),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSelectColumn") && table.canSelectTable(),
      }),
    ),
    tableSelectTable: actionCommand(
      "tableSelectTable",
      (): void => table.selectTablePart("table"),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableSelectTable") && table.canSelectTable(),
      }),
    ),
    tableToggleHeaderRow: actionCommand(
      "tableToggleHeaderRow",
      (): void => table.toggleTblLook("firstRow"),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.getTblLook()?.firstRow ?? false,
      }),
    ),
    tableToggleTotalRow: actionCommand(
      "tableToggleTotalRow",
      (): void => table.toggleTblLook("lastRow"),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.getTblLook()?.lastRow ?? false,
      }),
    ),
    tableToggleBandedRows: actionCommand(
      "tableToggleBandedRows",
      (): void => table.toggleTblLook("bandedRows"),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.getTblLook()?.bandedRows ?? false,
      }),
    ),
    tableToggleFirstColumn: actionCommand(
      "tableToggleFirstColumn",
      (): void => table.toggleTblLook("firstCol"),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.getTblLook()?.firstCol ?? false,
      }),
    ),
    tableToggleLastColumn: actionCommand(
      "tableToggleLastColumn",
      (): void => table.toggleTblLook("lastCol"),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.getTblLook()?.lastCol ?? false,
      }),
    ),
    tableToggleBandedColumns: actionCommand(
      "tableToggleBandedColumns",
      (): void => table.toggleTblLook("bandedCols"),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.getTblLook()?.bandedCols ?? false,
      }),
    ),
    setTableStyle: actionCommand(
      "setTableStyle",
      (p): void => table.setStyleId(String(p ?? "")),
      (): { isEnabled: boolean; value: string | null } => ({
        isEnabled: table.insideTable(),
        value: table.getStyleId(),
      }),
    ),
    tableToggleAutoFit: actionCommand(
      "tableToggleAutoFit",
      (): void => table.toggleAutoFit(),
      (): { isEnabled: boolean; isActive: boolean } => ({
        isEnabled: table.insideTable(),
        isActive: table.getLayout() === "autofit",
      }),
    ),
    tableAutoFit: actionCommand(
      "tableAutoFit",
      (p): void =>
        table.setAutoFit((p as "contents" | "window" | "fixed") ?? "contents"),
      (): { isEnabled: boolean } => ({ isEnabled: table.canSetAutoFit() }),
    ),
    tableDistributeColumns: actionCommand(
      "tableDistributeColumns",
      (): void => table.distributeColumns(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableDistributeColumns") &&
          table.canEditColumn(),
      }),
    ),
    tableDistributeRows: actionCommand(
      "tableDistributeRows",
      (): void => table.distributeRows(),
      (): { isEnabled: boolean } => ({
        isEnabled:
          gate.isCommandEnabled("tableDistributeRows") && table.canEditRow(),
      }),
    ),
    insertTable: actionCommand("insertTable", (p): void => {
      const { rows, cols, columns } = (p ?? {}) as {
        rows?: number;
        cols?: number;
        columns?: number;
      };
      const columnCount = cols ?? columns;
      if (rows && columnCount) {
        table.insert(rows, columnCount);
      }
    }),
  };
}
