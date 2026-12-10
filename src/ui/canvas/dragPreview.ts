import { createSignal } from "solid-js";

/**
 * Transient drag preview (OT-03, scoped in Engine 3.0). While a floating
 * object is being dragged, the gesture records only its total page-space
 * delta here; canonical state (and therefore history/layout) is untouched
 * until pointerup commits once. Painters offset the previewed fragment by
 * (dx, dy), the layout sync patches the cached snapshot entry so the
 * selection overlay and snap calculations follow, and `epoch` repaints the
 * canvas without a relayout.
 *
 * Ownership: a store is created per editor instance
 * ({@link createDragPreviewStore}) and threaded through that editor's
 * sessions, layout sync and canvas painters, so two editors on one page can
 * never preview into each other's surfaces. The module-level accessors keep
 * delegating to one shared default store for callers that run outside an
 * editor instance (unit tests, PDF export painters) — an editor-scoped store
 * is substituted everywhere by the editor wiring, never both.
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

export type DragPreviewListener = (preview: FloatingDragPreview | null) => void;

/** One editor instance's transient preview state. */
export interface DragPreviewStore {
  /** Current preview, or null while no gesture is previewing. */
  get: () => FloatingDragPreview | null;
  /** Repaint epoch: bumped on every preview change, read by canvas pages. */
  epoch: () => number;
  /** Replaces the preview and notifies subscribers synchronously. */
  set: (preview: FloatingDragPreview | null) => void;
  /** Subscribes to preview changes; returns the unsubscribe. */
  subscribe: (listener: DragPreviewListener) => () => void;
  /** The preview for one fragment/run, or null when it is not previewed. */
  for: (paragraphId: string, startOffset: number) => FloatingDragPreview | null;
}

export function createDragPreviewStore(): DragPreviewStore {
  const [previewValue, setPreviewValue] =
    createSignal<FloatingDragPreview | null>(null);
  const [epochValue, setEpochValue] = createSignal(0);
  const listeners = new Set<DragPreviewListener>();

  const store: DragPreviewStore = {
    get: (): FloatingDragPreview | null => previewValue(),
    epoch: (): number => epochValue(),
    set: (preview): void => {
      setPreviewValue(preview);
      setEpochValue((current): number => current + 1);
      for (const listener of listeners) {
        listener(preview);
      }
    },
    subscribe: (listener): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    for: (paragraphId, startOffset): FloatingDragPreview | null => {
      const preview = previewValue();
      if (
        !preview ||
        preview.paragraphId !== paragraphId ||
        preview.startOffset !== startOffset
      ) {
        return null;
      }
      return preview;
    },
  };
  return store;
}

/** Shared fallback store for non-editor callers (tests, PDF painters). */
const defaultStore: DragPreviewStore = createDragPreviewStore();

/** The shared fallback store; editor wiring substitutes its own instance. */
export function defaultDragPreviewStore(): DragPreviewStore {
  return defaultStore;
}

export function floatingDragPreview(): FloatingDragPreview | null {
  return defaultStore.get();
}

/** Repaint epoch: bumped on every preview change, read by canvas pages. */
export function dragPreviewEpoch(): number {
  return defaultStore.epoch();
}

export function setFloatingDragPreview(
  preview: FloatingDragPreview | null,
): void {
  defaultStore.set(preview);
}

export function subscribeFloatingDragPreview(
  listener: DragPreviewListener,
): () => void {
  return defaultStore.subscribe(listener);
}

/** The preview for one fragment/run, or null when it is not previewed. */
export function dragPreviewFor(
  paragraphId: string,
  startOffset: number,
): FloatingDragPreview | null {
  return defaultStore.for(paragraphId, startOffset);
}
