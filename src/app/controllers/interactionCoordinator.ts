/**
 * Editor-scoped interaction ownership (Engine 3.1 §4).
 *
 * One editor instance runs at most one pointer gesture at a time. Before
 * this coordinator, every controller guarded only its *own* session state,
 * so a second finger (or a competing pointer type) could start an
 * incompatible gesture on a different controller while the first was still
 * active — two sessions writing the same preview store, fighting over the
 * cursor stack, and committing interleaved geometry/history.
 *
 * The coordinator is a single-slot lease created per editor instance (in
 * `OasisEditorApp`, beside the scoped drag-preview store) and threaded
 * through that editor's runtimes into the object sessions, body drags,
 * anchor drag, table gestures and text drag. Each controller acquires at
 * gesture start — after its own validation guards, before any state
 * mutation — and releases through its existing terminal funnel (stop /
 * finish / clear-tracking), so rejection is side-effect free: no preview
 * write, no capture, no cursor claim, no history, no selection change.
 * The release function is idempotent and identity-checked, so teardown
 * paths that fire twice (pointerup then lostpointercapture, disposal after
 * commit) cannot release a newer gesture's lease.
 *
 * Scope is deliberately one editor instance: two editors on a page each
 * hold their own coordinator and never block one another. The browser's
 * single visible cursor across instances is arbitrated separately by the
 * document-level stack in `interactionCursor.ts` (most recent claim wins).
 *
 * Controllers constructed without a threaded coordinator (unit tests,
 * standalone compositions) fall back to their pre-existing session-local
 * guards; the ops factories substitute a local coordinator so same-family
 * sessions still exclude each other in that mode.
 */
export type InteractionMode =
  | "text-selection"
  | "text-drag"
  | "object-drag"
  | "object-resize"
  | "object-rotate"
  | "object-crop"
  | "object-reanchor"
  | "table-resize"
  | "table-drag";

export interface InteractionCoordinator {
  /**
   * Claims the editor's single interaction slot for `mode`. Returns an
   * idempotent release function, or `null` when another gesture owns the
   * slot (the caller must not start, and must not have mutated anything).
   */
  acquire: (mode: InteractionMode) => (() => void) | null;
  /** The mode currently owning the slot, or `null` when idle. */
  activeMode: () => InteractionMode | null;
  /** Whether any gesture currently owns the slot. */
  isActive: () => boolean;
}

export function createInteractionCoordinator(): InteractionCoordinator {
  let active: { mode: InteractionMode } | null = null;

  return {
    acquire: (mode): (() => void) | null => {
      if (active) {
        return null;
      }
      const token: { mode: InteractionMode } = { mode };
      active = token;
      let released = false;
      return (): void => {
        if (released) {
          return;
        }
        released = true;
        // Identity check: a stale release cannot evict a newer gesture.
        if (active === token) {
          active = null;
        }
      };
    },
    activeMode: (): InteractionMode | null => active?.mode ?? null,
    isActive: (): boolean => active !== null,
  };
}
