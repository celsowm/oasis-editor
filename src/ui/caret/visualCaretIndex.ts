/**
 * Revision-scoped visual caret index (CARET-03/04 + CARET-2.1).
 *
 * Built from the authoritative canvas snapshot, never from the DOM overlay.
 * Every slot is keyed by its paragraph identity *and* offset so numeric offsets
 * from unrelated paragraphs can never share affinity. Snapshot fragment
 * ordinals keep repeated paragraphs/page fragments distinct inside one revision.
 */
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotLine,
  CanvasSnapshotParagraph,
} from "@/ui/canvas/canvasSnapshotTypes.js";
import { getParagraphText } from "@/core/model.js";
import { isRtlParagraph } from "./bidiCaret.js";

export type CaretAffinity = "upstream" | "downstream";
export type CaretPositionKey = `${string}:${number}`;

/** Runtime handoff from navigation/hit-testing to caret geometry. */
export interface CaretVisualHint {
  paragraphId: string;
  offset: number;
  /** Snapshot-space line top disambiguates coincident wrap offsets. */
  top: number;
  lineKey?: string;
  affinity?: CaretAffinity;
  pageIndex?: number;
  /** Newspaper column occurrence, when the paragraph flows across columns. */
  columnIndex?: number;
  /** Table-cell occurrence (`tableId:row:cell`) for repeated cell content. */
  tableCellKey?: string;
  visualEdge?: "leading" | "trailing";
}

export interface VisualCaretSlot {
  /** Document paragraph offset (source space). */
  offset: number;
  x: number;
  top: number;
  height: number;
  lineKey: string;
  /** Snapshot fragment instance; repeated headers never share affinity. */
  fragmentKey: string;
  paragraphId: string;
  pageIndex: number;
  zone: string;
  columnIndex?: number;
  /** Table cell occurrence; different cells never share vertical navigation. */
  tableCellKey?: string;
  affinity?: CaretAffinity;
  /** bidi edge when two slots share an x (leading/trailing glyph boundary). */
  visualEdge?: "leading" | "trailing";
}

export interface VisualCaretLine {
  key: string;
  /** Snapshot fragment instance (paragraph + page/zone/column/cell/ordinal). */
  fragmentKey: string;
  paragraphId: string;
  paragraphIndex: number;
  pageIndex: number;
  zone: string;
  columnIndex?: number;
  tableCellKey?: string;
  direction: "ltr" | "rtl";
  startOffset: number;
  endOffset: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
  slots: VisualCaretSlot[];
  /** Stable within one layout revision; distinguishes repeated headers. */
  instanceKey: string;
}

export interface VisualCaretIndex {
  revision: string | number;
  lines: VisualCaretLine[];
  /** Visual order, grouped by page, story and column. */
  orderedLineKeys: string[];
  lineByKey: Map<string, VisualCaretLine>;
  /** Composite paragraph+offset lookup; the affinity-safe source of truth. */
  slotsByPosition: Map<CaretPositionKey, VisualCaretSlot[]>;
  /** Unscoped numeric lookup for callers without a paragraph hint. */
  slotsByOffset: Map<number, VisualCaretSlot[]>;
}

const ZONE_ORDER = ["header", "main", "footnote", "footer"] as const;

function zoneRank(zone: string): number {
  const index = ZONE_ORDER.indexOf(zone as (typeof ZONE_ORDER)[number]);
  return index < 0 ? ZONE_ORDER.length : index;
}

export function caretPositionKey(
  paragraphId: string,
  offset: number,
): CaretPositionKey {
  return `${paragraphId}:${offset}`;
}

function tableCellKey(paragraph: CanvasSnapshotParagraph): string | undefined {
  const cell = paragraph.tableCell;
  return cell
    ? `${cell.tableId}:${cell.rowIndex}:${cell.cellIndex}`
    : undefined;
}

