import type { EditorLayoutLine } from "@/core/model.js";

export interface FloatingStackOrder {
  relativeHeight?: number;
  /** Stable source/story order used when stacking keys tie or are absent. */
  order: number;
}

/**
 * Compare floating objects in paint order (lowest first).
 *
 * DrawingML `relativeHeight` is the stacking order Word uses: higher values
 * paint on top. A missing value is not the same as an explicit zero — objects
 * without an order stack above ordered objects, preserving source order.
 */
export function compareFloatingStackOrder(
  a: FloatingStackOrder,
  b: FloatingStackOrder,
): number {
  const aOrdered =
    a.relativeHeight !== undefined && Number.isFinite(a.relativeHeight);
  const bOrdered =
    b.relativeHeight !== undefined && Number.isFinite(b.relativeHeight);
  if (aOrdered && bOrdered) {
    if (a.relativeHeight !== b.relativeHeight) {
      return a.relativeHeight! - b.relativeHeight!;
    }
  } else if (aOrdered !== bOrdered) {
    return aOrdered ? -1 : 1;
  }
  return a.order - b.order;
}

/** Stable stacking sort; input order supplies the tie-breaker. */
export function orderByFloatingStack<T extends { relativeHeight?: number }>(
  items: readonly T[],
): T[] {
  return items
    .map((item, order) => ({ item, order }))
    .sort((a, b) =>
      compareFloatingStackOrder(
        { relativeHeight: a.item.relativeHeight, order: a.order },
        { relativeHeight: b.item.relativeHeight, order: b.order },
      ),
    )
    .map(({ item }) => item);
}

export type FloatingParagraphFragmentKind =
  "image" | "textBox" | "signatureLine";

export interface OrderedFloatingParagraphFragment {
  kind: FloatingParagraphFragmentKind;
  line: EditorLayoutLine;
  fragment: EditorLayoutLine["fragments"][number];
  relativeHeight?: number;
  order: number;
}

/**
 * Collect visible floating image/text-box fragments of one paragraph in
 * stacking order for a behind or front paint pass. Inline objects are ignored.
 */
export function orderFloatingParagraphFragments(
  lines: readonly EditorLayoutLine[],
  layer: "behind" | "front",
): OrderedFloatingParagraphFragment[] {
  const entries: OrderedFloatingParagraphFragment[] = [];
  let order = 0;
  for (const line of lines) {
    for (const fragment of line.fragments) {
      const textBox = fragment.textBox;
      const image = fragment.image;
      const signatureLine = fragment.signatureLine;
      if (textBox?.floating && !textBox.hidden) {
        if (Boolean(textBox.floating.behindDoc) === (layer === "behind")) {
          entries.push({
            kind: "textBox",
            line,
            fragment,
            relativeHeight: textBox.floating.relativeHeight,
            order: order++,
          });
        } else {
          order++;
        }
      } else if (image?.floating && !image.hidden) {
        if (Boolean(image.floating.behindDoc) === (layer === "behind")) {
          entries.push({
            kind: "image",
            line,
            fragment,
            relativeHeight: image.floating.relativeHeight,
            order: order++,
          });
        } else {
          order++;
        }
      } else if (signatureLine?.floating) {
        if (
          Boolean(signatureLine.floating.behindDoc) ===
          (layer === "behind")
        ) {
          entries.push({
            kind: "signatureLine",
            line,
            fragment,
            relativeHeight: signatureLine.floating.relativeHeight,
            order: order++,
          });
        } else {
          order++;
        }
      }
    }
  }
  return entries.sort((a, b) =>
    compareFloatingStackOrder(
      { relativeHeight: a.relativeHeight, order: a.order },
      { relativeHeight: b.relativeHeight, order: b.order },
    ),
  );
}
