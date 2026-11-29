/**
 * OX-023 slice A — let edited theme colors/fonts win over the imported source
 * while leaving every unmodeled theme child (effects, extensions) untouched.
 *
 * The importer stores the whole `word/theme/theme1.xml` in
 * `themeData.sourceXml`. Returning it verbatim masked semantic edits. This
 * module patches only the slots whose typed value actually differs from the
 * source; when nothing changed it returns `undefined` so callers keep the
 * original bytes exactly.
 */
import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type { EditorThemeData } from "@/core/model.js";

const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

const COLOR_SLOTS: Readonly<Record<string, string>> = {
  dk1: "dk1",
  lt1: "lt1",
  dk2: "dk2",
  lt2: "lt2",
  accent1: "accent1",
  accent2: "accent2",
  accent3: "accent3",
  accent4: "accent4",
  accent5: "accent5",
  accent6: "accent6",
  hlink: "hlink",
  folHlink: "folHlink",
};

const FONT_ELEMENTS: Readonly<Record<string, string>> = {
  majorHAnsi: "latin",
  majorEastAsia: "ea",
  majorBidi: "cs",
  minorHAnsi: "latin",
  minorEastAsia: "ea",
  minorBidi: "cs",
};

function byName(
  parent: XmlElement | undefined,
  name: string,
): XmlElement | undefined {
  if (!parent) return undefined;
  for (const child of Array.from(parent.childNodes)) {
    if (
      child.nodeType === 1 &&
      (child as XmlElement).namespaceURI === A &&
      (child as XmlElement).localName === name
    ) {
      return child as XmlElement;
    }
  }
  return undefined;
}

/** Re-emit the source theme with edited typed slots overlaid. */
export function overlayThemeSourceWithEdits(
  sourceXml: string,
  data: EditorThemeData,
): string | undefined {
  let document: ReturnType<DOMParser["parseFromString"]>;
  try {
    document = new DOMParser().parseFromString(sourceXml, "application/xml");
  } catch {
    return undefined;
  }
  if (document.getElementsByTagName("parsererror").length > 0) return undefined;
  const root = document.documentElement as XmlElement | null;
  if (!root) return undefined;
  const elements = root.getElementsByTagNameNS(A, "themeElements")[0] as
    XmlElement | undefined;
  if (!elements) return undefined;
  let changed = false;

  const scheme = byName(elements, "clrScheme");
  for (const [slot, value] of Object.entries(data.colors ?? {})) {
    const name = COLOR_SLOTS[slot];
    if (!name || !value) continue;
    const container = byName(scheme, name);
    if (!container) continue;
    const color = Array.from(container.childNodes).find(
      (child): child is XmlElement =>
        child.nodeType === 1 && (child as XmlElement).namespaceURI === A,
    );
    const normalized = value.replace(/^#/, "").toUpperCase();
    if (
      !color ||
      (color.getAttribute("val") ?? "").toUpperCase() === normalized
    ) {
      continue;
    }
    const replacement = document.createElementNS(A, `a:srgbClr`);
    replacement.setAttribute("val", normalized);
    container.replaceChild(replacement, color);
    changed = true;
  }

  const fontScheme = byName(elements, "fontScheme");
  for (const group of ["major", "minor"] as const) {
    const entries = data.fonts?.[group];
    if (!entries) continue;
    const groupNode = byName(fontScheme, `${group}Font`);
    if (!groupNode) continue;
    for (const [key, value] of Object.entries(entries)) {
      const elementName = FONT_ELEMENTS[key];
      if (!elementName || !value) continue;
      const typefaceNode = byName(groupNode, elementName);
      if (!typefaceNode || typefaceNode.getAttribute("typeface") === value) {
        continue;
      }
      typefaceNode.setAttribute("typeface", value);
      changed = true;
    }
  }

  return changed ? new XMLSerializer().serializeToString(document) : undefined;
}
