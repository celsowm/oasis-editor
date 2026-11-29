/**
 * Typed import of block/inline `w:customXml` wrappers (OX-012 slice C).
 *
 * Word uses `w:customXml` for smart-tag style wrappers. The semantic identity
 * (`w:uri`, `w:element`) and `w:customXmlPr` are parsed into typed metadata;
 * everything else (extension attributes, unknown property children) is kept as
 * serialized XML so canonical export can reproduce it without loss.
 */
import { type Element as XmlElement, XMLSerializer } from "@xmldom/xmldom";
import type { EditorCustomXmlWrapper } from "@/core/model.js";
import { createEditorNodeId } from "@/core/editorState.js";
import {
  WORD_NS,
  getAttributeValue,
  getFirstChildByTagNameNS,
} from "./xmlHelpers.js";

const serializer = new XMLSerializer();

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function unknownAttributes(element: XmlElement): string | undefined {
  const parts: string[] = [];
  for (let index = 0; index < element.attributes.length; index += 1) {
    const attribute = element.attributes.item(index);
    if (!attribute) continue;
    // Namespace declarations used by extension attributes must be re-emitted
    // on the wrapper; the canonical document root does not declare them.
    if (attribute.name === "xmlns") {
      continue;
    }
    if (
      attribute.namespaceURI === WORD_NS &&
      (attribute.localName === "uri" || attribute.localName === "element")
    ) {
      continue;
    }
    parts.push(`${attribute.name}="${escapeXml(attribute.value)}"`);
  }
  return parts.length > 0 ? parts.join(" ") : undefined;
}

/** Serialize `w:customXmlPr` in schema order: placeholder, then w:attr items. */
function customXmlProperties(element: XmlElement | null): string | undefined {
  if (!element) return undefined;
  let out = "";
  const placeholder = getFirstChildByTagNameNS(element, WORD_NS, "placeholder");
  if (placeholder) {
    out += serializer
      .serializeToString(placeholder)
      .replace(/\s+xmlns:w="[^"]*"/g, "");
  }
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes.item(index);
    if (!child || child.nodeType !== child.ELEMENT_NODE) continue;
    const node = child as XmlElement;
    if (node.namespaceURI !== WORD_NS || node.localName !== "attr") continue;
    out += serializer
      .serializeToString(node)
      .replace(/\s+xmlns:w="[^"]*"/g, "");
  }
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes.item(index);
    if (!child || child.nodeType !== child.ELEMENT_NODE) continue;
    const node = child as XmlElement;
    if (
      node.namespaceURI === WORD_NS &&
      (node.localName === "placeholder" || node.localName === "attr")
    ) {
      continue;
    }
    out += serializer
      .serializeToString(node)
      .replace(/\s+xmlns:w="[^"]*"/g, "");
  }
  return out || undefined;
}

export function parseCustomXmlWrapper(
  element: XmlElement,
): EditorCustomXmlWrapper {
  return {
    groupId: createEditorNodeId("customXml"),
    ...(getAttributeValue(element, "uri")
      ? { uri: getAttributeValue(element, "uri")! }
      : {}),
    ...(getAttributeValue(element, "element")
      ? { element: getAttributeValue(element, "element")! }
      : {}),
    ...(customXmlProperties(
      getFirstChildByTagNameNS(element, WORD_NS, "customXmlPr"),
    )
      ? {
          customXmlPrXml: customXmlProperties(
            getFirstChildByTagNameNS(element, WORD_NS, "customXmlPr"),
          )!,
        }
      : {}),
    ...(unknownAttributes(element)
      ? { unknownAttributesXml: unknownAttributes(element)! }
      : {}),
  };
}
