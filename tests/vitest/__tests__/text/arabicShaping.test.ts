import { describe, expect, it } from "vitest";
import type { ParsedFontProgram } from "@/text/fonts/core/types.js";
import { GsubTable } from "@/text/fonts/opentype/GsubTable.js";
import { OpenTypeLayouter } from "@/text/fonts/layout/OpenTypeLayouter.js";
import {
  arabicFormsForText,
  arabicJoiningType,
} from "@/text/fonts/opentype/arabicShaping.js";

class Writer {
  bytes: number[] = [];
  u16(value: number): void {
    this.bytes.push((value >> 8) & 0xff, value & 0xff);
  }
  tag(value: string): void {
    for (let index = 0; index < 4; index += 1) {
      this.bytes.push(value.charCodeAt(index) & 0xff);
    }
  }
  setU16(position: number, value: number): void {
    this.bytes[position] = (value >> 8) & 0xff;
    this.bytes[position + 1] = value & 0xff;
  }
}

const LETTERS = [0x0633, 0x0644, 0x0627, 0x0645]; // س ل ا م
const BASE = (cp: number): number => cp - 0x0600 + 10;
const FORM_OFFSET = {
  isol: 1000,
  init: 2000,
  medi: 3000,
  fina: 4000,
} as const;
type Form = keyof typeof FORM_OFFSET;

/** Minimal GSUB table with single-substitution lookups for Arabic joining forms. */
function buildArabicGsub(): Uint8Array {
  const w = new Writer();
  w.u16(1);
  w.u16(0);
  const scriptListOffsetPos = w.bytes.length;
  w.u16(0);
  const featureListOffsetPos = w.bytes.length;
  w.u16(0);
  const lookupListOffsetPos = w.bytes.length;
  w.u16(0);

  const scriptListStart = w.bytes.length;
  w.setU16(scriptListOffsetPos, scriptListStart);
  w.u16(1);
  w.tag("DFLT");
  const scriptRecordOffsetPos = w.bytes.length;
  w.u16(0);
  const scriptStart = w.bytes.length;
  w.setU16(scriptRecordOffsetPos, scriptStart - scriptListStart);
  w.u16(0);
  w.u16(0);
  const langSysStart = w.bytes.length;
  w.setU16(scriptStart, langSysStart - scriptStart);
  w.u16(0);
  w.u16(0xffff);
  w.u16(4);
  for (let index = 0; index < 4; index += 1) w.u16(index);

  const featureTags: Form[] = ["isol", "init", "medi", "fina"];
  const featureListStart = w.bytes.length;
  w.setU16(featureListOffsetPos, featureListStart);
  w.u16(featureTags.length);
  const featureRecordPositions: number[] = [];
  for (const tag of featureTags) {
    w.tag(tag);
    featureRecordPositions.push(w.bytes.length);
    w.u16(0);
  }
  featureTags.forEach((_, index) => {
    const featureStart = w.bytes.length;
    w.setU16(
      featureRecordPositions[index]!,
      featureStart - featureListStart,
    );
    w.u16(0);
    w.u16(1);
    w.u16(index);
  });

  const lookupListStart = w.bytes.length;
  w.setU16(lookupListOffsetPos, lookupListStart);
  w.u16(featureTags.length);
  const lookupRecordPositions: number[] = [];
  for (let index = 0; index < featureTags.length; index += 1) {
    lookupRecordPositions.push(w.bytes.length);
    w.u16(0);
  }
  featureTags.forEach((form, index) => {
    const lookupStart = w.bytes.length;
    w.setU16(
      lookupRecordPositions[index]!,
      lookupStart - lookupListStart,
    );
    w.u16(1); // single substitution
    w.u16(0); // lookup flag
    w.u16(1); // one subtable
    const subtableOffsetPos = w.bytes.length;
    w.u16(0);
    const subtableStart = w.bytes.length;
    w.setU16(subtableOffsetPos, subtableStart - lookupStart);
    w.u16(2); // SingleSubst format 2
    const coverageOffsetPos = w.bytes.length;
    w.u16(0);
    w.u16(LETTERS.length);
    for (const cp of LETTERS) {
      w.u16(BASE(cp) + FORM_OFFSET[form]);
    }
    const coverageStart = w.bytes.length;
    w.setU16(coverageOffsetPos, coverageStart - subtableStart);
    w.u16(1); // Coverage format 1
    w.u16(LETTERS.length);
    for (const cp of LETTERS) w.u16(BASE(cp));
  });
  return new Uint8Array(w.bytes);
}

