import type {
  EditorLayoutDocument,
  EditorParagraphNode,
  EditorState,
  EditorTableCellNode,
} from "@/core/model.js";
import {
  getParagraphs,
  getParagraphText,
  paragraphOffsetToPosition,
  positionToParagraphOffset,
  getActiveSectionIndex,
  findParagraphTablePathLocation,
  getBlockParagraphs,
  resolveTablePath,
} from "@/core/model.js";
import {
  setSelection,
  moveSelectionLeft,
  moveSelectionRight,
} from "@/core/commands/selection.js";
import { isSelectionCollapsed } from "@/core/selection.js";
import {
  findPreviousWordBoundary,
  findNextWordBoundary,
} from "@/core/wordBoundaries.js";
import {
  buildTableCellLayout,
  type TableCellLayoutEntry,
} from "@/core/tableLayout.js";
import { getParagraphEntries } from "@/ui/canvas/CanvasGeometry.js";
import type { CaretBox } from "@/ui/editorUiTypes.js";
import type { CanvasLayoutSnapshotProvider } from "@/ui/canvas/canvasLayoutSnapshotProvider.js";
import type { CanvasSnapshotSlot } from "@/ui/canvas/canvasSnapshotTypes.js";
import type { CanvasLayoutSnapshot } from "@/ui/canvas/canvasSnapshotTypes.js";
import {
  buildVisualCaretIndex,
  resolveVisualSlot,
  type VisualCaretIndex,
} from "@/ui/caret/visualCaretIndex.js";
import { moveVisualVertical } from "@/ui/caret/visualCaretNavigation.js";
import { recordDuration } from "@/utils/performanceMetrics.js";
import type { CaretCause } from "@/ui/caret/caretTiming.js";
import type { CaretVisualHint } from "@/ui/caret/visualCaretIndex.js";
import { getTableOperationTargetBlocks } from "./tableOpsMutationCommands.js";

export interface UseEditorNavigationProps {
  state: () => EditorState;
  applyState: (state: EditorState) => void;
  applyTransactionalState: (
    producer: (current: EditorState) => EditorState,
  ) => void;
  surfaceRef: () => HTMLDivElement | null;
  caretBox: () => CaretBox;
  preferredColumnX: () => number | null;
  setPreferredColumnX: (x: number | null) => void;
  clearPreferredColumn: () => void;
  resetTransactionGrouping: () => void;
  focusInput: () => void;
  documentLayout: () => EditorLayoutDocument;
  canvasSnapshotProvider: CanvasLayoutSnapshotProvider;
  /**
   * Current visual zoom factor. `desiredX` and the snapshot slots both live in
   * "screen-anchored local" space, so the comparison stays correct once the
   * snapshot is built zoom-aware.
   */
  zoomFactor?: () => number;
  /** Explicit presentation cause from the keyboard boundary (CARET-05). */
  reportCaretCause?: (cause: CaretCause) => void;
  /** Preserve the chosen line for coincident wrap offsets (CARET-03). */
  reportCaretVisualHint?: (hint: CaretVisualHint) => void;
}

function getCellParagraphs(cell: EditorTableCellNode): EditorParagraphNode[] {
  return cell.blocks.flatMap(getBlockParagraphs);
}

function getBoundaryParagraphInCell(
  cell: EditorTableCellNode | undefined,
  boundary: "start" | "end",
): EditorParagraphNode | undefined {
  if (!cell) return undefined;
  const paragraphs = getCellParagraphs(cell);
  return boundary === "start"
    ? paragraphs[0]
    : paragraphs[paragraphs.length - 1];
}

/**
 * At shared wrap offsets, the rendered caret's y selects the line.
 * If geometry is stale or ambiguous, preserve literal tab typing.
 */
export function isWrappedLineStart(
  lines: readonly {
    startOffset: number;
    endOffset: number;
    top: number;
    height: number;
  }[],
  offset: number,
  caretY: number,
): boolean {
  if (offset <= 0 || !Number.isFinite(caretY)) return false;
  const matches = lines.filter(
    (line) =>
      line.startOffset <= offset &&
      line.endOffset >= offset &&
      caretY >= line.top - 0.5 &&
      caretY < line.top + line.height - 0.5,
  );
  return matches.length === 1 && matches[0]!.startOffset === offset;
}

export function createEditorNavigation(
  deps: UseEditorNavigationProps,
): ReturnType<typeof createEditorNavigationImpl> {
  return createEditorNavigationImpl(deps);
}

