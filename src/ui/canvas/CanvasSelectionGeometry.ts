import { getSelectedObjectRun } from "@/core/commands/selectedObjectRun.js";
import { readNativeChartAnchor } from "@/ooxml/word/nativeChartAnchor.js";
import { normalizeSelection } from "@/core/selection.js";
import {
  getParagraphs,
  getRunImage,
  getRunTextBox,
  positionToParagraphOffset,
  getDocumentSections,
  type EditorBlockNode,
  type EditorDocument,
  type EditorEditingZone,
  type EditorState,
  type EditorTableNode,
} from "@/core/model.js";
import { buildTableCellLayout } from "@/core/tableLayout.js";
import type {
  CaretBox,
  FloatingAnchorBox,
  InputBox,
  SelectionBox,
} from "@/ui/editorUiTypes.js";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotParagraph,
} from "./CanvasLayoutSnapshot.js";
import type { CanvasSnapshotSlot } from "@/ui/canvas/canvasSnapshotTypes.js";
import { resolveCaretMetrics } from "@/ui/caret/caretMetrics.js";
import type { CaretVisualHint } from "@/ui/caret/visualCaretIndex.js";
import {
  buildObjectScene,
  resolvePlacedInstance,
  type PlacedObjectKind,
  type PlacedObjectPlacement,
} from "@/layoutProjection/objectScene.js";

export interface SelectedImageSelectionBox {
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees (0 when not rotated). */
  rotation: number;
}

export interface SelectedTextBoxSelectionBox {
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Shape rotation in degrees (0 when not rotated). */
  rotation: number;
  /** True when the selected text box is a floating (anchored) drawing. */
  floating: boolean;
}

