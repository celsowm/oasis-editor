import {
  createEditorParagraph,
  createEditorTableCell,
  createEditorTableRow,
} from "@/core/editorState.js";
import {
  getBlockParagraphs,
  type EditorBlockNode,
  type EditorEditingZone,
  type EditorState,
  type EditorTableCellNode,
  type EditorTableNode,
  type EditorTableRowNode,
  EditorParagraphNode,
} from "@/core/model.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import {
  findCellAtVisualColumn,
  findFirstNavigableParagraphInTable,
  getRowVisualWidth,
  getTableVisualWidth,
} from "./tableOpsSelectionNavigation.js";
import {
  commitTableMutation,
  resolveLocationTableMutation,
} from "./tableOpsMutationCommands.js";
import {
  canGrowTableColumns,
  canGrowTableRows,
  createTableRevisionMetadata,
} from "@/core/commands/table/tableCommandUtils.js";

/** Stamps a track-changes revision of `type` onto `target.style`, preserving any existing style. */
function markTableRevision<TStyle extends { revision?: unknown }>(
  target: { style?: TStyle },
  type: "insert" | "delete",
): void {
  target.style = {
    ...(target.style ?? {}),
    revision: { ...createTableRevisionMetadata(), type },
  } as TStyle;
}

function firstParagraphInCell(
  cell: EditorTableCellNode | null | undefined,
): EditorParagraphNode | null {
  if (!cell) return null;
  for (const block of cell.blocks) {
    const paragraph = getBlockParagraphs(block)[0];
    if (paragraph) return paragraph;
  }
  return null;
}

/**
 * Resolves the paragraph to move the caret into after a row/column mutation.
 * Cell stories are recursive, so this deliberately searches through nested
 * tables instead of assuming `blocks[0]` is a paragraph.
 */
function resolveNextTableParagraph(
  tableBlock: EditorTableNode,
  targetCell: EditorTableCellNode | null | undefined,
  fallbackRow?: EditorTableRowNode,
): EditorParagraphNode | null {
  const targetParagraph = firstParagraphInCell(targetCell);
  if (targetParagraph) return targetParagraph;
  if (fallbackRow) {
    for (const cell of fallbackRow.cells) {
      if (cell.vMerge === "continue") continue;
      const paragraph = firstParagraphInCell(cell);
      if (paragraph) return paragraph;
    }
  }
  return findFirstNavigableParagraphInTable(tableBlock);
}

interface TableRowColumnOperationsDeps {
  getTargetBlocks: (
    state: EditorState,
    zone: EditorEditingZone,
  ) => EditorBlockNode[];
}

