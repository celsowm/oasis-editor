export const ZOOM_MIN = 50;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 10;
export const ZOOM_DEFAULT = 100;

export function clampZoom(value: number): number {
  if (!Number.isFinite(value)) return ZOOM_DEFAULT;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value)));
}

/** Whether a saved/requested zoom percentage fits the editor's zoom range. */
export function isCompatibleZoomPercent(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= ZOOM_MIN &&
    value <= ZOOM_MAX
  );
}

/** Parse an OOXML `w:zoom/@w:percent` value accepted by the editor. */
export function parseZoomPercent(
  raw: string | null | undefined,
): number | undefined {
  if (raw == null) return undefined;
  const match = /^\s*(\d+)\s*%?\s*$/.exec(raw);
  if (!match) return undefined;
  const value = Number.parseInt(match[1]!, 10);
  return isCompatibleZoomPercent(value) ? value : undefined;
}

/** Resolve a document's saved zoom preference to the editor zoom percentage. */
export function resolveDocumentZoomPercent(value: unknown): number {
  return isCompatibleZoomPercent(value) ? value : ZOOM_DEFAULT;
}
