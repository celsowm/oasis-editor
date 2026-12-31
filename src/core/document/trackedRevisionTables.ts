import type {
  EditorStructuralRevision,
  EditorTableCellNode,
  EditorTableRowNode,
  EditorTableNode,
} from "@/core/model.js";
import {
  matchesRevision,
  markMatched,
  markResolved,
  pushIssue,
  type ResolutionContext,
  type TransformBlocks,
} from "./trackedRevisionContext.js";
import {
  resolveStructuralStyle,
  resolveTableStyle,
} from "./trackedRevisionStyles.js";
import { recordRemovedParagraphRelocations } from "./trackedRevisionAnchors.js";

function shouldRemove(
  revision: EditorStructuralRevision | undefined,
  context: ResolutionContext,
): boolean {
  if (!revision || !matchesRevision(context, revision.id)) return false;
  const removed =
    context.action === "accept"
      ? revision.type === "delete"
      : revision.type === "insert";
  if (removed) markResolved(context, revision.id);
  return removed;
}

function rawRevisionId(xml: string): string | undefined {
  return /\bw:id\s*=\s*["']([^"']+)["']/.exec(xml)?.[1];
}

function resolveRowStructuralRevision(
  row: EditorTableRowNode,
  path: string,
  context: ResolutionContext,
): EditorTableRowNode {
  const revision = row.style?.revision;
  if (!revision || !matchesRevision(context, revision.id)) return row;
  markMatched(context);

  if (context.action === "reject" && revision.type === "merge") {
    pushIssue(context, {
      kind: "cell-merge-original-unavailable",
      revisionId: revision.id,
      path,
      message:
        "The original table structure for this merge revision is not reconstructed by the core resolver yet.",
    });
    return row;
  }

  markResolved(context, revision.id);
  return {
    ...row,
    style: row.style ? { ...row.style, revision: undefined } : row.style,
  };
}

function restoreVerticalCellMerge(
  cell: EditorTableCellNode,
): EditorTableCellNode | undefined {
  const state = cell.mergeRevisionState;
  if (
    state?.orientation === "vertical" &&
    state.currentCellCount === 1 &&
    state.previousCells.length === 1
  ) {
    return structuredClone(state.previousCells[0]!);
  }

  const revision = cell.style?.revision;
  if (revision?.type === "merge" && revision.previous?.vMerge === "continue") {
    return {
      ...cell,
      blocks: [],
      rowSpan: undefined,
      vMerge: "continue",
      style: cell.style ? { ...cell.style, revision: undefined } : cell.style,
      mergeRevisionState: undefined,
    };
  }
  return undefined;
}

function resolveCellStructuralRevision(
  cell: EditorTableCellNode,
  path: string,
  context: ResolutionContext,
): EditorTableCellNode {
  const revision = cell.style?.revision;
  const mergeStateMatches =
    cell.mergeRevisionState &&
    matchesRevision(context, cell.mergeRevisionState.revisionId);

  if (revision && matchesRevision(context, revision.id)) {
    markMatched(context);
    if (context.action === "reject" && revision.type === "merge") {
      const restored = restoreVerticalCellMerge(cell);
      if (!restored) {
        pushIssue(context, {
          kind: "cell-merge-original-unavailable",
          revisionId: revision.id,
          path,
          message:
            "The previous merge topology lacks an exact semantic snapshot for safe restoration.",
        });
        return cell;
      }
      markResolved(context, revision.id);
      return restored;
    }

    markResolved(context, revision.id);
    return {
      ...cell,
      style: cell.style ? { ...cell.style, revision: undefined } : cell.style,
      ...(revision.type === "merge" ? { mergeRevisionState: undefined } : {}),
    };
  }

  if (mergeStateMatches) {
    const revisionId = cell.mergeRevisionState!.revisionId;
    markMatched(context);
    if (context.action === "accept") {
      markResolved(context, revisionId);
      return { ...cell, mergeRevisionState: undefined };
    }
    const restored = restoreVerticalCellMerge(cell);
    if (restored) {
      markResolved(context, revisionId);
      return restored;
    }
    pushIssue(context, {
      kind: "cell-merge-original-unavailable",
      revisionId,
      path: `${path}.mergeRevisionState`,
      message:
        "The preserved merge snapshot is not a supported exact vertical-cell restoration.",
    });
  }

  return cell;
}

function transformCell(
  transformBlocks: TransformBlocks,
  cell: EditorTableCellNode,
  path: string,
  context: ResolutionContext,
): EditorTableCellNode {
  let next = resolveCellStructuralRevision(cell, path, context);
  const style = resolveStructuralStyle(next.style, context);
  if (style !== next.style) next = { ...next, style };
  const blocks = transformBlocks(next.blocks, `${path}.blocks`, context);
  if (blocks !== next.blocks) next = { ...next, blocks };
  return next;
}

