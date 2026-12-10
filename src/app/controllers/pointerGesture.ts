/**
 * Tracks which pointer owns an in-flight drag gesture.
 *
 * Drag sessions listen on `window`, so every pointer on the screen reaches
 * their move/up handlers. Without this filter a second finger — a thumb coming
 * to rest on the page, or the start of a pinch — would steer a drag that
 * another pointer began, snapping the dragged object to the wrong place.
 */
export interface PointerGesture {
  /** Records the pointer that started the gesture. */
  claim: (event: Pick<PointerEvent, "pointerId">) => void;
  /** Whether an event belongs to the pointer that started the gesture. */
  owns: (event: Pick<PointerEvent, "pointerId">) => boolean;
  /** Forgets the owner so the next gesture can claim it. */
  release: () => void;
}

export function createPointerGesture(): PointerGesture {
  let pointerId: number | null = null;

  return {
    claim: (event): void => {
      pointerId = event.pointerId ?? null;
    },
    // An unclaimed gesture owns everything: sessions driven by synthetic events
    // that carry no pointerId must keep working.
    owns: (event): boolean =>
      pointerId === null || event.pointerId === pointerId,
    release: (): void => {
      pointerId = null;
    },
  };
}

/**
 * Engine 3.0 pointer capture helpers. Pointer-id filtering alone cannot keep
 * a gesture alive once the pointer leaves the handle: hit testing (and the
 * cursor) follow whatever is under the pointer. Real DOM capture retargets
 * every subsequent event to the capturing element, which must be a stable
 * node that survives the gesture (the overlay handle button or the editor
 * surface — never a node keyed to transient selection geometry).
 *
 * Both helpers are total: capture can throw `NotFoundError` when the pointer
 * is already inactive (Safari raises for synthetic or released pointer ids),
 * and releasing throws when capture was never taken. Gesture teardown must
 * never fail, so every rejection is swallowed and reported as `false`.
 */
export function trySetPointerCapture(
  element: Element | null | undefined,
  pointerId: number,
): boolean {
  if (!element || typeof element.setPointerCapture !== "function") {
    return false;
  }
  try {
    element.setPointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

export function tryReleasePointerCapture(
  element: Element | null | undefined,
  pointerId: number,
): boolean {
  if (!element || typeof element.releasePointerCapture !== "function") {
    return false;
  }
  try {
    if (
      typeof element.hasPointerCapture === "function" &&
      !element.hasPointerCapture(pointerId)
    ) {
      return false;
    }
    element.releasePointerCapture(pointerId);
    return true;
  } catch {
    return false;
  }
}

/**
 * Binds the `lostpointercapture` lifecycle to a capture element. The handler
 * fires when the browser revokes capture (gesture interruption, element
 * removal, pointer cancellation with no `pointerup`). Sessions treat it as
 * cancellation, but must ignore the notification caused by their own
 * deliberate release during commit — callers guard with their termination
 * flag. Returns an unsubscribe that removes the listener.
 */
export function onLostPointerCapture(
  element: Element | null | undefined,
  handler: (event: PointerEvent) => void,
): () => void {
  if (!element || typeof element.addEventListener !== "function") {
    return (): void => undefined;
  }
  const listener = (event: Event): void => {
    handler(event as PointerEvent);
  };
  element.addEventListener("lostpointercapture", listener);
  return (): void => {
    element.removeEventListener("lostpointercapture", listener);
  };
}
