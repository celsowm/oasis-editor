/**
 * Edge autoscroll for free floating object drags (OT-06).
 *
 * Pure geometry: given the current pointer position and the scroll viewport
 * rect, return how far the viewport should scroll on the next frame. Speed
 * grows linearly with how deep the pointer sits inside the edge band, up to a
 * maximum, so the drag accelerates as the pointer approaches (or leaves) the
 * edge. The browser decides whether the scroll actually moves; callers must
 * feed only the applied delta back into the drag translation.
 */

/** Screen-space viewport edges, as from `getBoundingClientRect()`. */
export interface AutoscrollViewport {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Screen-space pointer position. */
export interface AutoscrollPointer {
  readonly x: number;
  readonly y: number;
}

export interface AutoscrollOptions {
  /** Thickness of the activation band, in screen px. Default 48. */
  readonly edgePx?: number;
  /** Maximum scroll distance per frame, in screen px. Default 24. */
  readonly maxStepPx?: number;
}

export interface AutoscrollVelocity {
  readonly x: number;
  readonly y: number;
}

export const DEFAULT_AUTOSCROLL_EDGE_PX = 48;
export const DEFAULT_AUTOSCROLL_MAX_STEP_PX = 24;

const NO_SCROLL: AutoscrollVelocity = Object.freeze({ x: 0, y: 0 });

function positiveFinite(value: number | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? value
    : fallback;
}

/**
 * Signed scroll step for one axis. Negative scrolls toward the leading edge
 * (up/left), positive toward the trailing edge (down/right). Zero when the
 * pointer is outside the band.
 */
function axisStep(
  pointer: number,
  start: number,
  end: number,
  edgePx: number,
  maxStepPx: number,
): number {
  if (!Number.isFinite(pointer) || end <= start) return 0;
  if (pointer < start + edgePx) {
    // Outside (or past) the leading edge keeps full speed.
    const depth = Math.min(edgePx, start + edgePx - pointer);
    return -maxStepPx * (Math.max(depth, 0) / edgePx);
  }
  if (pointer > end - edgePx) {
    const depth = Math.min(edgePx, pointer - (end - edgePx));
    return maxStepPx * (Math.max(depth, 0) / edgePx);
  }
  return 0;
}

/**
 * Scroll step toward the nearest viewport edge. Both axes are independent, so
 * corners scroll diagonally. Invalid geometry or options degrade to no scroll.
 */
export function computeAutoscrollVelocity(
  pointer: AutoscrollPointer,
  viewport: AutoscrollViewport,
  options: AutoscrollOptions = {},
): AutoscrollVelocity {
  if (
    !Number.isFinite(viewport.left) ||
    !Number.isFinite(viewport.top) ||
    !Number.isFinite(viewport.right) ||
    !Number.isFinite(viewport.bottom)
  ) {
    return NO_SCROLL;
  }
  const edgePx = positiveFinite(options.edgePx, DEFAULT_AUTOSCROLL_EDGE_PX);
  const maxStepPx = positiveFinite(
    options.maxStepPx,
    DEFAULT_AUTOSCROLL_MAX_STEP_PX,
  );
  const x = axisStep(
    pointer.x,
    viewport.left,
    viewport.right,
    edgePx,
    maxStepPx,
  );
  const y = axisStep(
    pointer.y,
    viewport.top,
    viewport.bottom,
    edgePx,
    maxStepPx,
  );
  return x === 0 && y === 0 ? NO_SCROLL : { x, y };
}
