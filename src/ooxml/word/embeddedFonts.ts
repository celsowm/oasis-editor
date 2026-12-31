import type { EditorFontInfo } from "@/core/model.js";
import { decodeBase64Bytes } from "./nativeChartWorkbookEncoding.js";
import { WoffDecoder } from "@/text/fonts/decoders/WoffDecoder.js";
import { Woff2Decoder } from "@/text/fonts/decoders/Woff2Decoder.js";

export const embeddedFontTags = [
  ["regular", "embedRegular"],
  ["bold", "embedBold"],
  ["italic", "embedItalic"],
  ["bolditalic", "embedBoldItalic"],
] as const;

type EmbeddedFace = NonNullable<
  NonNullable<EditorFontInfo["embedded"]>["faces"]["regular"]
>;

export type EmbeddedFontFormat = "ttf" | "otf" | "woff" | "woff2";

const woffDecoder = new WoffDecoder();
const woff2Decoder = new Woff2Decoder();

/** Container format of an unobfuscated embedded font part. */
export function embeddedFontFormat(
  bytes: Uint8Array,
): EmbeddedFontFormat | undefined {
  if (bytes.length < 4) return undefined;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0);
  if (magic === 0x00010000 || magic === 0x74727565) return "ttf";
  if (magic === 0x4f54544f) return "otf";
  if (magic === 0x774f4646) return "woff";
  if (magic === 0x774f4632) return "woff2";
  return undefined;
}

/** Convert the DOCX font part into an sfnt for measurement, canvas and PDF. */
export function readEmbeddedFont(face: EmbeddedFace): Uint8Array | undefined {
  const bytes = decodeBase64Bytes(face.data);
  if (!bytes || bytes.length < 32) return;
  const key = face.fontKey?.replace(/[{}-]/g, "");
  if (key && !/^[0-9a-f]{32}$/i.test(key)) return;
  if (key) {
    for (let i = 0; i < 32; i++) {
      const offset = (15 - (i % 16)) * 2;
      bytes[i] = bytes[i]! ^ Number.parseInt(key.slice(offset, offset + 2), 16);
    }
  }
  const format = embeddedFontFormat(bytes);
  if (!format) return;
  let sfnt = bytes;
  try {
    if (format === "woff") sfnt = woffDecoder.decodeSync(bytes);
    else if (format === "woff2") sfnt = woff2Decoder.decodeSync(bytes);
  } catch {
    return;
  }
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const magic = view.getUint32(0);
  if (magic !== 0x00010000 && magic !== 0x4f54544f) return;
  return sfnt;
}
