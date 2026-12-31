import { createMemo, createSignal, type Accessor } from "solid-js";
import { clampZoom, ZOOM_DEFAULT, ZOOM_MIN } from "@/core/zoom.js";

export {
  ZOOM_DEFAULT,
  ZOOM_MAX,
  ZOOM_MIN,
  ZOOM_STEP,
  clampZoom,
  isCompatibleZoomPercent,
  parseZoomFitMode,
  parseZoomPercent,
  resolveDocumentZoomPercent,
} from "@/core/zoom.js";

/** Largest integral zoom that fits the page and outer gutter without horizontal overflow.
 * Returns null until both measurements are valid. The existing minimum is preserved.
 */
export function calculateFitWidthZoom(
  viewportWidth: number,
  pageWidth: number,
  pageGutter: number,
): number | null {
  if (
    !Number.isFinite(viewportWidth) ||
    viewportWidth <= 0 ||
    !Number.isFinite(pageWidth) ||
    pageWidth <= 0 ||
    !Number.isFinite(pageGutter) ||
    pageGutter < 0
  )
    return null;
  return Math.max(
    ZOOM_MIN,
    Math.min(
      ZOOM_DEFAULT,
      Math.floor((viewportWidth * 100) / (pageWidth + 2 * pageGutter)),
    ),
  );
}

/** Largest integral zoom that fits a whole page (width and height) in the viewport.
 * Returns null until both measurements are valid. */
export function calculateFitPageZoom(
  viewportWidth: number,
  viewportHeight: number,
  pageWidth: number,
  pageHeight: number,
  pageGutter: number,
): number | null {
  if (
    !Number.isFinite(viewportWidth) ||
    viewportWidth <= 0 ||
    !Number.isFinite(viewportHeight) ||
    viewportHeight <= 0 ||
    !Number.isFinite(pageWidth) ||
    pageWidth <= 0 ||
    !Number.isFinite(pageHeight) ||
    pageHeight <= 0 ||
    !Number.isFinite(pageGutter) ||
    pageGutter < 0
  ) {
    return null;
  }
  const widthFit = Math.floor(
    (viewportWidth * 100) / (pageWidth + 2 * pageGutter),
  );
  const heightFit = Math.floor((viewportHeight * 100) / pageHeight);
  return Math.max(
    ZOOM_MIN,
    Math.min(ZOOM_DEFAULT, Math.min(widthFit, heightFit)),
  );
}

export interface EditorZoomController {
  /** Current zoom level as a percentage (clamped to [ZOOM_MIN, ZOOM_MAX]). */
  zoomPercent: Accessor<number>;
  /** Set the zoom level (input is clamped). */
  setZoomPercent: (value: number) => void;
  /** Nudge the zoom level by `delta` percent (result is clamped). */
  adjustZoom: (delta: number) => void;
  /** Visual scale factor `z = zoomPercent / 100` applied to the document layer. */
  zoomFactor: Accessor<number>;
}

/**
 * Single source of truth for the document zoom. The factor `z` is the CSS
 * `transform: scale(z)` applied to the shared `.oasis-editor-editor-scroll-content`
 * layer (canvas + every overlay). Geometry consumers divide screen-space pointer
 * coordinates by `z` to map back into the unscaled layout space the canvas draws
 * in — see the coordinate contract in CanvasLayoutSnapshot.ts.
 */
export function createEditorZoom(initial = ZOOM_DEFAULT): EditorZoomController {
  const [zoomPercent, setZoomPercentRaw] = createSignal(clampZoom(initial));
  const setZoomPercent = (value: number): number =>
    setZoomPercentRaw(clampZoom(value));
  const adjustZoom = (delta: number): number =>
    setZoomPercentRaw((current): number => clampZoom(current + delta));
  const zoomFactor = createMemo((): number => zoomPercent() / 100);
  return { zoomPercent, setZoomPercent, adjustZoom, zoomFactor };
}