function fragmentKey(
  paragraph: CanvasSnapshotParagraph,
  fragmentIndex: number,
): string {
  const cell = paragraph.tableCell;
  const cellKey = cell
    ? `t${cell.tableId}:r${cell.rowIndex}:c${cell.cellIndex}`
    : "-";
  return `${paragraph.paragraphId}:f${fragmentIndex}:p${paragraph.pageIndex}:${paragraph.zone}:col${paragraph.columnIndex ?? "-"}:${cellKey}`;
}

function lineKey(fragment: string, lineIndex: number): string {
  return `${fragment}:l${lineIndex}`;
}

/** Build an index from a snapshot. Pure; no mutation of snapshot data. */
export function buildVisualCaretIndex(
  snapshot: CanvasLayoutSnapshot,
  revision: string | number,
): VisualCaretIndex {
  const lines: VisualCaretLine[] = [];
  snapshot.paragraphs.forEach((paragraph, fragmentIndex): void => {
    const direction = isRtlParagraph(paragraphText(paragraph)) ? "rtl" : "ltr";
    const cellKey = tableCellKey(paragraph);
    const fragment = fragmentKey(paragraph, fragmentIndex);
    paragraph.lines.forEach((line: CanvasSnapshotLine, lineIndex): void => {
      const key = lineKey(fragment, lineIndex);
      const slots = line.slots.map((slot): VisualCaretSlot => ({
        offset: slot.offset,
        x: slot.left,
        top: slot.top,
        height: slot.height,
        lineKey: key,
        fragmentKey: fragment,
        paragraphId: paragraph.paragraphId,
        pageIndex: paragraph.pageIndex,
        zone: paragraph.zone,
        columnIndex: paragraph.columnIndex,
        tableCellKey: cellKey,
        visualEdge: direction === "rtl" ? "trailing" : "leading",
      }));
      lines.push({
        key,
        fragmentKey: fragment,
        instanceKey: fragment,
        paragraphId: paragraph.paragraphId,
        paragraphIndex: paragraph.paragraphIndex,
        pageIndex: paragraph.pageIndex,
        zone: paragraph.zone,
        columnIndex: paragraph.columnIndex,
        tableCellKey: cellKey,
        direction,
        startOffset: line.startOffset,
        endOffset: line.endOffset,
        top: line.top,
        bottom: line.top + line.height,
        left: slots[0]?.x ?? paragraph.left,
        right: slots[slots.length - 1]?.x ?? paragraph.left + paragraph.width,
        slots,
      });
    });
  });
  // Column-major within a story: a vertical move crosses the column only after
  // reaching its last line. Tables remain grouped by their container.
  const ordered = [...lines].sort(
    (a, b): number =>
      a.pageIndex - b.pageIndex ||
      zoneRank(a.zone) - zoneRank(b.zone) ||
      (a.columnIndex ?? 0) - (b.columnIndex ?? 0) ||
      a.top - b.top ||
      a.left - b.left ||
      a.key.localeCompare(b.key),
  );
  const lineByKey = new Map(lines.map((line) => [line.key, line]));
  const visualOrder = new Map(
    ordered.map((line, index): [string, number] => [line.key, index]),
  );
  const slotsByPosition = new Map<CaretPositionKey, VisualCaretSlot[]>();
  const slotsByFragmentPosition = new Map<string, VisualCaretSlot[]>();
  const slotsByOffset = new Map<number, VisualCaretSlot[]>();
  for (const line of lines) {
    for (const slot of line.slots) {
      const positionKey = caretPositionKey(slot.paragraphId, slot.offset);
      const positionSlots = slotsByPosition.get(positionKey);
      if (positionSlots) positionSlots.push(slot);
      else slotsByPosition.set(positionKey, [slot]);

      const fragmentPositionKey = `${slot.fragmentKey}:${slot.offset}`;
      const fragmentSlots = slotsByFragmentPosition.get(fragmentPositionKey);
      if (fragmentSlots) fragmentSlots.push(slot);
      else slotsByFragmentPosition.set(fragmentPositionKey, [slot]);

      const offsetSlots = slotsByOffset.get(slot.offset);
      if (offsetSlots) offsetSlots.push(slot);
      else slotsByOffset.set(slot.offset, [slot]);
    }
  }
  // Affinity is local to one snapshot fragment's coincident representations.
  // Unrelated paragraphs, and repeated header instances that reuse a paragraph
  // id, must never consume an upstream/downstream label from each other.
  for (const slots of slotsByFragmentPosition.values()) {
    if (slots.length < 2) continue;
    const sorted = [...slots].sort(
      (a, b): number =>
        (visualOrder.get(a.lineKey) ?? 0) - (visualOrder.get(b.lineKey) ?? 0) ||
        a.x - b.x,
    );
    sorted[0]!.affinity = "upstream";
    sorted[sorted.length - 1]!.affinity = "downstream";
  }
  return {
    revision,
    lines,
    orderedLineKeys: ordered.map((line) => line.key),
    lineByKey,
    slotsByPosition,
    slotsByOffset,
  };
}

