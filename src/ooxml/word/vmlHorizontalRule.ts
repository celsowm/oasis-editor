import type { Element as XmlElement } from "@xmldom/xmldom";

const VML_NS = "urn:schemas-microsoft-com:vml";
const OFFICE_NS = "urn:schemas-microsoft-com:office:office";

/** Read an Office VML extension attribute (`o:*`) without prefix assumptions. */
export function vmlOfficeAttribute(
  element: XmlElement,
  localName: string,
): string | null {
  return (
    element.getAttributeNS(OFFICE_NS, localName) ??
    element.getAttribute(`o:${localName}`) ??
    element.getAttribute(localName)
  );
}

/**
 * Find an inline VML horizontal rule (`v:rect` with `o:hr="t"`) inside a
 * `w:pict`. Positioned, hidden, rotated or flipped rules stay opaque shapes so
 * their placement and transforms survive source-backed export.
 */
export function findVmlHorizontalRuleRect(
  pict: XmlElement,
): XmlElement | undefined {
  const rects = Array.from(pict.getElementsByTagNameNS(VML_NS, "rect"));
  for (const rect of rects) {
    const hr = vmlOfficeAttribute(rect, "hr")?.trim().toLowerCase();
    if (hr !== "t" && hr !== "true" && hr !== "1") continue;
    const style = rect.getAttribute("style") ?? "";
    if (
      /(?:^|;)\s*position\s*:\s*absolute/i.test(style) ||
      /(?:^|;)\s*visibility\s*:\s*hidden/i.test(style) ||
      /(?:^|;)\s*mso-hide\s*:\s*all/i.test(style) ||
      /(?:^|;)\s*rotation\s*:/i.test(style) ||
      /(?:^|;)\s*flip\s*:/i.test(style)
    ) {
      continue;
    }
    return rect;
  }
  return undefined;
}
