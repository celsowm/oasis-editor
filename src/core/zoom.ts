export const ZOOM_MIN = 50;
export const ZOOM_MAX = 200;
export const ZOOM_STEP = 10;
export const ZOOM_DEFAULT = 100;

export type EditorZoomFitMode = "fullPage" | "bestFit" | "textFit";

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

/** Whether a zoom percentage is valid OOXML input/output (Word's 1–500%). */
export function isExportableZoomPercent(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 1 &&
    value <= 500
  );
}

/** Parse an OOXML `w:zoom/@w:percent` value. Out-of-editor-range values are
 * retained so source-backed export can preserve them; resolution clamps them. */
export function parseZoomPercent(
  raw: string | null | undefined,
): number | undefined {
  if (raw == null) return undefined;
  const match = /^\s*(\d+)\s*%?\s*$/.exec(raw);
  if (!match) return undefined;
  const value = Number.parseInt(match[1]!, 10);
  return isExportableZoomPercent(value) ? value : undefined;
}

/** Parse `w:zoom/@w:val` fit modes. `none` means normal percentage zoom. */
export function parseZoomFitMode(
  raw: string | null | undefined,
): EditorZoomFitMode | undefined {
  return raw === "fullPage" || raw === "bestFit" || raw === "textFit"
    ? raw
    : undefined;
}

/** Resolve a document's saved zoom preference to the editor zoom percentage. */
export function resolveDocumentZoomPercent(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? clampZoom(value)
    : ZOOM_DEFAULT;
}