export function createTableRowColumnOperations(
  deps: TableRowColumnOperationsDeps,
): ReturnType<typeof createTableRowColumnOperationsImpl> {
  return createTableRowColumnOperationsImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createTableRowColumnOperationsImpl(
  deps: TableRowColumnOperationsDeps,
) {
  const insertSelectedTableRow = (
    current: EditorState,
    direction: -1 | 1,
  ): EditorState => {
    const mut = resolveLocationTableMutation(current, deps.getTargetBlocks);
    if (!mut) return current;
    const { tableBlock, location, targetBlocks } = mut;

    const sourceRow = tableBlock.rows[location.rowIndex];
    if (!sourceRow || !canGrowTableRows(tableBlock.rows.length)) {
      return current;
    }

    const insertIndex = Math.max(
      0,
      Math.min(
        tableBlock.rows.length,
        location.rowIndex + (direction > 0 ? 1 : 0),
      ),
    );

    const hasVerticalSpansInTable = tableBlock.rows.some((row): boolean =>
      row.cells.some(
        (cell): boolean =>
          Math.max(1, cell.rowSpan ?? 1) > 1 || cell.vMerge !== undefined,
      ),
    );

    let blankRow: EditorTableRowNode;
    if (hasVerticalSpansInTable) {
      const tableLayout = buildTableCellLayout(tableBlock);
      const selectedEntry = tableLayout.find(
        (layoutEntry): boolean =>
          layoutEntry.rowIndex === location.rowIndex &&
          layoutEntry.cellIndex === location.cellIndex,
      );
      const sourceEntries = tableLayout.filter(
        (layoutEntry): boolean => layoutEntry.rowIndex === location.rowIndex,
      );
      const templateEntries =
        sourceEntries.length > 0
          ? sourceEntries
          : tableLayout.filter(
              (layoutEntry): boolean =>
                layoutEntry.rowIndex === Math.max(0, location.rowIndex - 1),
            );
      blankRow = createEditorTableRow(
        templateEntries.map((layoutEntry): EditorTableCellNode => {
          const spanningEntry = tableLayout.find(
            (candidate): boolean =>
              candidate.visualColumnIndex === layoutEntry.visualColumnIndex &&
              candidate.visualRowIndex < insertIndex &&
              candidate.visualRowIndex + candidate.rowSpan > insertIndex,
          );
          if (spanningEntry) {
            spanningEntry.cell.rowSpan =
              Math.max(1, spanningEntry.cell.rowSpan ?? 1) + 1;
            spanningEntry.cell.vMerge = "restart";
            const placeholder = createEditorTableCell(
              [createEditorParagraph("")],
              layoutEntry.colSpan,
            );
            placeholder.blocks = [];
            placeholder.vMerge = "continue";
            return placeholder;
          }

          return createEditorTableCell(
            [createEditorParagraph("")],
            layoutEntry.colSpan,
          );
        }),
      );
      if (current.trackChangesEnabled) {
        markTableRevision(blankRow, "insert");
      }
      tableBlock.rows.splice(insertIndex, 0, blankRow);

      const targetVisualColumn =
        selectedEntry?.visualColumnIndex ?? location.cellIndex;
      const targetCell = findCellAtVisualColumn(blankRow, targetVisualColumn);
      const nextParagraph = resolveNextTableParagraph(
        tableBlock,
        targetCell,
        blankRow,
      );
      return commitTableMutation(
        current,
        targetBlocks,
        location.zone,
        nextParagraph,
      );
    }

    blankRow = createEditorTableRow(
      sourceRow.cells.map((cell): EditorTableCellNode =>
        createEditorTableCell(
          [createEditorParagraph("")],
          Math.max(1, cell.colSpan ?? 1),
        ),
      ),
    );
    if (current.trackChangesEnabled) {
      markTableRevision(blankRow, "insert");
    }
    tableBlock.rows.splice(insertIndex, 0, blankRow);

    const targetCell =
      blankRow.cells[Math.min(location.cellIndex, blankRow.cells.length - 1)];
    const nextParagraph = resolveNextTableParagraph(
      tableBlock,
      targetCell,
      blankRow,
    );
    return commitTableMutation(
      current,
      targetBlocks,
      location.zone,
      nextParagraph,
    );
  };

  /** Final-cell Tab appends at the physical end and enters the first new cell.
   * Existing vertical merges must not grow into the new row. */
  const appendTableRowForTab = (current: EditorState): EditorState => {
    const mut = resolveLocationTableMutation(current, deps.getTargetBlocks);
    if (!mut) return current;
    const { tableBlock, targetBlocks, location } = mut;
    const last = tableBlock.rows[tableBlock.rows.length - 1];
    if (!last || !last.cells.length) return current;
    // Use the last physical row as a template. Explicit merge continuations
    // become independent empty cells; the previous merge stays unchanged.
    const cells = last.cells.map((cell) => {
      const blank = createEditorTableCell(
        [createEditorParagraph("")],
        Math.max(1, cell.colSpan ?? 1),
      );
      if (cell.style) {
        const { revision: _revision, ...style } = cell.style;
        blank.style = style;
      }
      return blank;
    });
    // Imported implicit row spans may omit continuation cells. Fill any
    // remaining grid width rather than extending the old vertical span.
    const gridWidth = Math.max(
      tableBlock.gridCols?.length ?? 0,
      getTableVisualWidth(tableBlock),
    );
    const width = cells.reduce(
      (sum, cell) => sum + Math.max(1, cell.colSpan ?? 1),
      0,
    );
    for (let col = width; col < gridWidth; col++) {
      cells.push(createEditorTableCell([createEditorParagraph("")]));
    }
    const blankRow = createEditorTableRow(cells);
    if (current.trackChangesEnabled) markTableRevision(blankRow, "insert");
    tableBlock.rows.push(blankRow);
    return commitTableMutation(
      current,
      targetBlocks,
      location.zone,
      firstParagraphInCell(cells[0]),
    );
  };

  const deleteSelectedTableRow = (current: EditorState): EditorState => {
    const mut = resolveLocationTableMutation(current, deps.getTargetBlocks);
    if (!mut) return current;
    const { tableBlock, location, targetBlocks } = mut;

    if (tableBlock.rows.length <= 1 && !current.trackChangesEnabled) {
      return current;
    }

    const rowToDelete = tableBlock.rows[location.rowIndex];
    if (!rowToDelete) {
      return current;
    }
    if (current.trackChangesEnabled) {
      markTableRevision(rowToDelete, "delete");
      return commitTableMutation(current, targetBlocks, location.zone, null);
    }

    const blockedByRestartCell = rowToDelete.cells.some(
      (cell): boolean =>
        cell.vMerge !== "continue" && Math.max(1, cell.rowSpan ?? 1) > 1,
    );
    if (blockedByRestartCell) {
      return current;
    }

    const hasVerticalSpansInTable = tableBlock.rows.some((row): boolean =>
      row.cells.some(
        (cell): boolean =>
          Math.max(1, cell.rowSpan ?? 1) > 1 || cell.vMerge !== undefined,
      ),
    );

    const selectedEntry = hasVerticalSpansInTable
      ? buildTableCellLayout(tableBlock).find(
          (layoutEntry): boolean =>
            layoutEntry.rowIndex === location.rowIndex &&
            layoutEntry.cellIndex === location.cellIndex,
        )
      : null;

    if (hasVerticalSpansInTable) {
      const tableLayout = buildTableCellLayout(tableBlock);
      for (const entry of tableLayout) {
        if (
          entry.visualRowIndex < location.rowIndex &&
          entry.visualRowIndex + entry.rowSpan > location.rowIndex
        ) {
          entry.cell.rowSpan = Math.max(1, entry.cell.rowSpan ?? 1) - 1;
          if (entry.cell.rowSpan <= 1) {
            entry.cell.rowSpan = undefined;
            entry.cell.vMerge = undefined;
          } else {
            entry.cell.vMerge = "restart";
          }
        }
      }
    }

    tableBlock.rows.splice(location.rowIndex, 1);

    const nextRow =
      tableBlock.rows[Math.min(location.rowIndex, tableBlock.rows.length - 1)];
    const targetCell = nextRow
      ? findCellAtVisualColumn(
          nextRow,
          Math.min(
            selectedEntry?.visualColumnIndex ?? location.cellIndex,
            Math.max(0, getRowVisualWidth(nextRow) - 1),
          ),
        )
      : null;
    const nextParagraph = resolveNextTableParagraph(tableBlock, targetCell);
    return commitTableMutation(
      current,
      targetBlocks,
      location.zone,
      nextParagraph,
    );
  };

  const insertSelectedTableColumn = (
    current: EditorState,
    direction: -1 | 1,
  ): EditorState => {
    const mut = resolveLocationTableMutation(current, deps.getTargetBlocks);
    if (!mut) return current;
    const { tableBlock, location, targetBlocks } = mut;

    if (!canGrowTableColumns(getTableVisualWidth(tableBlock))) {
      return current;
    }

    const hasHorizontalSpansInTable = tableBlock.rows.some((row): boolean =>
      row.cells.some((cell): boolean => Math.max(1, cell.colSpan ?? 1) > 1),
    );

    if (hasHorizontalSpansInTable) {
      const tableLayout = buildTableCellLayout(tableBlock);
      const selectedEntry = tableLayout.find(
        (entry): boolean =>
          entry.rowIndex === location.rowIndex &&
          entry.cellIndex === location.cellIndex,
      );
      const insertVisualColumn =
        (selectedEntry?.visualColumnIndex ?? location.cellIndex) +
        (direction > 0 ? Math.max(1, selectedEntry?.colSpan ?? 1) : 0);

      for (const row of tableBlock.rows) {
        const nextCells: EditorTableCellNode[] = [];
        let visualCursor = 0;
        let inserted = false;

        for (const cell of row.cells) {
          const span = Math.max(1, cell.colSpan ?? 1);
          if (!inserted && insertVisualColumn <= visualCursor) {
            const insertedCell = createEditorTableCell([
              createEditorParagraph(""),
            ]);
            if (current.trackChangesEnabled) {
              markTableRevision(insertedCell, "insert");
            }
            nextCells.push(insertedCell);
            inserted = true;
          }

          if (
            !inserted &&
            visualCursor < insertVisualColumn &&
            insertVisualColumn < visualCursor + span
          ) {
            nextCells.push({
              ...cell,
              colSpan: span + 1,
              ...(current.trackChangesEnabled
                ? {
                    style: {
                      ...(cell.style ?? {}),
                      revision: {
                        ...createTableRevisionMetadata(),
                        type: "merge" as const,
                        previous: { colSpan: cell.colSpan },
                      },
                    },
                  }
                : {}),
            });
            inserted = true;
          } else {
            nextCells.push(cell);
          }

          visualCursor += span;
        }

        if (!inserted) {
          const insertedCell = createEditorTableCell([
            createEditorParagraph(""),
          ]);
          if (current.trackChangesEnabled) {
            markTableRevision(insertedCell, "insert");
          }
          nextCells.push(insertedCell);
        }

        row.cells = nextCells;
      }

      const targetRow = tableBlock.rows[location.rowIndex];
      const targetCell = targetRow
        ? findCellAtVisualColumn(targetRow, insertVisualColumn)
        : null;
      const nextParagraph = resolveNextTableParagraph(tableBlock, targetCell);
      return commitTableMutation(
        current,
        targetBlocks,
        location.zone,
        nextParagraph,
      );
    }

    const insertIndex = Math.max(
      0,
      Math.min(
        tableBlock.rows[0]?.cells.length ?? 0,
        location.cellIndex + (direction > 0 ? 1 : 0),
      ),
    );

    for (const row of tableBlock.rows) {
      const insertedCell = createEditorTableCell([createEditorParagraph("")]);
      if (current.trackChangesEnabled) {
        markTableRevision(insertedCell, "insert");
      }
      row.cells.splice(insertIndex, 0, insertedCell);
    }

    const targetRow = tableBlock.rows[location.rowIndex];
    const targetCell = targetRow?.cells[insertIndex];
    const nextParagraph = resolveNextTableParagraph(tableBlock, targetCell);
    return commitTableMutation(
      current,
      targetBlocks,
      location.zone,
      nextParagraph,
    );
  };

  const deleteSelectedTableColumn = (current: EditorState): EditorState => {
    const mut = resolveLocationTableMutation(current, deps.getTargetBlocks);
    if (!mut) return current;
    const { tableBlock, location, targetBlocks } = mut;

    if (getTableVisualWidth(tableBlock) <= 1) {
      return current;
    }

    if (current.trackChangesEnabled) {
      const layout = buildTableCellLayout(tableBlock);
      const selected = layout.find(
        (entry): boolean =>
          entry.rowIndex === location.rowIndex &&
          entry.cellIndex === location.cellIndex,
      );
      const visualColumn = selected?.visualColumnIndex ?? location.cellIndex;
      for (const row of tableBlock.rows) {
        const cell = findCellAtVisualColumn(row, visualColumn);
        if (cell) {
          markTableRevision(cell, "delete");
        }
      }
      return commitTableMutation(current, targetBlocks, location.zone, null);
    }

    const hasHorizontalSpansInTable = tableBlock.rows.some((row): boolean =>
      row.cells.some((cell): boolean => Math.max(1, cell.colSpan ?? 1) > 1),
    );

    if (hasHorizontalSpansInTable) {
      const tableLayout = buildTableCellLayout(tableBlock);
      const selectedEntry = tableLayout.find(
        (entry): boolean =>
          entry.rowIndex === location.rowIndex &&
          entry.cellIndex === location.cellIndex,
      );
      const deleteVisualColumn =
        selectedEntry?.visualColumnIndex ?? location.cellIndex;

      for (const row of tableBlock.rows) {
        const nextCells: EditorTableCellNode[] = [];
        let visualCursor = 0;

        for (const cell of row.cells) {
          const span = Math.max(1, cell.colSpan ?? 1);
          if (
            deleteVisualColumn >= visualCursor &&
            deleteVisualColumn < visualCursor + span
          ) {
            if (span > 1) {
              nextCells.push({
                ...cell,
                colSpan: span - 1 > 1 ? span - 1 : undefined,
              });
            }
          } else {
            nextCells.push(cell);
          }

          visualCursor += span;
        }

        row.cells = nextCells;
      }

      const targetRow = tableBlock.rows[location.rowIndex];
      const targetCell =
        targetRow &&
        findCellAtVisualColumn(
          targetRow,
          Math.min(
            deleteVisualColumn,
            Math.max(0, getRowVisualWidth(targetRow) - 1),
          ),
        );
      const nextParagraph = resolveNextTableParagraph(tableBlock, targetCell);
      return commitTableMutation(
        current,
        targetBlocks,
        location.zone,
        nextParagraph,
      );
    }

    if (tableBlock.rows[0]?.cells.length <= 1) {
      return current;
    }

    for (const row of tableBlock.rows) {
      row.cells.splice(location.cellIndex, 1);
    }

    const targetRow = tableBlock.rows[location.rowIndex];
    const targetCell =
      targetRow?.cells[
        Math.min(location.cellIndex, targetRow.cells.length - 1)
      ];
    const nextParagraph = resolveNextTableParagraph(tableBlock, targetCell);
    return commitTableMutation(
      current,
      targetBlocks,
      location.zone,
      nextParagraph,
    );
  };

  return {
    insertSelectedTableRow,
    appendTableRowForTab,
    deleteSelectedTableRow,
    insertSelectedTableColumn,
    deleteSelectedTableColumn,
  };
}