function paragraphText(paragraph: CanvasSnapshotParagraph): string {
  // Minimal fixtures and partially hydrated snapshots may omit the model node.
  if (!paragraph.paragraph) return "";
  return getParagraphText(paragraph.paragraph);
}

/**
 * Resolve a target slot for a logical offset, preferring the valid hint and
 * falling back deterministically inside the same paragraph. A paragraph hint
 * never escapes to another paragraph.
 */
export function resolveVisualSlot(
  index: VisualCaretIndex,
  offset: number,
  hint?: {
    lineKey?: string;
    affinity?: CaretAffinity;
    pageIndex?: number;
    paragraphId?: string;
    columnIndex?: number;
    tableCellKey?: string;
    top?: number;
    visualEdge?: "leading" | "trailing";
  },
): VisualCaretSlot | undefined {
  const candidates = hint?.paragraphId
    ? (index.slotsByPosition.get(caretPositionKey(hint.paragraphId, offset)) ??
      [])
    : (index.slotsByOffset.get(offset) ?? []);
  if (candidates.length === 0) return undefined;
  const ordered = (slot: VisualCaretSlot): number =>
    index.orderedLineKeys.indexOf(slot.lineKey);
  const filtered = hint?.lineKey
    ? candidates.filter((slot) => slot.lineKey === hint.lineKey)
    : candidates;
  const byAffinity =
    hint?.affinity && filtered.length > 1
      ? filtered.filter((slot) => slot.affinity === hint.affinity)
      : filtered;
  const byEdge =
    hint?.visualEdge && byAffinity.length > 1
      ? byAffinity.filter((slot) => slot.visualEdge === hint.visualEdge)
      : byAffinity;
  const byPage =
    hint?.pageIndex !== undefined && byEdge.length > 1
      ? byEdge.filter((slot) => slot.pageIndex === hint.pageIndex)
      : byEdge;
  const byColumn =
    hint?.columnIndex !== undefined && byPage.length > 1
      ? byPage.filter((slot) => slot.columnIndex === hint.columnIndex)
      : byPage;
  const byTop =
    hint?.top !== undefined ? nearestByTop(byColumn, hint.top) : byColumn;
  const pool =
    byTop.length > 0
      ? byTop
      : byColumn.length > 0
        ? byColumn
        : byPage.length > 0
          ? byPage
          : byAffinity.length > 0
            ? byAffinity
            : filtered.length > 0
              ? filtered
              : candidates;
  return [...pool].sort((a, b): number => ordered(a) - ordered(b))[0];
}

function nearestByTop(
  slots: VisualCaretSlot[],
  top: number,
): VisualCaretSlot[] {
  if (slots.length < 2 || !Number.isFinite(top)) return slots;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const slot of slots) {
    bestDistance = Math.min(bestDistance, Math.abs(slot.top - top));
  }
  // Sub-pixel layout noise must not defeat an exact line hint.
  const tolerance = 0.5;
  return slots.filter(
    (slot): boolean => Math.abs(slot.top - top) <= bestDistance + tolerance,
  );
}

/** Infer affinity from which side of a shared slot was clicked. */
export function affinityFromPointer(
  slot: VisualCaretSlot,
  clientX: number,
): CaretAffinity {
  return clientX < slot.x ? "upstream" : "downstream";
}
