import type {
  EditorBlockNode,
  EditorDocument,
  EditorFootnote,
  EditorNamedStyle,
  EditorParagraphNode,
} from "@/core/model.js";
import { getRunFootnoteReference } from "@/core/model.js";
import { iterateFootnoteReferenceRuns } from "@/core/footnotes.js";
import type {
  DocContext,
  ExportBuildState,
  NumberingContext,
} from "./docxTypes.js";
import { createSourceAwareNoteDocxIdAllocator } from "./noteDocxIds.js";
import { serializeBlocksXml } from "./textXml.js";
import { OFFICE_REL_NS, WORD14_NS, WORD_NS } from "./xmlUtils.js";

export interface ReferencedFootnote {
  footnoteId: string;
  docxId: number;
  footnote: EditorFootnote;
  customMark?: string;
}

/**
 * Walks the document in reading order and returns one entry per distinct
 * referenced footnote. Imported positive `w:id` values are retained when
 * unique; new/conflicting notes are allocated above every imported id.
 */
export function collectReferencedFootnotesForExport(
  document: EditorDocument,
): ReferencedFootnote[] {
  const items = document.footnotes?.items;
  if (!items) return [];

  const seen = new Map<string, ReferencedFootnote>();
  const allocateDocxId = createSourceAwareNoteDocxIdAllocator(items);
  for (const { run } of iterateFootnoteReferenceRuns(document)) {
    const ref = getRunFootnoteReference(run);
    if (!ref || seen.has(ref.footnoteId)) continue;
    const footnote = items[ref.footnoteId];
    if (!footnote) continue;
    seen.set(ref.footnoteId, {
      footnoteId: ref.footnoteId,
      docxId: allocateDocxId(footnote),
      footnote,
      ...(ref.customMark ? { customMark: ref.customMark } : {}),
    });
  }
  return Array.from(seen.values());
}

export function buildFootnoteIdMap(
  referenced: ReferencedFootnote[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const entry of referenced) map.set(entry.footnoteId, entry.docxId);
  return map;
}

function paragraphStartsWithText(
  paragraph: EditorParagraphNode,
  text: string,
): boolean {
  const joined = paragraph.runs.map((run) => run.text).join("");
  return joined.startsWith(text);
}

function withInjectedFootnoteRef(
  blocks: EditorBlockNode[],
  customMark?: string,
): EditorBlockNode[] {
  if (customMark) {
    if (
      blocks[0]?.type === "paragraph" &&
      paragraphStartsWithText(blocks[0], customMark)
    ) {
      return blocks;
    }
    if (blocks.length === 0) {
      return [createEmptyFootnoteBodyParagraph(true, customMark)];
    }
    const [first, ...rest] = blocks;
    if (first.type !== "paragraph") {
      return [
        createEmptyFootnoteBodyParagraph(true, customMark),
        first,
        ...rest,
      ];
    }
    return [prependFootnoteRefMarker(first, customMark), ...rest];
  }
  if (blocks.length === 0) return [createEmptyFootnoteBodyParagraph()];
  const [first, ...rest] = blocks;
  if (first.type !== "paragraph") {
    return [createEmptyFootnoteBodyParagraph(true), first, ...rest];
  }
  return [prependFootnoteRefMarker(first), ...rest];
}

function createEmptyFootnoteBodyParagraph(
  withMarker = true,
  customMark?: string,
): EditorParagraphNode {
  return {
    id: "synthetic:footnote-body-empty",
    type: "paragraph",
    runs: [
      ...(withMarker ? [makeFootnoteRefMarkerRun(customMark)] : []),
      { id: "synthetic:footnote-body-empty-text", text: "", kind: "text" },
    ],
    style: { styleId: "FootnoteText" },
  };
}

function prependFootnoteRefMarker(
  paragraph: EditorParagraphNode,
  customMark?: string,
): EditorParagraphNode {
  return {
    ...paragraph,
    runs: [makeFootnoteRefMarkerRun(customMark), ...paragraph.runs],
    style: paragraph.style?.styleId
      ? paragraph.style
      : { ...(paragraph.style ?? {}), styleId: "FootnoteText" },
  };
}