function transformRow(
  transformBlocks: TransformBlocks,
  row: EditorTableRowNode,
  path: string,
  context: ResolutionContext,
): EditorTableRowNode {
  let next = resolveRowStructuralRevision(row, path, context);
  const style = resolveStructuralStyle(next.style, context);
  if (style !== next.style) next = { ...next, style };

  const propertyExceptionsRevision = next.propertyExceptionsRevision;
  if (
    propertyExceptionsRevision &&
    matchesRevision(context, propertyExceptionsRevision.id)
  ) {
    markResolved(context, propertyExceptionsRevision.id);
    next = {
      ...next,
      propertyExceptions:
        context.action === "accept"
          ? next.propertyExceptions
          : structuredClone(propertyExceptionsRevision.previous),
      propertyExceptionsRevision: undefined,
      tblPrExChangeXml: undefined,
    };
  } else if (next.tblPrExChangeXml && !propertyExceptionsRevision) {
    const revisionId = rawRevisionId(next.tblPrExChangeXml);
    if (revisionId && matchesRevision(context, revisionId)) {
      markMatched(context);
      if (context.action === "accept") {
        markResolved(context, revisionId);
        next = { ...next, tblPrExChangeXml: undefined };
      } else {
        pushIssue(context, {
          kind: "table-property-exception-original-unavailable",
          revisionId,
          path: `${path}.tblPrExChangeXml`,
          message:
            "The imported w:tblPrExChange has no decodable previous w:tblPrEx snapshot.",
        });
      }
    }
  }

  const cells: EditorTableCellNode[] = [];
  let cellsChanged = false;
  for (let index = 0; index < next.cells.length; index += 1) {
    const cell = next.cells[index]!;
    const mergeState = cell.mergeRevisionState;
    if (
      mergeState &&
      mergeState.orientation === "horizontal" &&
      matchesRevision(context, mergeState.revisionId)
    ) {
      markMatched(context);
      if (context.action === "reject") {
        markResolved(context, mergeState.revisionId);
        index += Math.max(0, mergeState.currentCellCount - 1);
        for (const previous of mergeState.previousCells) {
          const restored = structuredClone(previous);
          cells.push(
            transformCell(
              transformBlocks,
              restored,
              `${path}.cells[${index}]`,
              context,
            ),
          );
        }
        cellsChanged = true;
        continue;
      }
      markResolved(context, mergeState.revisionId);
      let accepted: EditorTableCellNode = {
        ...cell,
        mergeRevisionState: undefined,
      };
      if (accepted.style?.revision?.id === mergeState.revisionId) {
        const { revision: _revision, ...rest } = accepted.style;
        accepted = {
          ...accepted,
          style: Object.keys(rest).length > 0 ? rest : undefined,
        };
      }
      cells.push(
        transformCell(
          transformBlocks,
          accepted,
          `${path}.cells[${index}]`,
          context,
        ),
      );
      cellsChanged = true;
      continue;
    }
    if (shouldRemove(cell.style?.revision, context)) {
      cellsChanged = true;
      continue;
    }
    const transformed = transformCell(
      transformBlocks,
      cell,
      `${path}.cells[${index}]`,
      context,
    );
    cells.push(transformed);
    if (transformed !== cell) cellsChanged = true;
  }
  if (cellsChanged) next = { ...next, cells };
  return next;
}

function recomputeVerticalMergeRowSpans(
  table: EditorTableNode,
): EditorTableNode {
  let changed = false;
  const rows = table.rows.map((row, rowIndex) => {
    let rowChanged = false;
    const cells = row.cells.map((cell, cellIndex) => {
      let rowSpan: number | undefined;
      if (cell.vMerge === "restart") {
        rowSpan = 1;
        for (
          let nextRowIndex = rowIndex + 1;
          nextRowIndex < table.rows.length;
          nextRowIndex += 1
        ) {
          const nextCell = table.rows[nextRowIndex]!.cells[cellIndex];
          if (!nextCell || nextCell.vMerge !== "continue") break;
          rowSpan += 1;
        }
      }
      if (cell.rowSpan === rowSpan) return cell;
      rowChanged = true;
      return { ...cell, rowSpan };
    });
    if (!rowChanged) return row;
    changed = true;
    return { ...row, cells };
  });
  return changed ? { ...table, rows } : table;
}

export function transformTable(
  transformBlocks: TransformBlocks,
  table: EditorTableNode,
  path: string,
  context: ResolutionContext,
): EditorTableNode {
  let next = table;
  const style = resolveTableStyle(next.style, context);
  if (style !== next.style) next = { ...next, style };

  const gridRevision = next.gridRevision;
  if (gridRevision && matchesRevision(context, gridRevision.id)) {
    markResolved(context, gridRevision.id);
    if (context.action === "accept") {
      next = { ...next, gridRevision: undefined };
    } else {
      next = {
        ...next,
        gridCols: [...gridRevision.previous],
        gridRevision: undefined,
      };
    }
  }

  const rows: EditorTableRowNode[] = [];
  let rowsChanged = false;
  for (let index = 0; index < next.rows.length; index += 1) {
    const row = next.rows[index]!;
    if (shouldRemove(row.style?.revision, context)) {
      rowsChanged = true;
      continue;
    }
    const transformed = transformRow(
      transformBlocks,
      row,
      `${path}.rows[${index}]`,
      context,
    );
    rows.push(transformed);
    if (transformed !== row) rowsChanged = true;
  }
  if (rowsChanged) next = { ...next, rows };
  if (rowsChanged) {
    next = recomputeVerticalMergeRowSpans(next);
    recordRemovedParagraphRelocations(table, next, context);
  }
  return next;
}
