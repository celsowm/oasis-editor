import type JSZip from "jszip";
import type { Element as XmlElement } from "@xmldom/xmldom";
import type { EditorBlockNode } from "@/core/model.js";
import { createEditorParagraph } from "@/core/editorState.js";
import {
  parseOpcContentTypes,
  resolveOpcRelationshipTarget,
} from "@/ooxml/opc/packageXml.js";
import { collectBlocks } from "@/import/html/importHtmlToEditorDocument.js";
import { decodeHtml } from "@/import/html/htmlImporter.js";
import type { AssetRegistry } from "./assetRegistry.js";
import { readRtfChunk } from "./rtfChunk.js";
import { readMhtmlChunk } from "./mhtmlChunk.js";
import { readNestedDocxChunk } from "./nestedDocxChunk.js";
import { applyHtmlChunkStyles } from "./htmlChunkStyles.js";
import { imageMimeFromPath } from "@/utils/imageFormats.js";
import {
  getFirstChildByTagNameNS,
  OFFICE_REL_NS,
  parseOnOffProperty,
  WORD_NS,
} from "./xmlHelpers.js";

// Only needed until the source package is attached, before the worker sends
// the document to the UI. The package stores the serializable baseline.
export const importedBodyChunks = new WeakMap<EditorBlockNode, string>();

function detectBomlessUtf16(
  bytes: Uint8Array,
): "utf-16le" | "utf-16be" | undefined {
  const sample = Math.min(bytes.length - (bytes.length % 2), 512);
  if (sample < 4) return undefined;
  let evenNulls = 0;
  let oddNulls = 0;
  for (let index = 0; index < sample; index += 2) {
    if (bytes[index] === 0) evenNulls += 1;
    if (bytes[index + 1] === 0) oddNulls += 1;
  }
  const pairs = sample / 2;
  if (oddNulls / pairs > 0.3 && evenNulls / pairs < 0.1) return "utf-16le";
  if (evenNulls / pairs > 0.3 && oddNulls / pairs < 0.1) return "utf-16be";
  return undefined;
}

function decodePlainText(buffer: ArrayBuffer, contentType: string): string {
  const bytes = new Uint8Array(buffer);
  let encoding: string | undefined;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    encoding = "utf-8";
  } else if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    encoding = "utf-16le";
  } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    encoding = "utf-16be";
  } else {
    encoding = contentType
      .match(/(?:^|;)\s*charset\s*=\s*(?:"([^"]+)"|([^;\s]+))/i)
      ?.slice(1)
      .find(Boolean);
    encoding ??= detectBomlessUtf16(bytes);
  }
  if (encoding) {
    try {
      return new TextDecoder(encoding).decode(bytes);
    } catch {
      // Unknown declared charset falls through to UTF-8 validation below.
    }
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

interface ChunkPartContext {
  zip: JSZip;
  chunkPath: string;
}

function chunkCandidatePaths(chunkPath: string, reference: string): string[] {
  const trimmed = reference.trim();
  if (
    !trimmed ||
    /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ||
    trimmed.startsWith("//")
  ) {
    return [];
  }
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // Keep the raw reference when percent-encoding is malformed.
  }
  const withoutFragment = decoded.split("#")[0]!.split("?")[0]!;
  const candidates = new Set<string>();
  for (const base of [chunkPath, "word/document.xml", null]) {
    const resolved = resolveOpcRelationshipTarget(base, withoutFragment);
    if (resolved) candidates.add(resolved);
  }
  return [...candidates];
}

async function readLocalChunkText(
  reference: string,
  chunk: ChunkPartContext,
): Promise<string | undefined> {
  for (const candidate of chunkCandidatePaths(chunk.chunkPath, reference)) {
    const file = chunk.zip.file(candidate);
    if (!file) continue;
    const text = await file.async("string");
    if (text) return text;
  }
  return undefined;
}

async function resolveLocalChunkImage(
  reference: string,
  chunk: ChunkPartContext,
): Promise<string | undefined> {
  for (const candidate of chunkCandidatePaths(chunk.chunkPath, reference)) {
    const file = chunk.zip.file(candidate);
    if (!file) continue;
    const base64 = await file.async("base64");
    if (!base64) continue;
    const mime = imageMimeFromPath(candidate) ?? "image/png";
    return `data:${mime};base64,${base64}`;
  }
  return undefined;
}

