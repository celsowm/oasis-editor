import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import type { EditorBlockNode, EditorNamedStyle } from "@/core/model.js";
import { WORD_NS, storyChildren } from "./xmlHelpers.js";
import { type AssetRegistry } from "./assetRegistry.js";
import { type DocxImportTheme } from "./theme.js";
import { type NumberingMaps } from "./numbering.js";
import { parseParagraphNode } from "./paragraphs.js";
import { parseTableNode } from "./tables.js";
import { readAlternativeChunk } from "./alternativeChunk.js";
import { createNestedBlockParser } from "./nestedBlocks.js";

export async function parseHeaderFooterXml(
  xmlContent: string | null,
  numberingMaps: NumberingMaps,
  zip: JSZip,
  relsMap: Map<string, string>,
  assets: AssetRegistry,
  theme: DocxImportTheme,
  styles?: Record<string, EditorNamedStyle>,
): Promise<EditorBlockNode[]> {
  if (!xmlContent) {
    return [];
  }

  const doc = new DOMParser().parseFromString(xmlContent, "application/xml");
  const root = doc.documentElement;
  if (!root) {
    return [];
  }

  const parseNestedBlocks = createNestedBlockParser(
    numberingMaps,
    zip,
    relsMap,
    assets,
    theme,
  );

  const blocks: EditorBlockNode[] = [];
  for (const element of storyChildren(root)) {
    if (element.localName === "altChunk" && element.namespaceURI === WORD_NS) {
      blocks.push(
        ...(await readAlternativeChunk(element, zip, relsMap, assets)),
      );
    } else if (element.localName === "p" && element.namespaceURI === WORD_NS) {
      blocks.push(
        await parseParagraphNode(
          element,
          numberingMaps,
          zip,
          relsMap,
          assets,
          theme,
          parseNestedBlocks,
        ),
      );
    } else if (
      element.localName === "tbl" &&
      element.namespaceURI === WORD_NS
    ) {
      blocks.push(
        await parseTableNode(
          element,
          numberingMaps,
          zip,
          relsMap,
          assets,
          theme,
          parseNestedBlocks,
          styles,
        ),
      );
    }
  }
  return blocks;
}
