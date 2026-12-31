import type JSZip from "jszip";
import {
  DOMParser,
  XMLSerializer,
  type Element as XmlElement,
} from "@xmldom/xmldom";
import type { EditorBuildingBlock } from "@/core/model.js";
import { parseTxbxContentBlocks } from "./nestedBlocks.js";
import {
  WORD_NS,
  getAttributeValue,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
} from "./xmlHelpers.js";
import type { NumberingMaps } from "./numbering.js";
import type { AssetRegistry } from "./assetRegistry.js";
import type { DocxImportTheme } from "./theme.js";

const KNOWN_TYPES = new Set([
  "none",
  "normal",
  "autoExp",
  "toolbar",
  "speller",
  "formFld",
  "bbPlcHdr",
]);
const KNOWN_BEHAVIORS = new Set(["content", "p", "pg"]);
const KNOWN_PR_CHILDREN = new Set([
  "name",
  "style",
  "category",
  "types",
  "behaviors",
  "description",
  "guid",
]);

function valueOf(
  parent: XmlElement | null | undefined,
  localName: string,
): string | undefined {
  const value = getAttributeValue(
    getFirstChildByTagNameNS(parent, WORD_NS, localName),
    "val",
  );
  return value ?? undefined;
}

function unknownPrXml(pr: XmlElement): string | undefined {
  const serializer = new XMLSerializer();
  const unknown: string[] = [];
  for (let index = 0; index < pr.childNodes.length; index += 1) {
    const node = pr.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) continue;
    const child = node as XmlElement;
    if (
      child.namespaceURI === WORD_NS &&
      KNOWN_PR_CHILDREN.has(child.localName ?? "")
    )
      continue;
    unknown.push(
      serializer.serializeToString(child).replace(/\s+xmlns:w="[^"]*"/g, ""),
    );
  }
  return unknown.join("") || undefined;
}

export async function parseGlossaryDocument(
  xml: string,
  numberingMaps: NumberingMaps,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
  theme: DocxImportTheme,
): Promise<EditorBuildingBlock[]> {
  let document: ReturnType<DOMParser["parseFromString"]>;
  try {
    document = new DOMParser().parseFromString(xml, "application/xml");
  } catch {
    return [];
  }
  const root = document.documentElement as XmlElement | undefined;
  if (
    !root ||
    root.namespaceURI !== WORD_NS ||
    root.localName !== "glossaryDocument"
  ) {
    return [];
  }
  const entries: EditorBuildingBlock[] = [];
  const docParts = getFirstChildByTagNameNS(root, WORD_NS, "docParts");
  for (const [index, docPart] of getChildrenByTagNameNS(
    docParts,
    WORD_NS,
    "docPart",
  ).entries()) {
    const pr = getFirstChildByTagNameNS(docPart, WORD_NS, "docPartPr");
    const categoryEl = getFirstChildByTagNameNS(pr, WORD_NS, "category");
    const body = getFirstChildByTagNameNS(docPart, WORD_NS, "docPartBody");
    const types = getChildrenByTagNameNS(
      getFirstChildByTagNameNS(pr, WORD_NS, "types"),
      WORD_NS,
      "type",
    )
      .map((element) => getAttributeValue(element, "val") ?? "")
      .filter((value) => KNOWN_TYPES.has(value));
    const behaviors = getChildrenByTagNameNS(
      getFirstChildByTagNameNS(pr, WORD_NS, "behaviors"),
      WORD_NS,
      "behavior",
    )
      .map((element) => getAttributeValue(element, "val") ?? "")
      .filter((value) => KNOWN_BEHAVIORS.has(value));
    const blocks = body
      ? await parseTxbxContentBlocks(
          body,
          numberingMaps,
          zip,
          relsMap,
          assets,
          theme,
        )
      : [];
    const unknown = pr ? unknownPrXml(pr) : undefined;
    entries.push({
      id: `buildingBlock:${index}`,
      name: valueOf(pr, "name") ?? "",
      gallery: valueOf(categoryEl, "gallery") ?? "",
      category: valueOf(categoryEl, "name") ?? "",
      ...(valueOf(pr, "description") !== undefined
        ? { description: valueOf(pr, "description") }
        : {}),
      ...(valueOf(pr, "guid") !== undefined
        ? { guid: valueOf(pr, "guid") }
        : {}),
      ...(valueOf(pr, "style") !== undefined
        ? { style: valueOf(pr, "style") }
        : {}),
      ...(types.length > 0 ? { types } : {}),
      ...(behaviors.length > 0 ? { behaviors } : {}),
      blocks,
      ...(unknown ? { unknownPrXml: unknown } : {}),
    });
  }
  return entries;
}
