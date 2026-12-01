/**
 * Revision-scoped visual caret index (CARET-03/04).
 *
 * Built from the authoritative canvas snapshot, never from the DOM overlay.
 * Coincident offsets at wrap boundaries are kept as distinct slots with
 * upstream/downstream affinity instead of being deduplicated by offset.
 */
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotLine,
  CanvasSnapshotParagraph,
} from "@/ui/canvas/canvasSnapshotTypes.js";

export type CaretAffinity = "upstream" | "downstream";

/** Runtime handoff from navigation/hit-testing to caret geometry. */
export interface CaretVisualHint {
  paragraphId: string;
  offset: number;
  /** Snapshot-space line top disambiguates coincident wrap offsets. */
  top: number;
}

export interface VisualCaretSlot {
  /** Document paragraph offset (source space). */
  offset: number;
  x: number;
  top: number;
  height: number;
  lineKey: string;
  paragraphId: string;
  pageIndex: number;
  zone: string;
  affinity?: CaretAffinity;
  /** bidi edge when two slots share an x (leading/trailing glyph boundary). */
  visualEdge?: "leading" | "trailing";
}

export interface VisualCaretLine {
  key: string;
  paragraphId: string;
  paragraphIndex: number;
  pageIndex: number;
  zone: string;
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
  /** Visual order, grouped by page then vertical position. */
  orderedLineKeys: string[];
  lineByKey: Map<string, VisualCaretLine>;
  slotsByOffset: Map<number, VisualCaretSlot[]>;
}

function lineKey(
  paragraph: CanvasSnapshotParagraph,
  lineIndex: number,
): string {
  return `${paragraph.paragraphId}:p${paragraph.pageIndex}:${paragraph.zone}:${paragraph.tableCell?.cellIndex ?? "-"}:${lineIndex}`;
}

/** Build an index from a snapshot. Pure; no mutation of snapshot data. */
export function buildVisualCaretIndex(
  snapshot: CanvasLayoutSnapshot,
  revision: string | number,
): VisualCaretIndex {
  const lines: VisualCaretLine[] = [];
  for (const paragraph of snapshot.paragraphs) {
    paragraph.lines.forEach((line: CanvasSnapshotLine, lineIndex): void => {
      const key = lineKey(paragraph, lineIndex);
      const slots = line.slots.map((slot): VisualCaretSlot => ({
        offset: slot.offset,
        x: slot.left,
        top: slot.top,
        height: slot.height,
        lineKey: key,
        paragraphId: paragraph.paragraphId,
        pageIndex: paragraph.pageIndex,
        zone: paragraph.zone,
      }));
      lines.push({
        key,
        instanceKey: key,
        paragraphId: paragraph.paragraphId,
        paragraphIndex: paragraph.paragraphIndex,
        pageIndex: paragraph.pageIndex,
        zone: paragraph.zone,
        startOffset: line.startOffset,
        endOffset: line.endOffset,
        top: line.top,
        bottom: line.top + line.height,
        left: slots[0]?.x ?? paragraph.left,
        right: slots[slots.length - 1]?.x ?? paragraph.left + paragraph.width,
        slots,
      });
    });
  }
  const ordered = [...lines].sort(
    (a, b): number =>
      a.pageIndex - b.pageIndex ||
      a.top - b.top ||
      a.left - b.left ||
      a.key.localeCompare(b.key),
  );
  const lineByKey = new Map(lines.map((line) => [line.key, line]));
  const visualOrder = new Map(
    ordered.map((line, index): [string, number] => [line.key, index]),
  );
  const slotsByOffset = new Map<number, VisualCaretSlot[]>();
  for (const line of lines) {
    for (const slot of line.slots) {
      const existing = slotsByOffset.get(slot.offset);
      if (existing) existing.push(slot);
      else slotsByOffset.set(slot.offset, [slot]);
    }
  }
  // Coincident offsets at wraps/pages are kept as distinct slots. The earliest
  // in visual order is the upstream boundary, the latest downstream.
  for (const slots of slotsByOffset.values()) {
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
    slotsByOffset,
  };
}

/**
 * Resolve a target slot for a logical offset, preferring the valid hint and
 * falling back deterministically to the first slot in visual order.
 */
export function resolveVisualSlot(
  index: VisualCaretIndex,
  offset: number,
  hint?: {
    lineKey?: string;
    affinity?: CaretAffinity;
    pageIndex?: number;
    paragraphId?: string;
  },
): VisualCaretSlot | undefined {
  const candidates = index.slotsByOffset.get(offset) ?? [];
  if (candidates.length === 0) return undefined;
  const ordered = (slot: VisualCaretSlot): number =>
    index.orderedLineKeys.indexOf(slot.lineKey);
  const byParagraph = hint?.paragraphId
    ? candidates.filter((slot) => slot.paragraphId === hint.paragraphId)
    : candidates;
  const filtered = hint?.lineKey
    ? byParagraph.filter((slot) => slot.lineKey === hint.lineKey)
    : byParagraph;
  const byAffinity =
    hint?.affinity && filtered.length > 1
      ? filtered.filter((slot) => slot.affinity === hint.affinity)
      : filtered;
  const byPage =
    hint?.pageIndex !== undefined && byAffinity.length > 1
      ? byAffinity.filter((slot) => slot.pageIndex === hint.pageIndex)
      : byAffinity;
  const pool =
    byPage.length > 0
      ? byPage
      : byAffinity.length > 0
        ? byAffinity
        : filtered.length > 0
          ? filtered
          : candidates;
  return [...pool].sort((a, b): number => ordered(a) - ordered(b))[0];
}

/** Infer affinity from which side of a shared slot was clicked. */
export function affinityFromPointer(
  slot: VisualCaretSlot,
  clientX: number,
): CaretAffinity {
  return clientX < slot.x ? "upstream" : "downstream";
}
