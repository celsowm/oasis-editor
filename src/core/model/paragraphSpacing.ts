import type { EditorParagraphStyle } from "./types/styles.js";

/** Word's HTML-style automatic paragraph spacing (`w:beforeAutospacing`). */
export const AUTO_PARAGRAPH_SPACING_PX = (14 * 96) / 72;

export function resolveParagraphSpacingBefore(
  style: Pick<EditorParagraphStyle, "spacingBefore" | "beforeAutospacing">,
): number {
  return style.beforeAutospacing === true
    ? AUTO_PARAGRAPH_SPACING_PX
    : (style.spacingBefore ?? 0);
}

export function resolveParagraphSpacingAfter(
  style: Pick<EditorParagraphStyle, "spacingAfter" | "afterAutospacing">,
): number {
  return style.afterAutospacing === true
    ? AUTO_PARAGRAPH_SPACING_PX
    : (style.spacingAfter ?? 0);
}
