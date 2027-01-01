import { XMLSerializer, type Element as XmlElement } from "@xmldom/xmldom";
import type { EditorRevision, EditorRunBase } from "@/core/model.js";
import { getAttributeValue } from "../xmlHelpers.js";
import type {
  ImportedBookmarkMarker,
  ImportedCommentMarker,
  ImportedPermissionMarker,
} from "./types.js";

/**
 * Parse a `w:bookmarkStart` / `w:bookmarkEnd` element into a transient marker.
 * Returns `undefined` when the element has no usable `w:id`.
 */
export function parseBookmarkMarker(
  element: XmlElement,
): ImportedBookmarkMarker | undefined {
  const docxId = getAttributeValue(element, "id");
  if (!docxId) {
    return undefined;
  }
  if (element.localName === "bookmarkEnd") {
    return { kind: "end", docxId };
  }
  const name = getAttributeValue(element, "name") ?? undefined;
  const colFirstRaw = getAttributeValue(element, "colFirst");
  const colLastRaw = getAttributeValue(element, "colLast");
  const colFirst =
    colFirstRaw !== null ? Number.parseInt(colFirstRaw, 10) : undefined;
  const colLast =
    colLastRaw !== null ? Number.parseInt(colLastRaw, 10) : undefined;
  return {
    kind: "start",
    docxId,
    ...(name !== undefined ? { name } : {}),
    ...(colFirst !== undefined && !Number.isNaN(colFirst) ? { colFirst } : {}),
    ...(colLast !== undefined && !Number.isNaN(colLast) ? { colLast } : {}),
  };
}

/**
 * Parse a `w:permStart` / `w:permEnd` element into a transient marker.
 * Returns `undefined` when the element has no usable `w:id`, or when a start
 * carries neither an editing group nor a named editor.
 */
export function parsePermissionMarker(
  element: XmlElement,
): ImportedPermissionMarker | undefined {
  const docxId = getAttributeValue(element, "id")?.trim();
  if (!docxId) {
    return undefined;
  }
  if (element.localName === "permEnd") {
    return { kind: "end", docxId };
  }
  const editorGroup = getAttributeValue(element, "edGrp")?.trim() || undefined;
  const editor = getAttributeValue(element, "ed")?.trim() || undefined;
  if (!editorGroup && !editor) {
    return undefined;
  }
  const colFirstRaw = getAttributeValue(element, "colFirst");
  const colLastRaw = getAttributeValue(element, "colLast");
  const colFirst =
    colFirstRaw !== null ? Number.parseInt(colFirstRaw, 10) : undefined;
  const colLast =
    colLastRaw !== null ? Number.parseInt(colLastRaw, 10) : undefined;
  return {
    kind: "start",
    docxId,
    ...(editorGroup !== undefined ? { editorGroup } : {}),
    ...(editor !== undefined ? { editor } : {}),
    ...(colFirst !== undefined && !Number.isNaN(colFirst) ? { colFirst } : {}),
    ...(colLast !== undefined && !Number.isNaN(colLast) ? { colLast } : {}),
  };
}

/**
 * Parse a `w:commentRangeStart` / `w:commentRangeEnd` element into a transient
 * marker. Returns `undefined` when the element has no usable `w:id`.
 */
export function parseCommentMarker(
  element: XmlElement,
): ImportedCommentMarker | undefined {
  const docxId = getAttributeValue(element, "id");
  if (!docxId) {
    return undefined;
  }
  return {
    kind: element.localName === "commentRangeEnd" ? "end" : "start",
    docxId,
  };
}

function fallbackRevisionId(element: XmlElement): string {
  const xml = new XMLSerializer().serializeToString(element);
  let hash = 2166136261;
  for (let index = 0; index < xml.length; index += 1) {
    hash ^= xml.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `revision:${hash >>> 0}`;
}

export function parseRevisionContainer(
  element: XmlElement,
): EditorRevision | undefined {
  const kind = element.localName;
  if (
    kind !== "ins" &&
    kind !== "del" &&
    kind !== "moveFrom" &&
    kind !== "moveTo"
  ) {
    return undefined;
  }

  const rawDate = getAttributeValue(element, "date");
  const parsedDate = rawDate ? Date.parse(rawDate) : Number.NaN;
  const isDeletion = kind === "del" || kind === "moveFrom";
  return {
    id: getAttributeValue(element, "id") ?? fallbackRevisionId(element),
    type: isDeletion ? "delete" : "insert",
    author: getAttributeValue(element, "author") ?? "Unknown",
    date: Number.isFinite(parsedDate) ? parsedDate : 0,
    ...(kind === "moveFrom"
      ? { move: "from" as const }
      : kind === "moveTo"
        ? { move: "to" as const }
        : {}),
  };
}

export function parseMoveRangeMarker(
  element: XmlElement,
): EditorRunBase["revisionRangeMarker"] | undefined {
  const match = /^move(From|To)Range(Start|End)$/.exec(element.localName ?? "");
  if (!match) return undefined;

  const move = match[1] === "From" ? "from" : "to";
  const edge = match[2] === "Start" ? "start" : "end";
  const rawDate = getAttributeValue(element, "date");
  const parsedDate = rawDate ? Date.parse(rawDate) : Number.NaN;
  const colFirstRaw = getAttributeValue(element, "colFirst");
  const colLastRaw = getAttributeValue(element, "colLast");
  const columnFirst =
    colFirstRaw !== null ? Number.parseInt(colFirstRaw, 10) : Number.NaN;
  const columnLast =
    colLastRaw !== null ? Number.parseInt(colLastRaw, 10) : Number.NaN;
  const name = getAttributeValue(element, "name") ?? undefined;
  const author = getAttributeValue(element, "author") ?? undefined;
  const displacedByCustomXml =
    getAttributeValue(element, "displacedByCustomXml") ?? undefined;

  return {
    move,
    edge,
    id: getAttributeValue(element, "id") ?? fallbackRevisionId(element),
    ...(name !== undefined ? { name } : {}),
    ...(author !== undefined ? { author } : {}),
    ...(Number.isFinite(parsedDate) ? { date: parsedDate } : {}),
    ...(Number.isFinite(columnFirst) ? { columnFirst } : {}),
    ...(Number.isFinite(columnLast) ? { columnLast } : {}),
    ...(displacedByCustomXml !== undefined ? { displacedByCustomXml } : {}),
  };
}
