import type { Element as XmlElement } from "@xmldom/xmldom";
import { getAttributeValue, WORD_NS } from "../xmlHelpers.js";
import { COLUMN_BREAK_MARKER, PAGE_BREAK_MARKER } from "../units.js";

// Undefined denotes a non-text child. Empty text still belongs to the text stream.
export function readRunText(element: XmlElement): string | undefined {
  if (element.namespaceURI !== WORD_NS) return undefined;
  switch (element.localName) {
    case "t":
    case "delText":
      return element.textContent ?? "";
    case "ptab":
    case "tab":
      return "\t";
    case "noBreakHyphen":
      return "\u2011";
    case "softHyphen":
      return "\u00AD";
    case "cr":
      return "\n";
    case "br": {
      const type = getAttributeValue(element, "type");
      if (type === "page") return PAGE_BREAK_MARKER;
      if (type === "column") return COLUMN_BREAK_MARKER;
      return "\n";
    }
    case "lastRenderedPageBreak":
      return "";
    default:
      return undefined;
  }
}