/** Bounding box of the table containing the caret, for the move/resize handles. */
export interface SelectedTableBox {
  tableId: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CanvasSelectionGeometryResult {
  selectionBoxes: SelectionBox[];
  caretBox: CaretBox;
  inputBox: InputBox;
  selectedImageBox: SelectedImageSelectionBox | null;
  selectedTextBoxBox: SelectedTextBoxSelectionBox | null;
  selectedTableBox: SelectedTableBox | null;
  floatingAnchor: FloatingAnchorBox | null;
}

const TEXT_SELECTION_ANTIALIAS_OVERSCAN_PX = 1;
const TEXT_SELECTION_LEADING_BEARING_INSET_PX = 1;

function getParagraphTextAtOffset(
  paragraph: CanvasSnapshotParagraph,
  offset: number,
): string {
  return (
    paragraph.paragraph.runs.map((run): string => run.text).join("")[offset] ??
    ""
  );
}

function isSelectionEdgeWhitespace(char: string): boolean {
  return char === " " || char === "\t" || char === "\n";
}

function getParagraphSelectionRange(
  paragraphId: string,
  paragraphIndexById: Map<string, number>,
  normalized: ReturnType<typeof normalizeSelection>,
): { start: number; end: number } | null {
  if (normalized.isCollapsed) {
    return null;
  }
  const paragraphIndex = paragraphIndexById.get(paragraphId);
  if (paragraphIndex === undefined) {
    return null;
  }
  if (
    paragraphIndex < normalized.startIndex ||
    paragraphIndex > normalized.endIndex
  ) {
    return null;
  }

  if (normalized.startIndex === normalized.endIndex) {
    return {
      start: normalized.startParagraphOffset,
      end: normalized.endParagraphOffset,
    };
  }

  if (paragraphId === normalized.start.paragraphId) {
    return {
      start: normalized.startParagraphOffset,
      end: Number.POSITIVE_INFINITY,
    };
  }

  if (paragraphId === normalized.end.paragraphId) {
    return {
      start: 0,
      end: normalized.endParagraphOffset,
    };
  }

  return {
    start: 0,
    end: Number.POSITIVE_INFINITY,
  };
}

interface CaretSlotBox {
  caretWidth?: number;
  left: number;
  top: number;
  height: number;
  baseline?: number;
  ascent?: number;
  descent?: number;
}

function resolveCaretSlot(
  paragraphs: CanvasSnapshotParagraph[],
  focusOffset: number,
  hint?: CaretVisualHint,
): CaretSlotBox | null {
  if (paragraphs.length === 0) return null;
  const tableCellKey = (
    paragraph: CanvasSnapshotParagraph,
  ): string | undefined => {
    const cell = paragraph.tableCell;
    return cell
      ? `${cell.tableId}:${cell.rowIndex}:${cell.cellIndex}`
      : undefined;
  };
  const inRange = (paragraph: CanvasSnapshotParagraph): boolean =>
    focusOffset >= paragraph.startOffset && focusOffset <= paragraph.endOffset;
  // Repeated headers/footers, column fragments and repeated table-cell content
  // share a paragraph id. The navigation hint carries the page/column/cell
  // occurrence so the painted caret does not jump to the first instance.
  const matchesHint = (paragraph: CanvasSnapshotParagraph): boolean => {
    if (!hint || paragraph.paragraphId !== hint.paragraphId) return false;
    if (
      hint.pageIndex !== undefined &&
      paragraph.pageIndex !== hint.pageIndex
    ) {
      return false;
    }
    if (
      hint.columnIndex !== undefined &&
      paragraph.columnIndex !== hint.columnIndex
    ) {
      return false;
    }
    if (
      hint.tableCellKey !== undefined &&
      tableCellKey(paragraph) !== hint.tableCellKey
    ) {
      return false;
    }
    return true;
  };
  const containingSegment =
    (hint
      ? paragraphs.find(
          (paragraph): boolean => matchesHint(paragraph) && inRange(paragraph),
        )
      : undefined) ??
    (hint ? paragraphs.find(matchesHint) : undefined) ??
    paragraphs.find(inRange) ??
    paragraphs[paragraphs.length - 1]!;
  const slots = containingSegment.lines.flatMap(
    (line): CanvasSnapshotSlot[] => line.slots,
  );
  if (slots.length === 0) {
    const height = Math.max(1, containingSegment.height || 16);
    return {
      left: containingSegment.left,
      top: containingSegment.top,
      height,
      baseline: containingSegment.top + height * 0.8,
      ascent: height * 0.8,
      descent: height * 0.2,
    };
  }

  const hinted =
    hint && hint.paragraphId === containingSegment.paragraphId
      ? slots.find(
          (slot): boolean =>
            slot.offset === hint.offset && Math.abs(slot.top - hint.top) < 0.5,
        )
      : undefined;
  let best = hinted ?? slots[0]!;
  let bestDistance = Math.abs(focusOffset - best.offset);
  for (const slot of slots) {
    const distance = Math.abs(focusOffset - slot.offset);
    if (distance < bestDistance) {
      best = slot;
      bestDistance = distance;
    }
  }
  if (best.caretWidth) return best;
  const firstLine = containingSegment.lines[0];
  const shouldIncludeSpacingBefore =
    containingSegment.startOffset === 0 &&
    firstLine !== undefined &&
    focusOffset >= firstLine.startOffset &&
    // A wrap's end offset belongs to the next visual line. Only the final
    // line keeps paragraph-end spacingBefore geometry (CARET-03).
    (focusOffset < firstLine.endOffset ||
      firstLine.endOffset === containingSegment.endOffset) &&
    best.top > containingSegment.top;
  const baseline =
    best.baseline ?? best.top + (best.ascent ?? best.height * 0.8);
  const descent =
    best.descent ?? Math.max(0, best.top + best.height - baseline);
  if (shouldIncludeSpacingBefore) {
    const top = containingSegment.top;
    return {
      left: best.left,
      top,
      height: best.top + best.height - top,
      baseline,
      ascent: Math.max(1, baseline - top),
      descent,
    };
  }
  return {
    left: best.left,
    top: best.top,
    height: best.height,
    baseline,
    ascent: best.ascent ?? Math.max(1, baseline - best.top),
    descent,
  };
}

function findTableByIdInBlocks(
  blocks: readonly EditorBlockNode[] | undefined,
  tableId: string,
): EditorTableNode | null {
  if (!blocks) return null;
  for (const block of blocks) {
    if (block.type !== "table") continue;
    if (block.id === tableId) return block;
    for (const row of block.rows) {
      for (const cell of row.cells) {
        const nested = findTableByIdInBlocks(cell.blocks, tableId);
        if (nested) return nested;
      }
    }
  }
  return null;
}

function findTableById(
  document: EditorDocument,
  tableId: string,
): EditorTableNode | null {
  for (const section of getDocumentSections(document)) {
    for (const blocks of [
      section.blocks,
      section.header,
      section.firstPageHeader,
      section.evenPageHeader,
      section.footer,
      section.firstPageFooter,
      section.evenPageFooter,
    ]) {
      const table = findTableByIdInBlocks(blocks, tableId);
      if (table) return table;
    }
  }
  for (const footnote of Object.values(document.footnotes?.items ?? {})) {
    const table = findTableByIdInBlocks(footnote.blocks, tableId);
    if (table) return table;
  }
  return null;
}

/** Structural view of the snapshot's inline/floating image and text-box entries. */
interface SnapshotObjectEntry {
  paragraphId: string;
  zone: EditorEditingZone;
  footnoteId?: string;
  pageIndex: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  rotation?: number;
  behindDoc?: boolean;
}

/**
 * OT-B08: repeated page/column/cell occurrences of one logical object share
 * paragraph id and offsets. Resolve the painted instance through the canonical
 * object scene using the navigation hint instead of taking the first match.
 */
function resolveObjectInstance<T extends SnapshotObjectEntry>(
  snapshot: CanvasLayoutSnapshot,
  entries: readonly T[],
  kind: PlacedObjectKind,
  floating: boolean,
  hint: CaretVisualHint | undefined,
): T | null {
  if (entries.length === 0) return null;
  if (entries.length === 1 || !hint) return entries[0]!;
  const scene = buildObjectScene(
    entries.map((entry): PlacedObjectPlacement => {
      const segments = snapshot.paragraphsById.get(entry.paragraphId) ?? [];
      const segment =
        segments.find(
          (candidate): boolean =>
            candidate.pageIndex === entry.pageIndex &&
            entry.startOffset >= candidate.startOffset &&
            entry.startOffset <= candidate.endOffset,
        ) ??
        segments.find(
          (candidate): boolean => candidate.pageIndex === entry.pageIndex,
        );
      const cell = segment?.tableCell;
      return {
        kind,
        floating,
        paragraphId: entry.paragraphId,
        startOffset: entry.startOffset,
        endOffset: entry.endOffset,
        zone: entry.zone,
        footnoteId: entry.footnoteId,
        pageIndex: entry.pageIndex,
        columnIndex: segment?.columnIndex,
        tableCellKey: cell
          ? `${cell.tableId}:${cell.rowIndex}:${cell.cellIndex}`
          : undefined,
        left: entry.left,
        top: entry.top,
        width: entry.width,
        height: entry.height,
        rotationDeg: entry.rotation ?? 0,
        behindDoc: entry.behindDoc ?? false,
      };
    }),
  );
  const resolved = resolvePlacedInstance(scene, {
    pageIndex: hint.pageIndex,
    columnIndex: hint.columnIndex,
    tableCellKey: hint.tableCellKey,
    top: hint.top,
  });
  const index = resolved ? scene.indexOf(resolved) : 0;
  return entries[index >= 0 ? index : 0]!;
}

/**
 * Marker geometry for a selected floating object: the first line of its owner
 * paragraph on the painted occurrence's page. Null when the snapshot has no
 * segment for that paragraph (e.g. a resolved view).
 */
function floatingAnchorMarker(
  snapshot: CanvasLayoutSnapshot,
  surfaceRect: { left: number; top: number },
  entry: SnapshotObjectEntry,
  textBox: boolean,
  locked: boolean,
): FloatingAnchorBox | null {
  const segments = snapshot.paragraphsById.get(entry.paragraphId) ?? [];
  const segment =
    segments.find(
      (candidate): boolean => candidate.pageIndex === entry.pageIndex,
    ) ?? segments[0];
  if (!segment) return null;
  const line = segment.lines[0];
  const cell = segment.tableCell;
  return {
    paragraphId: entry.paragraphId,
    pageIndex: entry.pageIndex,
    zone: entry.zone,
    tableCellKey: cell
      ? `${cell.tableId}:${cell.rowIndex}:${cell.cellIndex}`
      : undefined,
    left: (line?.slots[0]?.left ?? segment.left) - surfaceRect.left,
    top: (line?.top ?? segment.top) - surfaceRect.top,
    height: Math.max(2, line?.height ?? segment.height),
    textBox,
    locked,
  };
}

/**
 * Reads `wp:anchor@locked` for the object run at `startOffset`. The snapshot
 * carries geometry only, so the lock state comes from the model.
 */
function isObjectAnchorLocked(
  state: EditorState,
  kind: "image" | "textBox",
  paragraphId: string,
  startOffset: number,
): boolean {
  const paragraph = getParagraphs(state).find(
    (candidate): boolean => candidate.id === paragraphId,
  );
  if (!paragraph) return false;
  let offset = 0;
  for (const run of paragraph.runs) {
    if (offset === startOffset) {
      const payload = kind === "image" ? getRunImage(run) : getRunTextBox(run);
      return Boolean(payload?.floating?.locked);
    }
    offset += run.text.length;
  }
  return false;
}

/**
 * Chart anchors use the exact selected painted instance. Never substitute a
 * paragraph on another page or column: a stale snapshot must hide the marker
 * rather than point at an unrelated occurrence.
 */
function selectedChartAnchorMarker(
  snapshot: CanvasLayoutSnapshot,
  state: EditorState,
  hint?: CaretVisualHint,
): FloatingAnchorBox | null {
  if (
    (state.activeZone ?? "main") !== "main" ||
    !snapshot.floatingCharts?.length
  )
    return null;
  const selected = getSelectedObjectRun(
    state,
    (run) =>
      (run.kind === "opaque" &&
        run.opaque.objectKind === "chart" &&
        run.opaque.placement === "anchor") ||
      (run.kind === "nativeChart" && Boolean(run.nativeChart.floating)),
  );
  if (!selected) return null;
  let locked = false;
  if (selected.run.kind === "opaque") {
    const placement = readNativeChartAnchor(selected.run.opaque);
    if (!placement) return null;
    locked = placement.locked;
  } else if (selected.run.kind === "nativeChart") {
    locked = Boolean(selected.run.nativeChart.floating?.locked);
  } else {
    return null;
  }
  const entry = resolvePlacedInstance(
    snapshot.floatingCharts.filter(
      (object) =>
        object.kind === "chart" &&
        object.floating &&
        object.zone === "main" &&
        object.paragraphId === selected.paragraph.id &&
        object.startOffset === selected.offset &&
        object.endOffset === selected.offset + 1,
    ),
    hint && hint.paragraphId === selected.paragraph.id
      ? {
          pageIndex: hint.pageIndex,
          columnIndex: hint.columnIndex,
          tableCellKey: hint.tableCellKey,
          top: hint.top,
        }
      : undefined,
  );
  if (!entry) return null;
  const segment = snapshot.paragraphsById
    .get(entry.paragraphId)
    ?.find(
      (candidate) =>
        candidate.zone === "main" &&
        candidate.pageIndex === entry.pageIndex &&
        candidate.columnIndex === entry.columnIndex &&
        !candidate.tableCell &&
        candidate.startOffset <= entry.startOffset &&
        candidate.endOffset >= entry.endOffset,
    );
  if (!segment) return null;
  const line = segment.lines[0];
  return {
    paragraphId: entry.paragraphId,
    pageIndex: entry.pageIndex,
    zone: "main",
    left: (line?.slots[0]?.left ?? segment.left) - snapshot.surfaceRect.left,
    top: (line?.top ?? segment.top) - snapshot.surfaceRect.top,
    height: Math.max(2, line?.height ?? segment.height),
    textBox: false,
    chart: true,
    locked,
  };
}

export function computeCanvasSelectionGeometry(
  snapshot: CanvasLayoutSnapshot,
  state: EditorState,
  caretHint?: CaretVisualHint,
): CanvasSelectionGeometryResult {
  const normalized = normalizeSelection(state);
  const selectionBoxes: SelectionBox[] = [];
  const surfaceRect = snapshot.surfaceRect;
  const paragraphIndexById = new Map(
    getParagraphs(state).map(
      (paragraph, index): readonly [string, number] =>
        [paragraph.id, index] as const,
    ),
  );
  let selectedImageBox: SelectedImageSelectionBox | null = null;
  let selectedTextBoxBox: SelectedTextBoxSelectionBox | null = null;
  let floatingAnchor: FloatingAnchorBox | null = null;

  if (
    !normalized.isCollapsed &&
    normalized.startIndex === normalized.endIndex &&
    normalized.endParagraphOffset - normalized.startParagraphOffset === 1
  ) {
    const matchesImage = (image: {
      paragraphId: string;
      startOffset: number;
      endOffset: number;
    }): boolean =>
      image.paragraphId === normalized.start.paragraphId &&
      image.startOffset === normalized.startParagraphOffset &&
      image.endOffset === normalized.endParagraphOffset;
    const objectHint =
      caretHint && caretHint.paragraphId === normalized.start.paragraphId
        ? caretHint
        : undefined;
    const inlineImage = resolveObjectInstance(
      snapshot,
      snapshot.inlineImages.filter(matchesImage),
      "image",
      false,
      objectHint,
    );
    const floatingImage = inlineImage
      ? null
      : resolveObjectInstance(
          snapshot,
          snapshot.floatingImages.filter(matchesImage),
          "image",
          true,
          objectHint,
        );
    const selectedImage = inlineImage ?? floatingImage;
    if (floatingImage) {
      floatingAnchor = floatingAnchorMarker(
        snapshot,
        surfaceRect,
        floatingImage,
        false,
        isObjectAnchorLocked(
          state,
          "image",
          floatingImage.paragraphId,
          floatingImage.startOffset,
        ),
      );
    }
    if (selectedImage) {
      selectedImageBox = {
        paragraphId: selectedImage.paragraphId,
        startOffset: selectedImage.startOffset,
        endOffset: selectedImage.endOffset,
        left: selectedImage.left - surfaceRect.left,
        top: selectedImage.top - surfaceRect.top,
        width: selectedImage.width,
        height: selectedImage.height,
        rotation: selectedImage.rotation ?? 0,
      };
    }

    if (!selectedImageBox) {
      const matchesSelection = (box: {
        paragraphId: string;
        startOffset: number;
        endOffset: number;
      }): boolean =>
        box.paragraphId === normalized.start.paragraphId &&
        box.startOffset === normalized.startParagraphOffset &&
        box.endOffset === normalized.endParagraphOffset;

      const selectedFloating = resolveObjectInstance(
        snapshot,
        snapshot.floatingTextBoxes.filter(matchesSelection),
        "textBox",
        true,
        objectHint,
      );
      const selectedInline = selectedFloating
        ? undefined
        : resolveObjectInstance(
            snapshot,
            snapshot.inlineTextBoxes.filter(matchesSelection),
            "textBox",
            false,
            objectHint,
          );
      const selectedTextBox = selectedFloating ?? selectedInline;

      if (selectedFloating) {
        floatingAnchor = floatingAnchorMarker(
          snapshot,
          surfaceRect,
          selectedFloating,
          true,
          isObjectAnchorLocked(
            state,
            "textBox",
            selectedFloating.paragraphId,
            selectedFloating.startOffset,
          ),
        );
      }
      if (selectedTextBox) {
        selectedTextBoxBox = {
          paragraphId: selectedTextBox.paragraphId,
          startOffset: selectedTextBox.startOffset,
          endOffset: selectedTextBox.endOffset,
          left: selectedTextBox.left - surfaceRect.left,
          top: selectedTextBox.top - surfaceRect.top,
          width: selectedTextBox.width,
          height: selectedTextBox.height,
          rotation: selectedTextBox.rotation ?? 0,
          floating: Boolean(selectedFloating),
        };
      }
    }
  }

  if (!floatingAnchor && !selectedImageBox && !selectedTextBoxBox) {
    floatingAnchor = selectedChartAnchorMarker(snapshot, state, caretHint);
  }

  // Multi-cell selection is resolved from canvas snapshot metadata so nested
  // tables naturally identify their own table id and geometry.
  const anchorTableCell = (
    snapshot.paragraphsById.get(state.selection.anchor.paragraphId) ?? []
  ).find((paragraph) => paragraph.tableCell)?.tableCell;
  const focusTableCell = (
    snapshot.paragraphsById.get(state.selection.focus.paragraphId) ?? []
  ).find((paragraph) => paragraph.tableCell)?.tableCell;

  let isMultiCellSelection = false;

  if (
    anchorTableCell &&
    focusTableCell &&
    anchorTableCell.tableId === focusTableCell.tableId &&
    (anchorTableCell.rowIndex !== focusTableCell.rowIndex ||
      anchorTableCell.cellIndex !== focusTableCell.cellIndex)
  ) {
    const tableBlock = findTableById(state.document, anchorTableCell.tableId);
    if (tableBlock) {
      const tableLayout = buildTableCellLayout(tableBlock);
      const anchorCell = tableLayout.find(
        (entry): boolean =>
          entry.rowIndex === anchorTableCell.rowIndex &&
          entry.cellIndex === anchorTableCell.cellIndex,
      );
      const focusCell = tableLayout.find(
        (entry): boolean =>
          entry.rowIndex === focusTableCell.rowIndex &&
          entry.cellIndex === focusTableCell.cellIndex,
      );

      if (anchorCell && focusCell) {
        isMultiCellSelection = true;
        const startRow = Math.min(
          anchorCell.visualRowIndex,
          focusCell.visualRowIndex,
        );
        const endRow = Math.max(
          anchorCell.visualRowIndex + anchorCell.rowSpan - 1,
          focusCell.visualRowIndex + focusCell.rowSpan - 1,
        );
        const startCol = Math.min(
          anchorCell.visualColumnIndex,
          focusCell.visualColumnIndex,
        );
        const endCol = Math.max(
          anchorCell.visualColumnIndex + anchorCell.colSpan - 1,
          focusCell.visualColumnIndex + focusCell.colSpan - 1,
        );

        const uniqueCells = new Set<string>();

        for (const paragraph of snapshot.paragraphs) {
          if (
            paragraph.tableCell &&
            paragraph.tableCell.tableId === tableBlock.id
          ) {
            const cell = tableLayout.find(
              (candidate): boolean =>
                candidate.rowIndex === paragraph.tableCell!.rowIndex &&
                candidate.cellIndex === paragraph.tableCell!.cellIndex,
            );
            if (cell) {
              const inRow =
                cell.visualRowIndex <= endRow &&
                cell.visualRowIndex + cell.rowSpan - 1 >= startRow;
              const inCol =
                cell.visualColumnIndex <= endCol &&
                cell.visualColumnIndex + cell.colSpan - 1 >= startCol;
              if (inRow && inCol) {
                const cellKey = `${cell.rowIndex}:${cell.cellIndex}`;
                if (!uniqueCells.has(cellKey)) {
                  uniqueCells.add(cellKey);
                  selectionBoxes.push({
                    left: paragraph.tableCell.left - surfaceRect.left,
                    top: paragraph.tableCell.top - surfaceRect.top,
                    width: paragraph.tableCell.width,
                    height: paragraph.tableCell.height,
                  });
                }
              }
            }
          }
        }
      }
    }
  }

  if (
    !isMultiCellSelection &&
    !normalized.isCollapsed &&
    !selectedImageBox &&
    !selectedTextBoxBox
  ) {
    for (const paragraph of snapshot.paragraphs) {
      const selectedRange = getParagraphSelectionRange(
        paragraph.paragraphId,
        paragraphIndexById,
        normalized,
      );
      if (!selectedRange) continue;
      const paragraphSelectionStart = Math.max(
        selectedRange.start,
        paragraph.startOffset,
      );
      const paragraphSelectionEnd = Math.min(
        selectedRange.end,
        paragraph.endOffset,
      );
      if (paragraphSelectionStart >= paragraphSelectionEnd) continue;

      for (const line of paragraph.lines) {
        let lineStart = Math.max(paragraphSelectionStart, line.startOffset);
        let lineEnd = Math.min(paragraphSelectionEnd, line.endOffset);
        while (
          lineStart < lineEnd &&
          isSelectionEdgeWhitespace(
            getParagraphTextAtOffset(paragraph, lineStart),
          )
        ) {
          lineStart += 1;
        }
        while (
          lineEnd > lineStart &&
          isSelectionEdgeWhitespace(
            getParagraphTextAtOffset(paragraph, lineEnd - 1),
          )
        ) {
          lineEnd -= 1;
        }
        if (lineStart >= lineEnd) continue;

        const startSlot = line.slots.find(
          (slot): boolean => slot.offset === lineStart,
        );
        const endSlot =
          line.slots.find((slot): boolean => slot.offset === lineEnd) ??
          line.slots[line.slots.length - 1];
        if (!startSlot || !endSlot) continue;
        if (startSlot.caretWidth) {
          selectionBoxes.push({
            left: startSlot.left - surfaceRect.left,
            top: Math.min(startSlot.top, endSlot.top) - surfaceRect.top,
            width: startSlot.caretWidth,
            height: Math.max(1, Math.abs(endSlot.top - startSlot.top)),
          });
          continue;
        }
        const shouldIncludeSpacingBefore =
          paragraph.startOffset === 0 &&
          line.startOffset === paragraph.startOffset &&
          line.top > paragraph.top;
        const boxTop = shouldIncludeSpacingBefore ? paragraph.top : line.top;
        const boxHeight = shouldIncludeSpacingBefore
          ? line.top + line.height - paragraph.top
          : line.height;

        selectionBoxes.push({
          left:
            startSlot.left -
            surfaceRect.left +
            TEXT_SELECTION_LEADING_BEARING_INSET_PX,
          top: boxTop - surfaceRect.top,
          width: Math.max(
            1,
            endSlot.left -
              startSlot.left +
              TEXT_SELECTION_ANTIALIAS_OVERSCAN_PX -
              TEXT_SELECTION_LEADING_BEARING_INSET_PX,
          ),
          height: boxHeight,
        });
      }
    }
  }

  const focusParagraphId = state.selection.focus.paragraphId;
  const focusParagraphSegments =
    snapshot.paragraphsById.get(focusParagraphId) ?? [];
  const focusParagraphNode = focusParagraphSegments[0]?.paragraph;
  const focusOffset = focusParagraphNode
    ? positionToParagraphOffset(focusParagraphNode, state.selection.focus)
    : state.selection.focus.offset;
  const caret = resolveCaretSlot(
    focusParagraphSegments,
    focusOffset,
    caretHint,
  );
  // CARET-02: derive the bar from the slot's typographic metrics instead of
  // the old arbitrary 18 px floor / 28 px fallback. The bar is anchored at the
  // real ascent above the shared painter baseline, so its top can differ from
  // the line box; `inputBox` follows the same bar for IME placement.
  const caretMetrics =
    caret && !caret.caretWidth
      ? resolveCaretMetrics({
          left: caret.left,
          top: caret.top,
          height: caret.height,
          baseline: caret.baseline,
          ascent: caret.ascent,
          descent: caret.descent,
        })
      : null;
  const caretLeft =
    (caretMetrics?.bar.start.x ?? caret?.left ?? surfaceRect.left) -
    surfaceRect.left;
  const caretTop =
    (caretMetrics?.bar.start.y ?? caret?.top ?? surfaceRect.top) -
    surfaceRect.top;
  const caretHeight = caretMetrics ? Math.max(1, caretMetrics.height) : 16;

  const caretBox: CaretBox = {
    left: caretLeft,
    top: caretTop,
    height: caret?.caretWidth ? 2 : caretHeight,
    ...(caret?.caretWidth ? { width: caret.caretWidth } : {}),
    visible:
      focusParagraphSegments.length > 0 &&
      !isMultiCellSelection &&
      !selectedImageBox &&
      !selectedTextBoxBox,
  };

  // The table containing the caret gets a bounding box so the move/resize
  // handles can be positioned. Use the focus paragraph's snapshot cell to pick
  // the innermost table id, then union that table's cell rects (same
  // surface-relative convention as the image/text-box boxes above).
  let selectedTableBox: SelectedTableBox | null = null;
  const focusTableId =
    (snapshot.paragraphsById.get(focusParagraphId) ?? [])[0]?.tableCell
      ?.tableId ?? null;
  if (focusTableId) {
    let left = Number.POSITIVE_INFINITY;
    let top = Number.POSITIVE_INFINITY;
    let right = Number.NEGATIVE_INFINITY;
    let bottom = Number.NEGATIVE_INFINITY;
    for (const paragraph of snapshot.paragraphs) {
      const cell = paragraph.tableCell;
      if (!cell || cell.tableId !== focusTableId) continue;
      left = Math.min(left, cell.left);
      top = Math.min(top, cell.top);
      right = Math.max(right, cell.left + cell.width);
      bottom = Math.max(bottom, cell.top + cell.height);
    }
    if (Number.isFinite(left) && right > left && bottom > top) {
      selectedTableBox = {
        tableId: focusTableId,
        left: left - surfaceRect.left,
        top: top - surfaceRect.top,
        width: right - left,
        height: bottom - top,
      };
    }
  }

  return {
    selectionBoxes,
    inputBox: { left: caretLeft, top: caretTop, height: caretHeight },
    caretBox,
    selectedImageBox,
    selectedTextBoxBox,
    selectedTableBox,
    floatingAnchor,
  };
}