async function htmlBlocks(
  html: string,
  images?: Map<string, string>,
  base?: string,
  chunk?: ChunkPartContext,
): Promise<EditorBlockNode[]> {
  // DOCX imports normally run in a worker, where the browser DOM is absent.
  const parser =
    typeof DOMParser !== "undefined"
      ? new DOMParser()
      : new (await import("linkedom/worker")).DOMParser();
  const parsed = parser.parseFromString(
    /<body[\s>]/i.test(html) ? html : `<html><body>${html}</body></html>`,
    "text/html",
  );
  const extraCss: string[] = [];
  if (chunk) {
    for (const link of parsed.querySelectorAll("link[href]")) {
      const rel = (link.getAttribute("rel") ?? "").toLowerCase();
      if (!rel.split(/\s+/).includes("stylesheet")) continue;
      const href = link.getAttribute("href");
      if (!href) continue;
      const css = await readLocalChunkText(href, chunk);
      if (css) extraCss.push(css);
    }
  }
  applyHtmlChunkStyles(parsed as unknown as ParentNode, extraCss);
  if (parsed.body) {
    for (const image of parsed.body.querySelectorAll("img[src]")) {
      const src = image.getAttribute("src")!;
      let url = images?.get(src);
      if (!url && base && images) {
        try {
          url = images.get(new URL(src, base).href);
        } catch {
          url = undefined;
        }
      }
      if (!url && chunk) {
        url = await resolveLocalChunkImage(src, chunk);
      }
      if (url) image.setAttribute("src", url);
    }
  }
  return parsed.body ? collectBlocks(parsed.body) : [];
}

export const MAX_ALTERNATIVE_CHUNKS = 256;

export async function readAlternativeChunk(
  element: XmlElement,
  zip: JSZip,
  relationships: Map<string, string>,
  assets: AssetRegistry,
): Promise<EditorBlockNode[]> {
  if ((assets.chunkCount ?? 0) >= MAX_ALTERNATIVE_CHUNKS) return [];
  const target = relationships.get(
    element.getAttributeNS(OFFICE_REL_NS, "id") ?? "",
  );
  if (!target || /^[a-z][a-z0-9+.-]*:|^\/\//i.test(target)) return [];
  const path = resolveOpcRelationshipTarget("word/document.xml", target);
  if (!path) return [];
  const part = zip.file(path);
  if (!part) return [];
  assets.chunkCount = (assets.chunkCount ?? 0) + 1;
  const types = parseOpcContentTypes(
    await zip.file("[Content_Types].xml")?.async("string"),
  );
  const extension = path.split(".").at(-1)?.toLowerCase() ?? "";
  const type = (
    types.overrides[path] ??
    types.defaults[extension] ??
    ""
  ).toLowerCase();
  try {
    if (type.includes("rtf") || extension === "rtf") {
      return readRtfChunk(await part.async("arraybuffer"));
    }
    if (
      type.startsWith("message/rfc822") ||
      type.startsWith("multipart/related") ||
      type.includes("mhtml") ||
      ["mht", "mhtml"].includes(extension)
    ) {
      const archive = await readMhtmlChunk(await part.async("arraybuffer"));
      return await htmlBlocks(archive.html, archive.images, archive.base);
    }
    if (type.includes("wordprocessingml.document") || extension === "docx") {
      const properties = getFirstChildByTagNameNS(
        element,
        WORD_NS,
        "altChunkPr",
      );
      return await readNestedDocxChunk(
        await part.async("arraybuffer"),
        assets,
        properties
          ? parseOnOffProperty(properties, "matchSrc") === true
          : false,
      );
    }
    if (type.includes("html") || ["html", "htm", "xhtml"].includes(extension)) {
      return await htmlBlocks(
        decodeHtml(await part.async("arraybuffer")),
        undefined,
        undefined,
        { zip, chunkPath: path },
      );
    }
    if (type.startsWith("text/plain") || extension === "txt") {
      const text = decodePlainText(await part.async("arraybuffer"), type);
      return text.split(/\r\n?|\n/).map((line) => createEditorParagraph(line));
    }
  } catch {
    // A malformed optional part must not prevent importing the surrounding story.
    return [];
  }
  return [];
}
