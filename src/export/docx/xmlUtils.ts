import { TWIPS_PER_INCH, PX_PER_INCH, TWIPS_PER_POINT } from "@/core/units.js";
import { normalizeOpaqueRgbColor } from "@/core/color.js";

export const WORD_NS =
  "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const PACKAGE_REL_NS =
  "http://schemas.openxmlformats.org/package/2006/relationships";
export const OFFICE_REL_NS =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const WORD14_NS = "http://schemas.microsoft.com/office/word/2010/wordml";
export const WP14_DRAWING_NS =
  "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing";
export const DECORATIVE_EXT_URI = "{C183D7F6-B498-43B3-948B-1728B52AA6E4}";
export const DECORATIVE_NS =
  "http://schemas.microsoft.com/office/drawing/2017/decorative";

export const DOCUMENT_XMLNS =
  `xmlns:w="${WORD_NS}" xmlns:w14="${WORD14_NS}" ` +
  'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
  'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" ' +
  'xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape" ' +
  'xmlns:wpg="http://schemas.microsoft.com/office/word/2010/wordprocessingGroup" ' +
  'xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" ' +
  'xmlns:lc="http://schemas.openxmlformats.org/drawingml/2006/lockedCanvas" ' +
  `xmlns:r="${OFFICE_REL_NS}" ` +
  `xmlns:wp14="${WP14_DRAWING_NS}"`;

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function pxToTwips(value: number, fallback: number): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(0, Math.round((value / PX_PER_INCH) * TWIPS_PER_INCH));
}

export function toTwips(value: number | null | undefined): number | null {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return null;
  }
  return Math.round((value / PX_PER_INCH) * TWIPS_PER_INCH);
}

export function toHalfPoints(value: number | null | undefined): number | null {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return null;
  }
  return Math.round((value / PX_PER_INCH) * 72 * 2);
}

export function pointsToTwips(value: number | null | undefined): number | null {
  if (value === undefined || value === null || !Number.isFinite(value)) {
    return null;
  }
  return Math.max(0, Math.round(value * TWIPS_PER_POINT));
}

export function normalizeDocxColor(
  color: string | undefined,
  fallback = "000000",
): string {
  return normalizeOpaqueRgbColor(color) ?? fallback;
}

/** Serializes a `<w:shd>` element (clear solid fill or a foreground pattern). */
export function serializeShading(
  fill: string | undefined,
  pattern?: { pattern: string; foreground?: string } | null,
): string {
  if (pattern?.pattern && pattern.pattern !== "clear") {
    const foreground = pattern.foreground
      ? normalizeDocxColor(pattern.foreground, "auto")
      : "auto";
    const background = fill ? normalizeDocxColor(fill, "auto") : "auto";
    return `<w:shd w:val="${escapeXml(pattern.pattern)}" w:color="${foreground}" w:fill="${background}"/>`;
  }
  return `<w:shd w:val="clear" w:color="auto" w:fill="${normalizeDocxColor(fill, "FFFFFF")}"/>`;
}