function fakeArabicFont(): ParsedFontProgram {
  const gsub = buildArabicGsub();
  return {
    glyphForCodePoint(codePoint: number): number {
      if (LETTERS.includes(codePoint)) return BASE(codePoint);
      if (codePoint === 0x200c || codePoint === 0x200d) return 0;
      return codePoint & 0xffff;
    },
    hasGlyphForCodePoint(codePoint: number): boolean {
      return LETTERS.includes(codePoint) || codePoint < 0x2000;
    },
    advanceWidthForGlyph(): number {
      return 500;
    },
    getRawTableData(tag: string): Uint8Array | null {
      return tag === "GSUB" ? gsub : null;
    },
  } as unknown as ParsedFontProgram;
}

describe("Arabic contextual shaping", () => {
  it("classifies joining types and selects isolated/initial/medial/final forms", () => {
    expect(arabicJoiningType("س")).toBe("D");
    expect(arabicJoiningType("ا")).toBe("R");
    expect(arabicJoiningType("ء")).toBe("U");
    expect(arabicJoiningType("\u200c")).toBe("U");
    expect(arabicJoiningType("\u200d")).toBe("C");
    expect(arabicFormsForText(Array.from("سلام"))).toEqual([
      "init",
      "medi",
      "fina",
      "isol",
    ]);
    expect(arabicFormsForText(Array.from("س\u200cلام"))).toEqual([
      "isol",
      undefined,
      "init",
      "fina",
      "isol",
    ]);
  });

  it("applies GSUB joining forms and required ligatures for Arabic runs", () => {
    const layouter = new OpenTypeLayouter(fakeArabicFont());
    const shaped = layouter.layout("سلام", []);
    expect(shaped.glyphs.map((glyph) => glyph.id)).toEqual([
      BASE(0x0633) + FORM_OFFSET.init,
      BASE(0x0644) + FORM_OFFSET.medi,
      BASE(0x0627) + FORM_OFFSET.fina,
      BASE(0x0645) + FORM_OFFSET.isol,
    ]);
  });

  it("breaks joining at ZWNJ", () => {
    const layouter = new OpenTypeLayouter(fakeArabicFont());
    const shaped = layouter.layout("س\u200cلام", []);
    expect(shaped.glyphs.map((glyph) => glyph.id)).toEqual([
      BASE(0x0633) + FORM_OFFSET.isol,
      0,
      BASE(0x0644) + FORM_OFFSET.init,
      BASE(0x0627) + FORM_OFFSET.fina,
      BASE(0x0645) + FORM_OFFSET.isol,
    ]);
  });

  it("emits RTL runs in visual glyph order when requested", () => {
    const layouter = new OpenTypeLayouter(fakeArabicFont());
    const rtl = layouter.layout("سلام", [], { rtl: true });
    expect(rtl.glyphs.map((glyph) => glyph.id)).toEqual([
      BASE(0x0645) + FORM_OFFSET.isol,
      BASE(0x0627) + FORM_OFFSET.fina,
      BASE(0x0644) + FORM_OFFSET.medi,
      BASE(0x0633) + FORM_OFFSET.init,
    ]);
  });

  it("parses the synthetic GSUB features", () => {
    const gsub = GsubTable.parse(buildArabicGsub())!;
    for (const tag of ["isol", "init", "medi", "fina"]) {
      expect(gsub.hasAnyFeature([tag])).toBe(true);
    }
  });
});