// eslint-disable-next-line @typescript-eslint/explicit-function-return-type
function createEditorNavigationImpl(deps: UseEditorNavigationProps) {
  // Snapshot identity is the layout revision; reuse the visual index rather
  // than scanning the document again for every key press.
  let visualRevision = 0;
  const visualIndexCache = new WeakMap<
    CanvasLayoutSnapshot,
    VisualCaretIndex
  >();
  const visualIndexFor = (snapshot: CanvasLayoutSnapshot): VisualCaretIndex => {
    const cached = visualIndexCache.get(snapshot);
    if (cached) return cached;
    const index = buildVisualCaretIndex(snapshot, ++visualRevision);
    recordDuration("caret:visual-index", 0);
    visualIndexCache.set(snapshot, index);
    return index;
  };

  const moveSelectionToParagraphBoundary = (
    boundary: "start" | "end",
    extend: boolean,
  ): boolean => {
    deps.reportCaretCause?.("keyboard");
    const state = deps.state();
    const targetParagraph = getParagraphs(state).find(
      (paragraph): boolean =>
        paragraph.id === state.selection.focus.paragraphId,
    );
    if (!targetParagraph) {
      return false;
    }

    const targetOffset =
      boundary === "start" ? 0 : getParagraphText(targetParagraph).length;
    const targetPosition = paragraphOffsetToPosition(
      targetParagraph,
      targetOffset,
    );
    deps.clearPreferredColumn();
    deps.applyState(
      setSelection(state, {
        anchor: extend ? state.selection.anchor : targetPosition,
        focus: targetPosition,
      }),
    );
    return true;
  };

  const moveSelectionToDocumentBoundary = (
    boundary: "start" | "end",
    extend: boolean,
  ): boolean => {
    deps.reportCaretCause?.("keyboard");
    const state = deps.state();
    const paragraphs = getParagraphs(state);
    if (paragraphs.length === 0) {
      return false;
    }

    const targetParagraph =
      boundary === "start" ? paragraphs[0] : paragraphs[paragraphs.length - 1];
    const targetOffset =
      boundary === "start" ? 0 : getParagraphText(targetParagraph).length;
    const targetPosition = paragraphOffsetToPosition(
      targetParagraph,
      targetOffset,
    );
    deps.clearPreferredColumn();
    deps.applyState(
      setSelection(state, {
        anchor: extend ? state.selection.anchor : targetPosition,
        focus: targetPosition,
      }),
    );
    return true;
  };

  const moveSelectionByWord = (
    direction: "left" | "right",
    extend: boolean,
  ): boolean => {
    const state = deps.state();
    const paragraphs = getParagraphs(state);
    const focusParagraphIndex = paragraphs.findIndex(
      (paragraph): boolean =>
        paragraph.id === state.selection.focus.paragraphId,
    );
    const focusParagraph = paragraphs[focusParagraphIndex];
    if (!focusParagraph) {
      return false;
    }

    const paragraphText = getParagraphText(focusParagraph);
    const focusOffset = positionToParagraphOffset(
      focusParagraph,
      state.selection.focus,
    );
    const paragraphLength = paragraphText.length;

    if (!extend && !isSelectionCollapsed(state.selection)) {
      deps.clearPreferredColumn();
      deps.applyState(
        direction === "left"
          ? moveSelectionLeft(state)
          : moveSelectionRight(state),
      );
      return true;
    }

    let targetParagraph = focusParagraph;
    let targetOffset = focusOffset;

    if (direction === "left") {
      if (focusOffset === 0 && focusParagraphIndex > 0) {
        targetParagraph = paragraphs[focusParagraphIndex - 1]!;
        targetOffset = getParagraphText(targetParagraph).length;
      } else {
        targetOffset = findPreviousWordBoundary(paragraphText, focusOffset);
      }
    } else {
      if (
        focusOffset === paragraphLength &&
        focusParagraphIndex < paragraphs.length - 1
      ) {
        targetParagraph = paragraphs[focusParagraphIndex + 1]!;
        targetOffset = 0;
      } else {
        targetOffset = findNextWordBoundary(paragraphText, focusOffset);
      }
    }

    const targetPosition = paragraphOffsetToPosition(
      targetParagraph,
      targetOffset,
    );
    deps.clearPreferredColumn();
    deps.applyState(
      setSelection(state, {
        anchor: extend ? state.selection.anchor : targetPosition,
        focus: targetPosition,
      }),
    );
    return true;
  };

  const moveVerticalByBlock = (direction: -1 | 1): boolean => {
    return moveVerticalSelection(direction, false);
  };

  const moveVerticalSelection = (
    direction: -1 | 1,
    extend: boolean,
  ): boolean => {
    deps.reportCaretCause?.("keyboard");
    const state = deps.state();
    const paragraphs = getParagraphs(state);
    const currentIndex = paragraphs.findIndex(
      (paragraph): boolean =>
        paragraph.id === state.selection.focus.paragraphId,
    );
    if (currentIndex === -1) {
      return false;
    }

    const surfaceRef = deps.surfaceRef();
    const surfaceRect = surfaceRef?.getBoundingClientRect() ?? null;
    const preferredX = deps.preferredColumnX();
    const desiredX =
      preferredX === null
        ? deps.caretBox().left + (surfaceRect?.left ?? 0)
        : preferredX;
    const snapshot = surfaceRef
      ? deps.canvasSnapshotProvider.getCanvasLayoutSnapshot({
          surface: surfaceRef,
          state,
          documentLayout: deps.documentLayout(),
          zoomFactor: deps.zoomFactor?.(),
        })
      : null;
    if (snapshot) {
      const focusParagraph = paragraphs[currentIndex]!;
      const focusOffset = positionToParagraphOffset(
        focusParagraph,
        state.selection.focus,
      );
      const index = visualIndexFor(snapshot);
      const currentSlot = resolveVisualSlot(index, focusOffset, {
        paragraphId: focusParagraph.id,
      });
      const currentZone = snapshot.paragraphsById
        .get(focusParagraph.id)
        ?.find(
          (entry): boolean => entry.pageIndex === currentSlot?.pageIndex,
        )?.zone;
      const moved = currentSlot
        ? moveVisualVertical(index, currentSlot, direction, desiredX)
        : undefined;
      const targetParagraph = moved
        ? paragraphs.find(
            (paragraph): boolean => paragraph.id === moved.slot.paragraphId,
          )
        : undefined;
      if (
        moved &&
        targetParagraph &&
        moved.slot.zone === (currentZone ?? "main")
      ) {
        const targetPosition = paragraphOffsetToPosition(
          targetParagraph,
          moved.slot.offset,
        );
        deps.reportCaretVisualHint?.({
          paragraphId: targetParagraph.id,
          offset: moved.slot.offset,
          top: moved.slot.top,
        });
        deps.setPreferredColumnX(desiredX);
        deps.resetTransactionGrouping();
        deps.applyTransactionalState((current): EditorState =>
          setSelection(current, {
            anchor: extend ? current.selection.anchor : targetPosition,
            focus: targetPosition,
          }),
        );
        deps.focusInput();
        return true;
      }
    }

    let targetIndex = currentIndex + direction;
    const tableLocation = findParagraphTablePathLocation(
      state.document,
      state.selection.focus.paragraphId,
      getActiveSectionIndex(state),
    );
    const innermost =
      tableLocation?.tablePath[tableLocation.tablePath.length - 1];
    if (tableLocation && innermost) {
      const targetBlocks = getTableOperationTargetBlocks(
        state,
        tableLocation.zone,
      );
      const resolved = resolveTablePath(targetBlocks, tableLocation.tablePath);
      const table = resolved?.[resolved.length - 1]?.table;

      if (table) {
        const tableLayout = buildTableCellLayout(table);
        const currentCell = tableLayout.find(
          (entry): boolean =>
            entry.rowIndex === innermost.rowIndex &&
            entry.cellIndex === innermost.cellIndex,
        );
        if (currentCell) {
          const candidateRows: number[] = [];
          for (
            let rowIndex = currentCell.visualRowIndex + direction;
            rowIndex >= 0 && rowIndex < table.rows.length;
            rowIndex += direction
          ) {
            candidateRows.push(rowIndex);
          }

          for (const rowIndex of candidateRows) {
            const rowCandidates = tableLayout.filter(
              (entry): boolean =>
                entry.visualRowIndex === rowIndex &&
                getCellParagraphs(entry.cell).length > 0 &&
                entry.cell.vMerge !== "continue",
            );
            if (rowCandidates.length === 0) {
              continue;
            }

            const scoredCandidates = rowCandidates
              .map(
                (entry): { entry: TableCellLayoutEntry; distance: number } => {
                  const paragraphId = getBoundaryParagraphInCell(
                    entry.cell,
                    "start",
                  )?.id;
                  const cellRect = paragraphId
                    ? snapshot?.paragraphs.find(
                        (paragraph): boolean | undefined =>
                          paragraph.paragraphId === paragraphId &&
                          paragraph.tableCell &&
                          paragraph.tableCell.tableId === table.id,
                      )?.tableCell
                    : null;
                  const left = cellRect?.left ?? desiredX;
                  const right = cellRect
                    ? cellRect.left + cellRect.width
                    : desiredX;
                  const distance =
                    desiredX < left
                      ? left - desiredX
                      : desiredX > right
                        ? desiredX - right
                        : 0;
                  return { entry, distance };
                },
              )
              .sort((left, right): number => left.distance - right.distance);

            const candidate = scoredCandidates[0]?.entry;
            if (!candidate) {
              continue;
            }

            const targetParagraph = getBoundaryParagraphInCell(
              candidate.cell,
              direction < 0 ? "end" : "start",
            );
            targetIndex = targetParagraph
              ? paragraphs.findIndex(
                  (paragraph): boolean => paragraph.id === targetParagraph.id,
                )
              : -1;
            break;
          }
        } else if (direction < 0) {
          const firstParagraph = getBoundaryParagraphInCell(
            table.rows[0]?.cells[0],
            "start",
          );
          if (firstParagraph) {
            targetIndex =
              paragraphs.findIndex(
                (paragraph): boolean => paragraph.id === firstParagraph.id,
              ) - 1;
          }
        } else {
          const lastRow = table.rows[table.rows.length - 1];
          const lastCell = lastRow?.cells[lastRow.cells.length - 1];
          const lastParagraph = getBoundaryParagraphInCell(lastCell, "end");
          if (lastParagraph) {
            targetIndex =
              paragraphs.findIndex(
                (paragraph): boolean => paragraph.id === lastParagraph.id,
              ) + 1;
          }
        }
      }
    }

    if (targetIndex < 0 || targetIndex >= paragraphs.length) {
      return false;
    }

    const targetParagraph = paragraphs[targetIndex];
    let offset = 0;
    const targetEntries = snapshot
      ? getParagraphEntries(snapshot, targetParagraph.id)
      : [];
    const targetEntry =
      direction < 0
        ? targetEntries[targetEntries.length - 1]
        : targetEntries[0];
    if (targetEntry && targetEntry.lines.length > 0) {
      const lines = targetEntry.lines;
      const boundaryLine = direction < 0 ? lines[lines.length - 1]! : lines[0]!;
      offset = boundaryLine.slots.length
        ? boundaryLine.slots.reduce(
            (best, slot): CanvasSnapshotSlot =>
              Math.abs(desiredX - slot.left) < Math.abs(desiredX - best.left)
                ? slot
                : best,
            boundaryLine.slots[0]!,
          ).offset
        : 0;
    } else {
      offset = Math.min(
        positionToParagraphOffset(targetParagraph, state.selection.focus),
        getParagraphText(targetParagraph).length,
      );
    }

    deps.setPreferredColumnX(desiredX);
    deps.resetTransactionGrouping();
    deps.applyTransactionalState((current): EditorState =>
      setSelection(current, {
        anchor: extend
          ? current.selection.anchor
          : paragraphOffsetToPosition(targetParagraph, offset),
        focus: paragraphOffsetToPosition(targetParagraph, offset),
      }),
    );
    deps.focusInput();
    return true;
  };

  const isCaretAtWrappedLineStart = (): boolean => {
    const state = deps.state();
    if (!isSelectionCollapsed(state.selection)) return false;
    const surface = deps.surfaceRef();
    const caret = deps.caretBox();
    if (!surface || !caret.visible) return false;
    const p = getParagraphs(state).find(
      (p) => p.id === state.selection.focus.paragraphId,
    );
    if (!p) return false;
    const offset = positionToParagraphOffset(p, state.selection.focus);
    if (offset <= 0) return false;
    const snapshot = deps.canvasSnapshotProvider.getCanvasLayoutSnapshot({
      surface,
      state,
      documentLayout: deps.documentLayout(),
      zoomFactor: deps.zoomFactor?.(),
    });
    if (!snapshot) return false;
    const entries = getParagraphEntries(snapshot, p.id);
    return isWrappedLineStart(
      entries.flatMap((entry) => entry.lines),
      offset,
      caret.top + snapshot.surfaceRect.top + Math.min(1, caret.height / 2),
    );
  };

  return {
    isCaretAtWrappedLineStart,
    reportCaretCause: deps.reportCaretCause,
    moveSelectionToParagraphBoundary,
    moveSelectionToDocumentBoundary,
    moveSelectionByWord,
    moveVerticalByBlock,
    moveVerticalSelection,
  };
}
