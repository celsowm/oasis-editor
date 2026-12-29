import type { EditorFontInfo } from "@/core/model.js";
import { decodeBase64Bytes } from "./nativeChartWorkbookEncoding.js";

export const embeddedFontTags = [
  ["regular", "embedRegular"],
  ["bold", "embedBold"],
  ["italic", "embedItalic"],
  ["bolditalic", "embedBoldItalic"],
] as const;

type EmbeddedFace = NonNullable<
  NonNullable<EditorFontInfo["embedded"]>["faces"]["regular"]
>;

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
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== 0x00010000 && view.getUint32(0) !== 0x4f54544f)
    return;
  return bytes;
}
