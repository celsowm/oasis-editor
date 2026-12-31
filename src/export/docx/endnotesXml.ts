import type {
  EditorBlockNode,
  EditorDocument,
  EditorEndnote,
  EditorNamedStyle,
  EditorParagraphNode,
} from "@/core/model.js";
import { getRunEndnoteReference } from "@/core/model.js";
import { iterateEndnoteReferenceRuns } from "@/core/endnotes.js";
import type {
  DocContext,
  ExportBuildState,
  NumberingContext,
} from "./docxTypes.js";
import { createSourceAwareNoteDocxIdAllocator } from "./noteDocxIds.js";
import { serializeBlocksXml } from "./textXml.js";
import { OFFICE_REL_NS, WORD14_NS, WORD_NS } from "./xmlUtils.js";

export interface ReferencedEndnote {
  endnoteId: string;
  docxId: number;
  endnote: EditorEndnote;
  customMark?: string;
}

/**
 * Walks the document in reading order and returns one entry per distinct
 * referenced endnote. Imported positive `w:id` values are retained when
 * unique; new/conflicting notes are allocated above every imported id.
 */
export function collectReferencedEndnotesForExport(
  document: EditorDocument,
): ReferencedEndnote[] {
  const items = document.endnotes?.items;
  if (!items) return [];

  const seen = new Map<string, ReferencedEndnote>();
  const allocateDocxId = createSourceAwareNoteDocxIdAllocator(items);
  for (const { run } of iterateEndnoteReferenceRuns(document)) {
    const ref = getRunEndnoteReference(run);
    if (!ref || seen.has(ref.endnoteId)) continue;
    const endnote = items[ref.endnoteId];
    if (!endnote) continue;
    seen.set(ref.endnoteId, {
      endnoteId: ref.endnoteId,
      docxId: allocateDocxId(endnote),
      endnote,
      ...(ref.customMark ? { customMark: ref.customMark } : {}),
    });
  }
  return Array.from(seen.values());
}

export function buildEndnoteIdMap(
  referenced: ReferencedEndnote[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const entry of referenced) map.set(entry.endnoteId, entry.docxId);
  return map;
}

function paragraphStartsWithText(
  paragraph: EditorParagraphNode,
  text: string,
): boolean {
  const joined = paragraph.runs.map((run) => run.text).join("");
  return joined.startsWith(text);
}

function withInjectedEndnoteRef(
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
      return [createEmptyEndnoteBodyParagraph(true, customMark)];
    }
    const [first, ...rest] = blocks;
    if (first.type !== "paragraph") {
      return [
        createEmptyEndnoteBodyParagraph(true, customMark),
        first,
        ...rest,
      ];
    }
    return [prependEndnoteRefMarker(first, customMark), ...rest];
  }
  if (blocks.length === 0) return [createEmptyEndnoteBodyParagraph()];
  const [first, ...rest] = blocks;
  if (first.type !== "paragraph") {
    return [createEmptyEndnoteBodyParagraph(true), first, ...rest];
  }
  return [prependEndnoteRefMarker(first), ...rest];
}

function createEmptyEndnoteBodyParagraph(
  withMarker = true,
  customMark?: string,
): EditorParagraphNode {
  return {
    id: "synthetic:endnote-body-empty",
    type: "paragraph",
    runs: [
      ...(withMarker ? [makeEndnoteRefMarkerRun(customMark)] : []),
      { id: "synthetic:endnote-body-empty-text", text: "", kind: "text" },
    ],
    style: { styleId: "EndnoteText" },
  };
}

function prependEndnoteRefMarker(
  paragraph: EditorParagraphNode,
  customMark?: string,
): EditorParagraphNode {
  return {
    ...paragraph,
    runs: [makeEndnoteRefMarkerRun(customMark), ...paragraph.runs],
    style: paragraph.style?.styleId
      ? paragraph.style
      : { ...(paragraph.style ?? {}), styleId: "EndnoteText" },
  };
}

function makeEndnoteRefMarkerRun(
  customMark?: string,
): EditorParagraphNode["runs"][number] {
  if (customMark) {
    return {
      id: "synthetic:endnoteRefCustom",
      text: customMark,
      kind: "text",
      styles: { styleId: "EndnoteReference", superscript: true },
    };
  }
  return {
    id: "synthetic:endnoteRef",
    text: "",
    kind: "text",
    styles: { styleId: "EndnoteReference", superscript: true },
    __isEndnoteRefMarker: true,
  } as EditorParagraphNode["runs"][number] & { __isEndnoteRefMarker: true };
}

function freeSpecialNoticeId(referenced: ReferencedEndnote[]): number {
  const used = new Set(referenced.map((entry) => entry.docxId));
  if (!used.has(1)) return 1;
  let id = 2;
  while (used.has(id)) id += 1;
  return id;
}

function serializeSpecialEntry(
  kind: "endnote",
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

export interface EndnotesPartResult {
  xml: string;
  partContext: DocContext;
}

export function buildEndnotesXml(
  _document: EditorDocument,
  referenced: ReferencedEndnote[],
  _numberingContext: NumberingContext,
  _state: ExportBuildState,
  buildContext: (blocks: EditorBlockNode[]) => DocContext,
  styles: Record<string, EditorNamedStyle> | undefined,
  endnoteIdMap: Map<string, number>,
): EndnotesPartResult {
  const endnoteStories = referenced.map((entry) =>
    withInjectedEndnoteRef(entry.endnote.blocks, entry.customMark),
  );
  const specialStories = [
    _document.endnotes?.separator,
    _document.endnotes?.continuationSeparator,
    _document.endnotes?.continuationNotice,
  ].filter((blocks): blocks is EditorBlockNode[] => Boolean(blocks?.length));
  const allBlocks = [...endnoteStories.flat(), ...specialStories.flat()];
  const partContext = buildContext(allBlocks);
  partContext.endnoteIdMap = endnoteIdMap;

  const notice = _document.endnotes?.continuationNotice;
  const noticeId = notice?.length ? freeSpecialNoticeId(referenced) : 1;
  const specials =
    serializeSpecialEntry(
      "endnote",
      "separator",
      -1,
      _document.endnotes?.separator,
      partContext,
      styles,
      "separator",
    ) +
    serializeSpecialEntry(
      "endnote",
      "continuationSeparator",
      0,
      _document.endnotes?.continuationSeparator,
      partContext,
      styles,
      "continuationSeparator",
    ) +
    (notice?.length
      ? serializeSpecialEntry(
          "endnote",
          "continuationNotice",
          noticeId,
          notice,
          partContext,
          styles,
        )
      : "");

  const endnoteEntries = referenced
    .map((entry, index): string => {
      const innerXml = serializeBlocksXml(
        endnoteStories[index]!,
        partContext,
        styles,
      );
      return `<w:endnote w:id="${entry.docxId}">${innerXml}</w:endnote>`;
    })
    .join("");

  const xml =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:endnotes xmlns:w="${WORD_NS}" xmlns:w14="${WORD14_NS}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="${OFFICE_REL_NS}">` +
    `${specials}${endnoteEntries}</w:endnotes>`;

  return { xml, partContext };
}

export function hasReferencedEndnotes(document: EditorDocument): boolean {
  if (!document.endnotes?.items) return false;
  for (const { run } of iterateEndnoteReferenceRuns(document)) {
    const ref = getRunEndnoteReference(run);
    if (ref && document.endnotes.items[ref.endnoteId]) return true;
  }
  return false;
}
