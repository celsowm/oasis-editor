import type { TranslateFn } from "@/i18n/index.js";
import type { ToolbarItem } from "@/ui/components/Toolbar/schema/items.js";
import { QuickTablesGallery } from "@/ui/components/Toolbar/QuickTablesGallery.js";
import { TableStyleGallery } from "@/ui/components/Toolbar/TableStyleGallery.js";
import { TableStyleOptions } from "@/ui/components/Toolbar/TableStyleOptions.js";
import { TableBordersMenu } from "@/ui/components/Toolbar/TableBordersMenu.js";
import { TableCellAlignmentMatrix } from "@/ui/components/Toolbar/controls/TableCellAlignmentMatrix.js";
import {
  TABLE_LAYOUT_BUTTONS,
  TABLE_VERTICAL_ALIGN_BUTTONS,
} from "./buttonSpecs.js";
import { documentStyles } from "./optionBuilders.js";

export function appendTableItems(items: ToolbarItem[], t: TranslateFn): void {
  // --- Table Layout (contextual tab) ---
  // First-class ribbon buttons for the existing no-arg table commands. The
  // whole tab is shown only inside a table (see CONTEXTUAL_TABS); each button
  // additionally derives its enabled state from its command.
  for (const spec of TABLE_LAYOUT_BUTTONS) {
    items.push({
      type: "button",
      id: spec.id,
      testId: spec.id,
      iconName: spec.icon,
      command: spec.command,
      tooltipKey: spec.tooltipKey,
      labelKey: spec.labelKey,
      ribbonSize: spec.ribbonSize,
    });
  }

  // --- Table Design (contextual tab) ---
  // Table Style Options mirrors Word's compact two-column checkbox group.
  items.push({
    type: "custom",
    id: "editor-toolbar-tbl-style-options",
    tab: "tableDesign",
    group: "tableStyleOptions",
    row: 1,
    ribbonSize: "large",
    render: (api) => TableStyleOptions({ api }),
  });
  // Borders: shading (a real color picker, not a prompt) + border presets.
  items.push({
    type: "colorPicker",
    id: "editor-toolbar-tbl-shading",
    testId: "editor-toolbar-tbl-shading",
    kind: "shading",
    iconName: "shading",
    command: "tableCellShading",
    defaultValue: "#f1f5f9",
    tooltipKey: "table.cellColor",
    labelKey: "table.cellColor",
    ribbonSize: "large",
  });
  items.push({
    type: "custom",
    id: "editor-toolbar-tbl-borders",
    testId: "editor-toolbar-tbl-borders",
    ribbonSize: "large",
    render: (api) => TableBordersMenu({ api }),
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-border-painter",
    testId: "editor-toolbar-tbl-border-painter",
    iconName: "formatPainter",
    command: "toggleTableDrawBorders",
    label: "Pincel de Borda",
    tooltip: "Pincel de Borda",
    ribbonSize: "large",
  });
  // Table Styles: real previews of the document's effective table styles.
  items.push({
    type: "custom",
    id: "editor-toolbar-tbl-style",
    testId: "editor-toolbar-tbl-style",
    tab: "tableDesign",
    group: "tableStyles",
    row: 1,
    ribbonSize: "large",
    render: (api) =>
      TableStyleGallery({
        api,
        styles: documentStyles(api),
        testId: "editor-toolbar-tbl-style",
      }),
  });
  // Cell Size group on the Layout tab: distribute + AutoFit.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-distribute-rows",
    testId: "editor-toolbar-tbl-distribute-rows",
    iconName: "tableDistributeRows",
    command: "tableDistributeRows",
    tooltipKey: "table.distributeRows",
    labelKey: "table.distributeRows",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-distribute-cols",
    testId: "editor-toolbar-tbl-distribute-cols",
    iconName: "tableDistributeColumns",
    command: "tableDistributeColumns",
    tooltipKey: "table.distributeColumns",
    labelKey: "table.distributeColumns",
  });
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-autofit",
    testId: "editor-toolbar-tbl-autofit",
    iconName: "tableAutoFit",
    command: "tableToggleAutoFit",
    labelKey: "table.autoFit",
    tooltipKey: "table.autoFit",
  });

  // Convert the active table into a run of body paragraphs (Word's "Convert
  // Table to Text"). Placed next to Merge/Split in the Layout merge group.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-to-text",
    testId: "editor-toolbar-tbl-to-text",
    iconName: "tableToText",
    command: "tableToText",
    labelKey: "table.convertToText",
    tooltipKey: "table.convertToTextTooltip",
  });

  // Convert the selected tab-separated text into a table (Word's "Convert Text
  // to Table"). Placed beside Convert to Text in the Layout merge group.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-text-to-table",
    testId: "editor-toolbar-tbl-text-to-table",
    iconName: "textToTable",
    command: "textToTable",
    labelKey: "table.convertToTable",
    tooltipKey: "table.convertToTableTooltip",
  });

  // Split the active table into two tables at the caret row (Word's "Split
  // Table"). Placed in the Layout merge group next to Merge/Split.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-split-table",
    testId: "editor-toolbar-tbl-split-table",
    iconName: "splitTable",
    command: "tableSplitAtRow",
    labelKey: "table.splitTable",
    tooltipKey: "table.splitTableTooltip",
  });

  // Sort the active table's body rows by the caret column (Word's "Sort").
  // Ascending and descending variants sit side-by-side in the Layout sort group.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-sort-asc",
    testId: "editor-toolbar-tbl-sort-asc",
    iconName: "sortAscending",
    command: "tableSortAscending",
    labelKey: "table.sortAscending",
    tooltipKey: "table.sortAscendingTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-sort-desc",
    testId: "editor-toolbar-tbl-sort-desc",
    iconName: "sortDescending",
    command: "tableSortDescending",
    labelKey: "table.sortDescending",
    tooltipKey: "table.sortDescendingTooltip",
  });

  // Delete the active table (Word's "Delete Table"). Placed in the Layout
  // rows/columns group beneath the delete column/row buttons.
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-delete-table",
    testId: "editor-toolbar-tbl-delete-table",
    iconName: "deleteTable",
    command: "tableDelete",
    labelKey: "table.deleteTable",
    tooltipKey: "table.deleteTableTooltip",
  });

  // Repeat the active table's first row as a header on each page (Word's
  // "Repeat Header Rows"). Placed in the Layout merge group.
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-repeat-header",
    testId: "editor-toolbar-tbl-repeat-header",
    iconName: "repeatHeaderRow",
    command: "tableRepeatHeaderRows",
    labelKey: "table.repeatHeaderRows",
    tooltipKey: "table.repeatHeaderRowsTooltip",
  });

  // Table Direction (Word's right-to-left table): mirrors the column order.
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-direction",
    testId: "editor-toolbar-tbl-direction",
    iconName: "tableDirection",
    command: "tableToggleRtl",
    labelKey: "table.direction",
    tooltipKey: "table.directionTooltip",
  });

  items.push({
    type: "button",
    id: "editor-toolbar-tbl-deleteCells",
    testId: "editor-toolbar-tbl-deleteCells",
    iconName: "table",
    command: "tableDeleteCells",
    labelKey: "table.deleteCells",
    tooltipKey: "table.deleteCellsTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-formula",
    testId: "editor-toolbar-tbl-formula",
    iconName: "table",
    command: "tableFormula",
    labelKey: "table.formula",
    tooltipKey: "table.formulaTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectCell",
    testId: "editor-toolbar-tbl-selectCell",
    iconName: "table",
    command: "tableSelectCell",
    labelKey: "table.selectCell",
    tooltipKey: "table.selectCellTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectRow",
    testId: "editor-toolbar-tbl-selectRow",
    iconName: "table",
    command: "tableSelectRow",
    labelKey: "table.selectRow",
    tooltipKey: "table.selectRowTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectColumn",
    testId: "editor-toolbar-tbl-selectColumn",
    iconName: "table",
    command: "tableSelectColumn",
    labelKey: "table.selectColumn",
    tooltipKey: "table.selectColumnTooltip",
  });
  items.push({
    type: "button",
    id: "editor-toolbar-tbl-selectTable",
    testId: "editor-toolbar-tbl-selectTable",
    iconName: "table",
    command: "tableSelectTable",
    labelKey: "table.selectTable",
    tooltipKey: "table.selectTableTooltip",
  });

  // Inline Table Layout size/direction controls (the Table Properties dialog
  // stays available for arbitrary values).
  items.push({
    type: "select",
    id: "editor-toolbar-tbl-row-height",
    testId: "editor-toolbar-tbl-row-height",
    width: "small",
    tooltipKey: "table.rowHeightTooltip",
    placeholder: t("table.ribbonRowHeight"),
    command: "tableSetRowHeight",
    options: () =>
      [18, 24, 36, 48, 72, 108].map((pt) => ({
        value: String(pt),
        label: `${pt} pt`,
      })),
  });
  items.push({
    type: "select",
    id: "editor-toolbar-tbl-column-width",
    testId: "editor-toolbar-tbl-column-width",
    width: "small",
    tooltipKey: "table.columnWidthTooltip",
    placeholder: t("table.ribbonColumnWidth"),
    command: "tableSetColumnWidth",
    options: () =>
      [36, 54, 72, 108, 144, 216].map((pt) => ({
        value: `${pt}pt`,
        label: `${pt} pt`,
      })),
  });
  items.push({
    type: "select",
    id: "editor-toolbar-tbl-text-direction",
    testId: "editor-toolbar-tbl-text-direction",
    width: "small",
    tooltipKey: "table.textDirectionTooltip",
    placeholder: t("table.ribbonTextDirection"),
    command: "tableSetCellTextDirection",
    options: () => [
      { value: "lrTb", label: t("table.textDirection.horizontal") },
      { value: "tbRl", label: t("table.textDirection.rotateRight") },
      { value: "btLr", label: t("table.textDirection.rotateLeft") },
    ],
  });

  items.push({
    type: "select",
    id: "editor-toolbar-tbl-cell-margins",
    testId: "editor-toolbar-tbl-cell-margins",
    width: "small",
    tooltipKey: "table.cellMarginsTooltip",
    placeholder: t("table.ribbonCellMargins"),
    command: "tableSetCellMargins",
    options: () => [
      { value: "narrow", label: t("table.cellMargins.narrow") },
      { value: "normal", label: t("table.cellMargins.normal") },
      { value: "wide", label: t("table.cellMargins.wide") },
    ],
  });
  // Eraser: toggles a mode where a border click merges the neighbouring cells.
  items.push({
    type: "toggle",
    id: "editor-toolbar-tbl-eraser",
    testId: "editor-toolbar-tbl-eraser",
    iconName: "tableEraser",
    command: "tableEraser",
    labelKey: "table.eraser",
    tooltipKey: "table.eraserTooltip",
  });

  // Quick Tables: ready-made calendar / list / matrix tables (Insert tab).
  items.push({
    type: "split",
    command: { name: "insertQuickTable", payload: { kind: "matrix" } },
    id: "editor-toolbar-quick-tables",
    testId: "editor-toolbar-quick-tables",
    iconName: "table",
    labelKey: "table.quick",
    tooltipKey: "table.quickTooltip",
    ribbonSize: "large",
    panelClass: "oasis-editor-quick-tables-panel",
    menu: { kind: "custom", render: (api) => QuickTablesGallery({ api }) },
  });

  // Cell vertical alignment (Word's Align Top / Center / Bottom) on the
  // Layout tab's alignment group. These are payload commands so they are
  // surfaced explicitly rather than through TABLE_LAYOUT_BUTTONS.
  for (const spec of TABLE_VERTICAL_ALIGN_BUTTONS) {
    items.push({
      type: "button",
      id: spec.id,
      testId: spec.id,
      iconName: "tableVerticalAlign",
      command: { name: spec.command, payload: spec.value },
      labelKey: spec.labelKey,
      tooltipKey: spec.labelKey,
    });
  }
  items.push({
    type: "custom",
    id: "editor-toolbar-cell-alignment-matrix",
    testId: "editor-toolbar-cell-alignment-matrix",
    tab: "tableLayout",
    group: "alignment",
    row: 1,
    ribbonSize: "large",
    render: (api) =>
      TableCellAlignmentMatrix({
        api,
        testId: "editor-toolbar-cell-alignment-matrix",
      }),
  });
}
