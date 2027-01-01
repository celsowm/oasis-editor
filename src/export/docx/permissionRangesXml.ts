/**
 * Permission-range export: assigns deterministic DOCX `w:id` values to the
 * document's editable ranges and projects each range's anchors into
 * per-paragraph boundary events emitted as `w:permStart` / `w:permEnd`.
 */
import type { EditorDocument } from "@/core/model.js";
import { escapeXml } from "./xmlUtils.js";

export interface PermissionRangeBoundaryEvent {
  kind: "start" | "end";
  /** Character offset into the paragraph's flattened text. */
  offset: number;
  /** Stable emit order for boundaries that share an offset. */
  seq: number;
  /** Allocated DOCX `w:id`. */
  wId: number;
  editorGroup?: string;
  editor?: string;
  colFirst?: number;
  colLast?: number;
}

export type PermissionRangeEventsByParagraph = Map<
  string,
  PermissionRangeBoundaryEvent[]
>;

/**
 * Allocate unique numeric `w:id`s (preferring imported hints and avoiding
 * reserved annotation ids such as comments), and group boundary events by
 * paragraph id.
 */
export function buildPermissionRangeExportPlan(
  document: EditorDocument,
  options: { reservedIds?: ReadonlySet<number> } = {},
): PermissionRangeEventsByParagraph | undefined {
  const registry = document.permissionRanges;
  if (!registry || registry.order.length === 0) {
    return undefined;
  }

  const assigned = new Map<string, number>();
  const used = new Set<number>(options.reservedIds ?? []);
  // First pass: honor a non-colliding imported id hint for stability.
  for (const id of registry.order) {
    const range = registry.items[id];
    if (!range) continue;
    const hint = range.docxIdHint;
    if (hint !== undefined && hint >= 0 && !used.has(hint)) {
      assigned.set(id, hint);
      used.add(hint);
    }
  }
  // Second pass: allocate the next free id to the rest.
  let next = 0;
  for (const id of registry.order) {
    if (assigned.has(id)) continue;
    while (used.has(next)) next += 1;
    assigned.set(id, next);
    used.add(next);
    next += 1;
  }

  const byParagraph: PermissionRangeEventsByParagraph = new Map();
  const push = (
    paragraphId: string,
    event: PermissionRangeBoundaryEvent,
  ): void => {
    const list = byParagraph.get(paragraphId);
    if (list) {
      list.push(event);
    } else {
      byParagraph.set(paragraphId, [event]);
    }
  };

  for (const id of registry.order) {
    const range = registry.items[id];
    if (!range) continue;
    const wId = assigned.get(id)!;
    if (range.start) {
      push(range.start.paragraphId, {
        kind: "start",
        offset: range.start.offset,
        seq: range.start.seq ?? 0,
        wId,
        ...(range.editorGroup !== undefined
          ? { editorGroup: range.editorGroup }
          : {}),
        ...(range.editor !== undefined ? { editor: range.editor } : {}),
        ...(range.colFirst !== undefined ? { colFirst: range.colFirst } : {}),
        ...(range.colLast !== undefined ? { colLast: range.colLast } : {}),
      });
    }
    if (range.end) {
      push(range.end.paragraphId, {
        kind: "end",
        offset: range.end.offset,
        seq: range.end.seq ?? 0,
        wId,
      });
    }
  }

  return byParagraph;
}

export function serializePermissionRangeEvent(
  event: PermissionRangeBoundaryEvent,
): string {
  if (event.kind === "end") {
    return `<w:permEnd w:id="${event.wId}"/>`;
  }
  return (
    `<w:permStart w:id="${event.wId}"` +
    (event.editorGroup !== undefined
      ? ` w:edGrp="${escapeXml(event.editorGroup)}"`
      : "") +
    (event.editor !== undefined ? ` w:ed="${escapeXml(event.editor)}"` : "") +
    (event.colFirst !== undefined ? ` w:colFirst="${event.colFirst}"` : "") +
    (event.colLast !== undefined ? ` w:colLast="${event.colLast}"` : "") +
    "/>"
  );
}
