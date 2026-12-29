import JSZip from "jszip";
import {
  DOMParser,
  XMLSerializer,
  type Document as XmlDocument,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type { EditorDocument } from "@/core/model.js";

const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const STRICT_WORD_NS = "http://purl.oclc.org/ooxml/wordprocessingml/main";
const WORD15_NS = "http://schemas.microsoft.com/office/word/2012/wordml";
const WORD16DU_NS =
  "http://schemas.microsoft.com/office/word/2023/wordml/word16du";
const WORD16CEX_NS = "http://schemas.microsoft.com/office/word/2018/wordml/cex";
const DC_NS = "http://purl.org/dc/elements/1.1/";
const CORE_PROPERTIES_NS =
  "http://schemas.openxmlformats.org/package/2006/metadata/core-properties";

interface PrivacyOptions {
  removePersonalInformation: boolean;
  removeDateAndTime: boolean;
}

function isWordNamespace(namespace: string | null | undefined): boolean {
  return namespace === WORD_NS || namespace === STRICT_WORD_NS;
}

function setAttributeLike(
  element: XmlElement,
  attribute: { namespaceURI?: string | null; name: string },
  value: string,
): void {
  if (attribute.namespaceURI) {
    element.setAttributeNS(attribute.namespaceURI, attribute.name, value);
  } else {
    element.setAttribute(attribute.name, value);
  }
}

function elementChildren(element: XmlElement): XmlElement[] {
  const result: XmlElement[] = [];
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes[index];
    if (child?.nodeType === child.ELEMENT_NODE) {
      result.push(child as XmlElement);
    }
  }
  return result;
}

function redactCoreProperties(root: XmlElement): boolean {
  let changed = false;
  for (const child of elementChildren(root)) {
    const namespace = child.namespaceURI;
    const localName = child.localName ?? child.tagName;
    if (
      (namespace === DC_NS && localName === "creator") ||
      (namespace === CORE_PROPERTIES_NS && localName === "lastModifiedBy")
    ) {
      root.removeChild(child);
      changed = true;
    }
  }
  return changed;
}

function redactWordStoryXml(
  root: XmlElement,
  options: PrivacyOptions,
): boolean {
  let changed = false;
  const stack: XmlElement[] = [root];
  while (stack.length > 0) {
    const element = stack.pop()!;
    for (let index = element.attributes.length - 1; index >= 0; index -= 1) {
      const attribute = element.attributes.item(index);
      if (!attribute) continue;
      const namespace = attribute.namespaceURI ?? "";
      const localName = attribute.localName ?? attribute.name;
      const wordAttribute = isWordNamespace(namespace);

      if (options.removePersonalInformation) {
        if (
          (wordAttribute || namespace === WORD15_NS) &&
          localName === "author" &&
          attribute.value !== "Author"
        ) {
          setAttributeLike(element, attribute, "Author");
          changed = true;
          continue;
        }
        if (
          wordAttribute &&
          localName === "initials" &&
          attribute.value !== "A"
        ) {
          setAttributeLike(element, attribute, "A");
          changed = true;
          continue;
        }
        if (namespace === WORD15_NS && localName === "userId") {
          element.removeAttributeNode(attribute);
          changed = true;
          continue;
        }
      }

      if (options.removeDateAndTime) {
        const isAnnotationDate = wordAttribute && localName === "date";
        const isUtcDate =
          (namespace === WORD16DU_NS || namespace === WORD16CEX_NS) &&
          localName === "dateUtc";
        if (isAnnotationDate || isUtcDate) {
          element.removeAttributeNode(attribute);
          changed = true;
        }
      }
    }
    for (const child of elementChildren(element)) stack.push(child);
  }
  return changed;
}

function redactPartXml(
  xml: string,
  options: PrivacyOptions,
): string | undefined {
  let doc: XmlDocument;
  try {
    doc = new DOMParser().parseFromString(xml, "application/xml");
  } catch {
    return undefined;
  }
  const root = doc.documentElement as XmlElement | undefined;
  if (!root) return undefined;

  const isCoreProperties =
    root.namespaceURI === CORE_PROPERTIES_NS &&
    (root.localName ?? root.tagName) === "coreProperties";
  const changed = isCoreProperties
    ? options.removePersonalInformation
      ? redactCoreProperties(root)
      : false
    : redactWordStoryXml(root, options);
  return changed ? new XMLSerializer().serializeToString(doc) : undefined;
}

/**
 * Applies saved document privacy preferences to the final package:
 * `w:removePersonalInformation` replaces comment/revision authors, comment
 * initials and people identities and removes core creator metadata;
 * `w:removeDateAndTime` removes annotation dates. The open editor model is
 * never mutated.
 */
export async function applyDocxPrivacyRedaction(
  buffer: ArrayBuffer,
  document: EditorDocument,
): Promise<ArrayBuffer> {
  const removePersonalInformation =
    document.settings?.removePersonalInformation === true;
  const removeDateAndTime = document.settings?.removeDateAndTime === true;
  if (!removePersonalInformation && !removeDateAndTime) return buffer;

  const options: PrivacyOptions = {
    removePersonalInformation,
    removeDateAndTime,
  };
  const zip = await JSZip.loadAsync(buffer);
  let changed = false;
  for (const entry of Object.values(zip.files)) {
    if (entry.dir) continue;
    const name = entry.name;
    if (
      !name.toLowerCase().endsWith(".xml") ||
      name === "[Content_Types].xml"
    ) {
      continue;
    }
    const xml = await entry.async("string");
    const redacted = redactPartXml(xml, options);
    if (redacted !== undefined) {
      zip.file(name, redacted);
      changed = true;
    }
  }
  return changed ? zip.generateAsync({ type: "arraybuffer" }) : buffer;
}
