import { createSignal } from "solid-js";

/**
 * Transient drag preview (OT-03). While a floating object is being dragged,
 * the gesture records only its total page-space delta here; canonical state
 * (and therefore history/layout) is untouched until pointerup commits once.
 * Painters offset the previewed fragment by (dx, dy), the layout sync patches
 * the cached snapshot entry so the selection overlay and snap calculations
 * follow, and `dragPreviewEpoch` repaints the canvas without a relayout.
 *
 * A module-level store is sufficient because exactly one pointer drag can be
 * active at a time; object identity is (paragraphId, startOffset), which is
 * unique to the dragged run (repeated instances share it and preview together,
 * matching commit semantics).
 */
export interface FloatingDragPreview {
  paragraphId: string;
  startOffset: number;
  /** Total page-space translation from drag start, logical px. */
  dx: number;
  dy: number;
  /**
   * Absolute unrotated frame (snapshot space) for resize previews; when set,
   * painters and the snapshot patch use it instead of the stored geometry.
   */
  frame?: { left: number; top: number; width: number; height: number };
  /** Absolute rotation (degrees) for rotate previews. */
  rotation?: number;
}

const [previewValue, setPreviewValue] =
  createSignal<FloatingDragPreview | null>(null);
const [epochValue, setEpochValue] = createSignal(0);

type DragPreviewListener = (preview: FloatingDragPreview | null) => void;
const listeners = new Set<DragPreviewListener>();

export function floatingDragPreview(): FloatingDragPreview | null {
  return previewValue();
}

/** Repaint epoch: bumped on every preview change, read by canvas pages. */
export function dragPreviewEpoch(): number {
  return epochValue();
}

export function setFloatingDragPreview(
  preview: FloatingDragPreview | null,
): void {
  setPreviewValue(preview);
  setEpochValue((current): number => current + 1);
  for (const listener of listeners) {
    listener(preview);
  }
}

export function subscribeFloatingDragPreview(
  listener: DragPreviewListener,
): () => void {
  listeners.add(listener);
  return (): void => {
    listeners.delete(listener);
  };
}

/** The preview for one fragment/run, or null when it is not previewed. */
export function dragPreviewFor(
  paragraphId: string,
  startOffset: number,
): FloatingDragPreview | null {
  const preview = previewValue();
  if (
    !preview ||
    preview.paragraphId !== paragraphId ||
    preview.startOffset !== startOffset
  ) {
    return null;
  }
  return preview;
}
