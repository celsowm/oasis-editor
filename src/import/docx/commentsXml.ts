/**
 * Parses the comment *bodies* from `word/comments.xml` (and the resolved/"done"
 * flags from `word/commentsExtended.xml`) into a `docxId -> body` map. This is
 * the comment counterpart of `footnotes.ts`; the import driver joins these
 * bodies with the ranges resolved by `comments.ts`.
 *
 * Bodies are parsed through the same block/run pipeline as other stories when
 * the caller supplies `parseBlocks`, retaining formatting, tables, links and
 * images. `text` stays as the flat projection used by the existing UI.
 */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorBlockNode } from "@/core/model.js";
import { getCommentBlocksText } from "@/core/commentBodies.js";
import {
  WORD_NS,
  getChildrenByTagNameNS,
  getAttributeValue,
} from "./xmlHelpers.js";

const WORD15_NS = "http://schemas.microsoft.com/office/word/2012/wordml";
const WORD16DU_NS =
  "http://schemas.microsoft.com/office/word/2023/wordml/word16du";

export interface ParsedCommentBody {
  author: string;
  initials?: string;
  date?: number;
  /** `w16du:dateUtc` companion UTC timestamp (epoch ms). */
  dateUtc?: number;
  text: string;
  /** Rich body from the normal block parser, when available. */
  blocks?: EditorBlockNode[];
  resolved?: boolean;
  /** `w14:paraId` of the comment's (first) paragraph — links to commentsEx. */
  paraId?: string;
  /** Parent comment paragraph id from `w15:commentEx/@w15:paraIdParent`. */
  parentParaId?: string;
}

/** Parses a comment's `w:p`/`w:tbl` children with the shared story parser. */
export type ParseCommentBlocks = (
  container: XmlElement,
) => Promise<EditorBlockNode[]>;

/** Recursively collect text from `w:t` / `w:tab` / `w:br` descendants. */
function flattenCommentText(element: XmlElement): string {
  let out = "";
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const node = element.childNodes[index];
    if (node?.nodeType !== node.ELEMENT_NODE) {
      continue;
    }
    const child = node as XmlElement;
    if (child.namespaceURI === WORD_NS) {
      if (child.localName === "t") {
        out += child.textContent ?? "";
        continue;
      }
      if (child.localName === "tab") {
        out += "\t";
        continue;
      }
      if (child.localName === "br" || child.localName === "cr") {
        out += "\n";
        continue;
      }
    }
    out += flattenCommentText(child);
  }
  return out;
}

/** Parse `w:date` (ISO 8601) into an epoch ms timestamp, or undefined. */
function parseDate(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? undefined : ms;
}

/**
 * Parse `word/commentsExtended.xml` into a `w15:paraId -> done` map so the
 * resolved state can be folded onto the matching comment body.
 */
interface ParsedCommentExtended {
  resolved: boolean;
  parentParaId?: string;
}

function parseCommentsExtended(
  xml: string | null,
): Map<string, ParsedCommentExtended> {
  const extended = new Map<string, ParsedCommentExtended>();
  if (!xml) {
    return extended;
  }
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement;
  if (!root) {
    return extended;
  }
  for (const ex of getChildrenByTagNameNS(root, WORD15_NS, "commentEx")) {
    const paraId = ex.getAttributeNS(WORD15_NS, "paraId");
    if (!paraId) {
      continue;
    }
    const isDone = ex.getAttributeNS(WORD15_NS, "done");
    const parentParaId =
      ex.getAttributeNS(WORD15_NS, "paraIdParent") || undefined;
    extended.set(paraId, {
      resolved: isDone === "1" || isDone === "true",
      ...(parentParaId ? { parentParaId } : {}),
    });
  }
  return extended;
}

/**
 * Parse `word/comments.xml` (+ optional `word/commentsExtended.xml`) into a map
 * keyed by the DOCX `w:id` (string) of each comment.
 */
export async function parseCommentsXml(
  commentsXml: string | null,
  commentsExtendedXml: string | null,
  parseBlocks?: ParseCommentBlocks,
): Promise<Map<string, ParsedCommentBody>> {
  const byDocxId = new Map<string, ParsedCommentBody>();
  if (!commentsXml) {
    return byDocxId;
  }
  const doc = new DOMParser().parseFromString(commentsXml, "application/xml");
  const root = doc.documentElement;
  if (!root) {
    return byDocxId;
  }

  const extendedByParaId = parseCommentsExtended(commentsExtendedXml);

  for (const comment of getChildrenByTagNameNS(root, WORD_NS, "comment")) {
    const docxId = getAttributeValue(comment, "id");
    if (docxId === null) {
      continue;
    }
    const author = getAttributeValue(comment, "author") ?? "";
    const initials = getAttributeValue(comment, "initials") ?? undefined;
    const date = parseDate(getAttributeValue(comment, "date"));
    const dateUtc = parseDate(comment.getAttributeNS(WORD16DU_NS, "dateUtc"));
    const paragraphs = getChildrenByTagNameNS(comment, WORD_NS, "p");
    const parsedBlocks = parseBlocks ? await parseBlocks(comment) : undefined;
    const blocks =
      parsedBlocks && parsedBlocks.length > 0 ? parsedBlocks : undefined;
    const text = blocks
      ? getCommentBlocksText(blocks)
      : paragraphs
          .map((p): string => flattenCommentText(p))
          .join("\n")
          .trim();
    const paraId =
      paragraphs.length > 0
        ? (getAttributeValue(paragraphs[0]!, "paraId") ?? undefined)
        : undefined;
    const extended =
      paraId !== undefined ? extendedByParaId.get(paraId) : undefined;

    byDocxId.set(docxId, {
      author,
      ...(initials ? { initials } : {}),
      ...(date !== undefined ? { date } : {}),
      ...(dateUtc !== undefined ? { dateUtc } : {}),
      text,
      ...(blocks ? { blocks } : {}),
      ...(extended?.resolved ? { resolved: true } : {}),
      ...(paraId ? { paraId } : {}),
      ...(extended?.parentParaId
        ? { parentParaId: extended.parentParaId }
        : {}),
    });
  }

  return byDocxId;
}