function makeFootnoteRefMarkerRun(
  customMark?: string,
): EditorParagraphNode["runs"][number] {
  if (customMark) {
    return {
      id: "synthetic:footnoteRefCustom",
      text: customMark,
      kind: "text",
      styles: { styleId: "FootnoteReference", superscript: true },
    };
  }
  return {
    id: "synthetic:footnoteRef",
    text: "",
    kind: "text",
    styles: { styleId: "FootnoteReference", superscript: true },
    __isFootnoteRefMarker: true,
  } as EditorParagraphNode["runs"][number] & { __isFootnoteRefMarker: true };
}

function freeSpecialNoticeId(referenced: ReferencedFootnote[]): number {
  const used = new Set(referenced.map((entry) => entry.docxId));
  if (!used.has(1)) return 1;
  let id = 2;
  while (used.has(id)) id += 1;
  return id;
}

function serializeSpecialEntry(
  kind: "footnote",
  type: "separator" | "continuationSeparator" | "continuationNotice",
  id: number,
  blocks: EditorBlockNode[] | undefined,
  context: DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  defaultMarker?: "separator" | "continuationSeparator",
): string {
  const inner =
    blocks && blocks.length > 0
      ? serializeBlocksXml(blocks, context, styles)
      : `<w:p><w:r><w:${defaultMarker ?? "separator"}/></w:r></w:p>`;
  return `<w:${kind} w:type="${type}" w:id="${id}">${inner}</w:${kind}>`;
}

export interface FootnotesPartResult {
  xml: string;
  partContext: DocContext;
}

export function buildFootnotesXml(
  _document: EditorDocument,
  referenced: ReferencedFootnote[],
  _numberingContext: NumberingContext,
  _state: ExportBuildState,
  buildContext: (blocks: EditorBlockNode[]) => DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  footnoteIdMap: Map<string, number>,
): FootnotesPartResult {
  const footnoteStories = referenced.map((entry) =>
    withInjectedFootnoteRef(entry.footnote.blocks, entry.customMark),
  );
  const specialStories = [
    _document.footnotes?.separator,
    _document.footnotes?.continuationSeparator,
    _document.footnotes?.continuationNotice,
  ].filter((blocks): blocks is EditorBlockNode[] => Boolean(blocks?.length));
  const allBlocks = [...footnoteStories.flat(), ...specialStories.flat()];
  const partContext = buildContext(allBlocks);
  partContext.footnoteIdMap = footnoteIdMap;

  const notice = _document.footnotes?.continuationNotice;
  const noticeId = notice?.length ? freeSpecialNoticeId(referenced) : 1;
  const specials =
    serializeSpecialEntry(
      "footnote",
      "separator",
      -1,
      _document.footnotes?.separator,
      partContext,
      styles,
      "separator",
    ) +
    serializeSpecialEntry(
      "footnote",
      "continuationSeparator",
      0,
      _document.footnotes?.continuationSeparator,
      partContext,
      styles,
      "continuationSeparator",
    ) +
    (notice?.length
      ? serializeSpecialEntry(
          "footnote",
          "continuationNotice",
          noticeId,
          notice,
          partContext,
          styles,
        )
      : "");

  const footnoteEntries = referenced
    .map((entry, index): string => {
      const innerXml = serializeBlocksXml(
        footnoteStories[index]!,
        partContext,
        styles,
      );
      return `<w:footnote w:id="${entry.docxId}">${innerXml}</w:footnote>`;
    })
    .join("");

  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:footnotes xmlns:w="${WORD_NS}" xmlns:w14="${WORD14_NS}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="${OFFICE_REL_NS}">` +
    `${specials}${footnoteEntries}</w:footnotes>`;

  return { xml, partContext };
}

export function hasReferencedFootnotes(document: EditorDocument): boolean {
  if (!document.footnotes?.items) return false;
  for (const { run } of iterateFootnoteReferenceRuns(document)) {
    const ref = getRunFootnoteReference(run);
    if (ref && document.footnotes.items[ref.footnoteId]) return true;
  }
  return false;
}

export type { DocContext, NumberingContext, ExportBuildState };
