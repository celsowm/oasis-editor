import type { AddPdfObject } from "./pdfTypes.js";

// Predefined PDF fonts and Unicode CMaps. Readers supply the glyph outlines.
const fonts = {
  OasisGB: {
    name: "STSong-Light",
    map: "UniGB-UTF16-H",
    ordering: "GB1",
    supplement: 5,
  },
  OasisCNS: {
    name: "MSung-Light",
    map: "UniCNS-UTF16-H",
    ordering: "CNS1",
    supplement: 7,
  },
  OasisJIS: {
    name: "HeiseiMin-W3",
    map: "UniJIS-UTF16-H",
    ordering: "Japan1",
    supplement: 7,
  },
  OasisKS: {
    name: "HYSMyeongJo-Medium",
    map: "UniKS-UTF16-H",
    ordering: "Korea1",
    supplement: 1,
  },
};

export type CjkFontName = keyof typeof fonts;

export function isCjkCharacter(char: string): boolean {
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\u3000-\u303f\uff01-\uff60]/u.test(
    char,
  );
}

export function selectCjkFont(char: string, language?: string): CjkFontName {
  if (
    /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(char) ||
    /^ja\b/i.test(language ?? "")
  )
    return "OasisJIS";
  if (/\p{Script=Hangul}/u.test(char) || /^ko\b/i.test(language ?? ""))
    return "OasisKS";
  if (
    /\p{Script=Bopomofo}/u.test(char) ||
    /^zh-(Hant|TW|HK|MO)\b/i.test(language ?? "")
  )
    return "OasisCNS";
  return "OasisGB";
}

export function addCjkFont(name: CjkFontName, addObject: AddPdfObject): number {
  const font = fonts[name];
  const descriptor = addObject(
    `<< /Type /FontDescriptor /FontName /${font.name} /Flags 6 /FontBBox [-200 -300 1200 1100] /ItalicAngle 0 /Ascent 880 /Descent -120 /CapHeight 700 /StemV 80 >>`,
  );
  const descendant = addObject(
    `<< /Type /Font /Subtype /CIDFontType0 /BaseFont /${font.name} /CIDSystemInfo << /Registry (Adobe) /Ordering (${font.ordering}) /Supplement ${font.supplement} >> /FontDescriptor ${descriptor} 0 R /DW 1000 >>`,
  );
  return addObject(
    `<< /Type /Font /Subtype /Type0 /BaseFont /${font.name}-${font.map} /Encoding /${font.map} /DescendantFonts [${descendant} 0 R] >>`,
  );
}
