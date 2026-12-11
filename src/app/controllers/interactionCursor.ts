/**
 * Centralized cursor ownership for object interaction gestures (Engine 3.0).
 *
 * During an active transformation the cursor must not depend on the element
 * beneath the pointer: the editor surface itself requests `cursor: text`, so
 * a body-level cursor is overridden as soon as the pointer crosses a page.
 * The only reliable override is a temporary, explicitly owned style rule
 * (`* { cursor: … !important }`) that lives exactly as long as the gesture.
 *
 * Ownership is a module-level stack so concurrent gestures in different
 * editors cannot strand each other's cursor: the innermost acquisition wins,
 * releasing it restores the previous one, and releasing the last one removes
 * the style node and restores the body's inline cursor. Every acquisition
 * returns a handle whose `release()` is idempotent, so session cleanup,
 * cancellation, disposal and `lostpointercapture` paths can all funnel
 * through the same deterministic teardown.
 *
 * Arbitration across editor instances (Engine 3.1): the browser exposes one
 * visible cursor per document, so claims from every editor in the page join
 * this single stack in acquisition order. The most recently acquired (and
 * not yet released) claim is the visible one regardless of which editor
 * instance owns it — a gesture in editor B therefore legitimately overrides
 * the cursor of a stalled gesture in editor A until B releases, at which
 * point A's claim becomes visible again. Out-of-order and double releases
 * are safe: release removes exactly its own acquisition by identity.
 */

export interface InteractionCursorHandle {
  /** Releases this acquisition; safe to call more than once. */
  release: () => void;
}

interface CursorAcquisition {
  cursor: string;
  released: boolean;
}

const acquisitions: CursorAcquisition[] = [];
let styleElement: HTMLStyleElement | null = null;
let savedBodyCursor = "";

function syncCursorStyle(): void {
  if (typeof document === "undefined") {
    return;
  }
  const top = acquisitions[acquisitions.length - 1];
  if (!top) {
    styleElement?.remove();
    styleElement = null;
    // Engine 3.1: restore the pre-gesture body cursor only when the host
    // application has not set its own value in the meantime (we hold it at
    // "" while a claim is active, so a non-empty value here is the host's
    // newer intent and must not be clobbered).
    if (document.body && document.body.style.cursor === "") {
      document.body.style.cursor = savedBodyCursor;
    }
    savedBodyCursor = "";
    return;
  }
  if (!styleElement) {
    savedBodyCursor = document.body?.style.cursor ?? "";
    styleElement = document.createElement("style");
    styleElement.setAttribute("data-oasis-interaction-cursor", "");
    document.head.appendChild(styleElement);
  }
  styleElement.textContent = `*, *::before, *::after { cursor: ${top.cursor} !important; }`;
  // Keep the body inline cursor empty while the rule owns the pointer so a
  // stale per-gesture assignment can never outlive the style node.
  if (document.body) {
    document.body.style.cursor = "";
  }
}

/**
 * Claims the pointer cursor for one gesture. Acquisitions nest: the most
 * recent claim is the visible one and releasing it restores the previous.
 */
export function acquireInteractionCursor(
  cursor: string,
): InteractionCursorHandle {
  const acquisition: CursorAcquisition = { cursor, released: false };
  acquisitions.push(acquisition);
  syncCursorStyle();
  return {
    release: (): void => {
      if (acquisition.released) {
        return;
      }
      acquisition.released = true;
      const index = acquisitions.indexOf(acquisition);
      if (index >= 0) {
        acquisitions.splice(index, 1);
      }
      syncCursorStyle();
    },
  };
}

/** Test/diagnostic introspection: the currently visible cursor, if any. */
export function activeInteractionCursor(): string | null {
  return acquisitions[acquisitions.length - 1]?.cursor ?? null;
}
