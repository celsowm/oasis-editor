/**
 * Modern comment metadata parts (people, durable ids and extensible entries).
 *
 * These parts carry identity/thread metadata that Word writes alongside
 * `comments.xml`. We preserve the original XML verbatim instead of inventing
 * identities: editing a comment never fabricates a durable id or person. The
 * source-backed exporter already keeps arbitrary parts, but the canonical
 * exporter needs these typed fields to avoid silently dropping them.
 */
import { DOMParser, type Element as XmlElement } from "@xmldom/xmldom";
import type { CommentMetadataParts } from "@/core/model/types/documentComments.js";
import { resolveOpcRelationshipTarget } from "../opc/packageXml.js";

export type { CommentMetadataParts } from "@/core/model/types/documentComments.js";

export const COMMENT_METADATA_PARTS = {
  people: {
    path: "word/people.xml",
    relationshipType:
      "http://schemas.microsoft.com/office/2011/relationships/people",
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.people+xml",
    relationshipId: "rIdPeople",
    namespace: "http://schemas.microsoft.com/office/word/2012/wordml",
    localName: "people",
  },
  commentsIds: {
    path: "word/commentsIds.xml",
    relationshipType:
      "http://schemas.microsoft.com/office/2016/09/relationships/commentsIds",
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsIds+xml",
    relationshipId: "rIdCommentsIds",
    namespace: "http://schemas.microsoft.com/office/word/2016/wordml/cid",
    localName: "commentsIds",
  },
  commentsExtensible: {
    path: "word/commentsExtensible.xml",
    relationshipType:
      "http://schemas.microsoft.com/office/2018/08/relationships/commentsExtensible",
    contentType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.commentsExtensible+xml",
    relationshipId: "rIdCommentsExtensible",
    namespace: "http://schemas.microsoft.com/office/word/2018/wordml/cex",
    localName: "commentsExtensible",
  },
} as const;

export type CommentMetadataKind = keyof typeof COMMENT_METADATA_PARTS;

const MAX_METADATA_PART_LENGTH = 1_000_000;

interface ReadPart {
  (path: string): Promise<string | null>;
}

/**
 * Discover modern comment parts through their exact relationship types from
 * `word/_rels/document.xml.rels`. Ambiguous (duplicate), external, unsafe,
 * oversized or wrong-root parts are ignored rather than trusted.
 */
export async function readCommentMetadataParts(
  relsXml: string | null | undefined,
  readPart: ReadPart,
): Promise<CommentMetadataParts | undefined> {
  if (!relsXml) {
    return undefined;
  }
  const relsDoc = new DOMParser().parseFromString(relsXml, "application/xml");
  const targets = new Map<CommentMetadataKind, string>();
  const seen = new Map<CommentMetadataKind, number>();

  for (const node of Array.from(relsDoc.documentElement?.childNodes ?? [])) {
    if (node.nodeType !== node.ELEMENT_NODE) {
      continue;
    }
    const rel = node as XmlElement;
    if (rel.localName !== "Relationship") {
      continue;
    }
    const type = rel.getAttribute("Type");
    const kind = (
      Object.keys(COMMENT_METADATA_PARTS) as CommentMetadataKind[]
    ).find((key) => COMMENT_METADATA_PARTS[key].relationshipType === type);
    if (!kind) {
      continue;
    }
    seen.set(kind, (seen.get(kind) ?? 0) + 1);
    if (rel.getAttribute("TargetMode") === "External") {
      continue;
    }
    const target = rel.getAttribute("Target");
    const resolved = target
      ? resolveOpcRelationshipTarget("word/document.xml", target)
      : null;
    if (resolved && !targets.has(kind)) {
      targets.set(kind, resolved);
    }
  }

  const result: CommentMetadataParts = {};
  for (const [kind, expected] of Object.entries(COMMENT_METADATA_PARTS) as [
    CommentMetadataKind,
    (typeof COMMENT_METADATA_PARTS)[CommentMetadataKind],
  ][]) {
    if (seen.get(kind) !== 1) {
      continue;
    }
    const xml = await readPart(targets.get(kind) ?? expected.path);
    if (!xml || xml.length > MAX_METADATA_PART_LENGTH) {
      continue;
    }
    const root = new DOMParser().parseFromString(xml, "application/xml")
      .documentElement as XmlElement | undefined;
    if (
      root?.namespaceURI !== expected.namespace ||
      root.localName !== expected.localName
    ) {
      continue;
    }
    result[kind] = xml;
  }
  return Object.keys(result).length > 0 ? result : undefined;
}
