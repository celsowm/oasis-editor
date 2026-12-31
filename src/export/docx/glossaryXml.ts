import type {
  EditorBuildingBlock,
  EditorDocument,
  EditorNamedStyle,
} from "@/core/model.js";
import type { DocContext } from "./docxTypes.js";
import { serializeBlocksXml } from "./textXml.js";
import {
  DOCUMENT_XMLNS,
  OFFICE_REL_NS,
  escapeXml,
  WORD_NS,
} from "./xmlUtils.js";

const WORD15_NS = "http://schemas.microsoft.com/office/word/2012/wordml";

function serializeDocPartPr(entry: EditorBuildingBlock): string {
  const parts: string[] = [];
  if (entry.name) {
    parts.push(`<w:name w:val="${escapeXml(entry.name)}"/>`);
  }
  if (entry.style) {
    parts.push(`<w:style w:val="${escapeXml(entry.style)}"/>`);
  }
  if (entry.gallery || entry.category) {
    const children = [
      entry.category ? `<w:name w:val="${escapeXml(entry.category)}"/>` : "",
      entry.gallery ? `<w:gallery w:val="${escapeXml(entry.gallery)}"/>` : "",
    ].join("");
    parts.push(`<w:category>${children}</w:category>`);
  }
  if (entry.types?.length) {
    parts.push(
      `<w:types>${entry.types
        .map((type) => `<w:type w:val="${escapeXml(type)}"/>`)
        .join("")}</w:types>`,
    );
  }
  if (entry.behaviors?.length) {
    parts.push(
      `<w:behaviors>${entry.behaviors
        .map((behavior) => `<w:behavior w:val="${escapeXml(behavior)}"/>`)
        .join("")}</w:behaviors>`,
    );
  }
  if (entry.description !== undefined) {
    parts.push(`<w:description w:val="${escapeXml(entry.description)}"/>`);
  }
  if (entry.guid) {
    parts.push(`<w:guid w:val="${escapeXml(entry.guid)}"/>`);
  }
  if (entry.unknownPrXml) parts.push(entry.unknownPrXml);
  return parts.length > 0 ? `<w:docPartPr>${parts.join("")}</w:docPartPr>` : "";
}

export function buildGlossaryXml(
  document: EditorDocument,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
): string {
  const entries = (document.glossary ?? [])
    .map((entry): string => {
      const body = serializeBlocksXml(entry.blocks, context, styles);
      return `<w:docPart>${serializeDocPartPr(entry)}<w:docPartBody>${body}</w:docPartBody></w:docPart>`;
    })
    .join("");
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:glossaryDocument ${DOCUMENT_XMLNS} xmlns:w15="${WORD15_NS}">` +
    `<w:docParts>${entries}</w:docParts></w:glossaryDocument>`
  );
}

export { OFFICE_REL_NS, WORD_NS };
