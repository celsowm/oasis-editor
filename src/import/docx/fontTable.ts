import type JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";
import {
  parseOpcRelationships,
  resolveOpcRelationships,
} from "@/ooxml/opc/packageXml.js";
import {
  embeddedFontFormat,
  embeddedFontTags,
  readEmbeddedFont,
} from "@/ooxml/word/embeddedFonts.js";
import type { EditorFontInfo } from "@/core/model.js";
import {
  WORD_NS,
  OFFICE_REL_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getAttributeValue,
} from "./xmlHelpers.js";

/**
 * Parse `word/fontTable.xml` into the document's font declarations. Each
 * `<w:font w:name="…">` carries substitution metadata (alternative name, family,
 * pitch, charset, PANOSE, and the Unicode/codepage signature).
 *
 * Returns `undefined` when there is no usable font table so the document field
 * stays absent (and export skips the part).
 */
export function parseFontTable(
  xml: string | null,
): EditorFontInfo[] | undefined {
  if (!xml) {
    return undefined;
  }
  const root = new DOMParser().parseFromString(xml, "application/xml");
  const fontsEl = root.getElementsByTagNameNS(WORD_NS, "fonts")[0];
  if (!fontsEl) {
    return undefined;
  }

  const fonts: EditorFontInfo[] = [];
  for (const fontEl of getChildrenByTagNameNS(fontsEl, WORD_NS, "font")) {
    const name = getAttributeValue(fontEl, "name");
    if (!name) {
      continue;
    }
    const info: EditorFontInfo = { name };

    const altName = getAttributeValue(
      getFirstChildByTagNameNS(fontEl, WORD_NS, "altName"),
      "val",
    );
    if (altName) info.altName = altName;

    const family = getAttributeValue(
      getFirstChildByTagNameNS(fontEl, WORD_NS, "family"),
      "val",
    );
    if (family) info.family = family;
    const pitch = getAttributeValue(
      getFirstChildByTagNameNS(fontEl, WORD_NS, "pitch"),
      "val",
    );
    if (pitch) info.pitch = pitch;

    const charset = getAttributeValue(
      getFirstChildByTagNameNS(fontEl, WORD_NS, "charset"),
      "val",
    );
    if (charset) info.charset = charset;

    const panose1 = getAttributeValue(
      getFirstChildByTagNameNS(fontEl, WORD_NS, "panose1"),
      "val",
    );
    if (panose1) info.panose1 = panose1;

    const sigEl = getFirstChildByTagNameNS(fontEl, WORD_NS, "sig");
    if (sigEl) {
      const sig: Record<string, string> = {};
      for (let i = 0; i < sigEl.attributes.length; i += 1) {
        const attr = sigEl.attributes[i]!;
        // Strip the `w:` prefix; export re-adds it.
        sig[attr.localName ?? attr.name] = attr.value;
      }
      if (Object.keys(sig).length > 0) info.sig = sig;
    }

    fonts.push(info);
  }

  return fonts.length > 0 ? fonts : undefined;
}

export async function loadEmbeddedFonts(
  zip: JSZip,
  xml: string | null,
  fonts: EditorFontInfo[],
): Promise<Map<string, string>> {
  const aliases = new Map<string, string>();
  if (!xml || !xml.includes("embed")) return aliases;
  const rels = resolveOpcRelationships(
    "word/fontTable.xml",
    parseOpcRelationships(
      await zip.file("word/_rels/fontTable.xml.rels")?.async("string"),
    ),
  );
  const targets = new Map(
    rels
      .filter((rel) => rel.type.endsWith("/font"))
      .map((rel) => [rel.id, rel.resolvedTarget]),
  );
  const root = new DOMParser().parseFromString(xml, "application/xml");
  const table = root.getElementsByTagNameNS(WORD_NS, "fonts")[0];
  if (!table) return aliases;
  let index = 0;
  for (const element of getChildrenByTagNameNS(table, WORD_NS, "font")) {
    const name = getAttributeValue(element, "name");
    if (!name) continue;
    const font = fonts[index++]!;
    for (const [style, tag] of embeddedFontTags) {
      const face = getFirstChildByTagNameNS(element, WORD_NS, tag);
      if (!face) continue;
      const path = targets.get(face.getAttributeNS(OFFICE_REL_NS, "id") ?? "");
      const part = path && zip.file(path);
      if (!part) continue;
      const data = await part.async("base64");
      const fontKey = getAttributeValue(face, "fontKey") ?? undefined;
      const format = fontKey
        ? undefined
        : embeddedFontFormat(await part.async("uint8array"));
      const source = {
        data,
        ...(fontKey ? { fontKey } : {}),
        ...(getAttributeValue(face, "subsetted")
          ? { subsetted: getAttributeValue(face, "subsetted") ?? undefined }
          : {}),
        ...(format ? { format } : {}),
      };
      if (!readEmbeddedFont(source)) continue;
      font.embedded ??= {
        alias: "OasisDocx" + crypto.randomUUID().replaceAll("-", ""),
        faces: {},
      };
      font.embedded.faces[style] = source;
      aliases.set(name.toLowerCase(), font.embedded.alias);
    }
  }
  return aliases;
}
