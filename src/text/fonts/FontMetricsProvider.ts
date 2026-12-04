import {
  faceStyleKey,
  loadFontAsset,
  OFFICE_COMPAT_FONT_FAMILIES,
  readOriginalFontAsset,
  ROBOTO_FONT_FILES,
  readFontAssetSync,
  resolveMetricCompatibleFamily,
  type FontFaceFiles,
} from "@/export/pdf/fonts/officeFontAssets.js";
import { createEditorLogger } from "@/utils/logger.js";
import { SfntFontProgram } from "./sfnt/SfntFontProgram.js";
import { GposTable } from "./opentype/GposTable.js";
import { getPreciseFontProgram } from "./preciseFontMetrics.js";
import { roundTo } from "@/utils/round.js";

/**
 * Synchronous source of glyph advance widths for the layout engine, backed by
 * the bundled metric-compatible fonts (Carlito≈Calibri, Arimo≈Arial,
 * Tinos≈Times New Roman, Roboto as the universal fallback).
 *
 * Because these fonts are metric-compatible with the Office fonts they stand in
 * for, advance widths match Microsoft Word — and, being parsed from the same
 * bytes everywhere, they are identical in Node and the browser, which makes
 * text layout deterministic across environments.
 */
export interface FontMetricsProvider {
  /**
   * Advance width in CSS pixels for a code point in the resolved face, or
   * `null` when no metric face can supply it (font bytes not yet available, or
   * the resolved face has no glyph for the code point — e.g. CJK/emoji). The
   * caller then falls back to a heuristic.
   */
  getAdvanceWidthPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    codePoint: number,
    fontSizePx: number,
  ): number | null;

  /**
   * The face's natural single-spacing line height in CSS pixels (`ascender −
   * descender + lineGap`), or `null` when no metric face is available. Used to
   * locate the top of rendered text within a spaced line box.
   */
  getNaturalLineHeightPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    fontSizePx: number,
  ): number | null;

  /**
   * Word/PDF text-top offset in CSS pixels for the resolved face, or `null`
   * when no metric face is available.
   */
  getWordTextTopOffsetPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    fontSizePx: number,
  ): number | null;

  /**
   * The face's real `hhea` ascent/descent in CSS pixels, or `null` when no
   * metric face is available. `descent` is a positive distance below the
   * baseline. Caret geometry uses these instead of a fixed 0.8/0.2 split.
   */
  getVerticalMetricsPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    fontSizePx: number,
  ): { ascent: number; descent: number } | null;

  /**
   * GPOS pair-kerning adjustment in CSS pixels between two adjacent code
   * points of the resolved face (negative tightens), or 0 when the face has no
   * kerning for the pair or no metric face is available.
   */
  getKerningAdjustmentPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    leftCodePoint: number,
    rightCodePoint: number,
    fontSizePx: number,
  ): number;
}

const KERN_FEATURE = ["kern"] as const;

interface KerningSource {
  gpos: GposTable | null;
  pairs: Map<number, number>;
}

const kerningSources = new WeakMap<SfntFontProgram, KerningSource>();

/** Pair kerning (font units) for two glyphs, cached per font program. */
function kerningUnits(
  font: SfntFontProgram,
  leftGlyph: number,
  rightGlyph: number,
): number {
  let source = kerningSources.get(font);
  if (!source) {
    const raw = font.getRawTableData("GPOS");
    source = { gpos: raw ? GposTable.parse(raw) : null, pairs: new Map() };
    kerningSources.set(font, source);
  }
  if (!source.gpos) return 0;
  const key = leftGlyph * 0x10000 + rightGlyph;
  const cached = source.pairs.get(key);
  if (cached !== undefined) return cached;
  const ids = [leftGlyph, rightGlyph];
  const nominal = [
    font.advanceWidthForGlyph(leftGlyph),
    font.advanceWidthForGlyph(rightGlyph),
  ];
  const advances = [...nominal];
  source.gpos.position(ids, advances, KERN_FEATURE);
  const delta = advances[0]! - nominal[0]! + (advances[1]! - nominal[1]!);
  source.pairs.set(key, delta);
  return delta;
}

const familyFileCache = new Map<string, FontFaceFiles>();
const fontLogger = createEditorLogger("fonts");
const browserFaceLoads = new Map<
  string,
  Promise<{
    family: string;
    style: keyof FontFaceFiles;
    status: "loaded" | "unsupported" | "failed";
    error?: string;
  }>
>();

/** Resolves an editor font family to the bundled face files, falling back to Roboto. */
function resolveFaceFiles(family: string | null | undefined): FontFaceFiles {
  const normalized = resolveMetricCompatibleFamily(family).toLowerCase();
  const cached = familyFileCache.get(normalized);
  if (cached) {
    return cached;
  }
  let files = ROBOTO_FONT_FILES;
  for (const definition of OFFICE_COMPAT_FONT_FAMILIES) {
    const names = [definition.family, ...definition.aliases].map(
      (name): string => name.toLowerCase(),
    );
    if (names.includes(normalized)) {
      files = definition.files;
      break;
    }
  }
  familyFileCache.set(normalized, files);
  return files;
}

function registerBrowserFontFace(
  family: string,
  style: keyof FontFaceFiles,
  bytes: Uint8Array,
): Promise<{
  family: string;
  style: keyof FontFaceFiles;
  status: "loaded" | "unsupported" | "failed";
  error?: string;
}> {
  const cacheKey = `${family.toLowerCase()}|${style}`;
  const cached = browserFaceLoads.get(cacheKey);
  if (cached) return cached;
  if (
    typeof document === "undefined" ||
    typeof FontFace === "undefined" ||
    !document.fonts
  ) {
    const unsupported = Promise.resolve({
      family,
      style,
      status: "unsupported" as const,
    });
    browserFaceLoads.set(cacheKey, unsupported);
    return unsupported;
  }

  const source = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(source).set(bytes);
  const fontFace = new FontFace(family, source, {
    style: style === "italic" || style === "bolditalic" ? "italic" : "normal",
    weight: style === "bold" || style === "bolditalic" ? "700" : "400",
  });
  document.fonts.add(fontFace);
  const load = fontFace.load().then(
    (): { family: string; style: keyof FontFaceFiles; status: "loaded" } => ({
      family,
      style,
      status: "loaded",
    }),
    (
      error: unknown,
    ): {
      family: string;
      style: keyof FontFaceFiles;
      status: "failed";
      error: string;
    } => ({
      family,
      style,
      status: "failed",
      error: String(error),
    }),
  );
  browserFaceLoads.set(cacheKey, load);
  return load;
}

class BundledFontMetricsProvider implements FontMetricsProvider {
  // null = load attempted and failed/unavailable (don't retry every call).
  private readonly parsedFonts = new Map<string, SfntFontProgram | null>();

  getAdvanceWidthPx(
    family: string | undefined,
    bold: boolean,
    italic: boolean,
    codePoint: number,
    fontSizePx: number,
  ): number | null {
    const precise = getPreciseFontProgram(family, bold, italic);
    if (precise && precise.hasGlyphForCodePoint(codePoint)) {
      return (
        (precise.advanceWidthForCodePoint(codePoint) / precise.unitsPerEm) *
        fontSizePx
      );
    }
    const fileName = resolveFaceFiles(family)[faceStyleKey(bold, italic)];
    const font = this.getFont(fileName);
    if (!font || !font.hasGlyphForCodePoint(codePoint)) {
      return null;
    }
    return (
      (font.advanceWidthForCodePoint(codePoint) / font.unitsPerEm) * fontSizePx
    );
  }

  getNaturalLineHeightPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    fontSizePx: number,
  ): number | null {
    const precise = getPreciseFontProgram(family, bold, italic);
    if (precise) {
      return precise.naturalLineHeightPx(fontSizePx);
    }
    const fileName = resolveFaceFiles(family)[faceStyleKey(bold, italic)];
    const font = this.getFont(fileName);
    return font ? font.naturalLineHeightPx(fontSizePx) : null;
  }

  getWordTextTopOffsetPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    fontSizePx: number,
  ): number | null {
    const precise = getPreciseFontProgram(family, bold, italic);
    if (precise) {
      return precise.wordTextTopOffsetPx(fontSizePx);
    }
    const fileName = resolveFaceFiles(family)[faceStyleKey(bold, italic)];
    const font = this.getFont(fileName);
    return font ? font.wordTextTopOffsetPx(fontSizePx) : null;
  }

  getVerticalMetricsPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    fontSizePx: number,
  ): { ascent: number; descent: number } | null {
    const precise = getPreciseFontProgram(family, bold, italic);
    if (precise) {
      return precise.verticalMetricsPx(fontSizePx);
    }
    const fileName = resolveFaceFiles(family)[faceStyleKey(bold, italic)];
    const font = this.getFont(fileName);
    return font ? font.verticalMetricsPx(fontSizePx) : null;
  }

  getKerningAdjustmentPx(
    family: string | null | undefined,
    bold: boolean,
    italic: boolean,
    leftCodePoint: number,
    rightCodePoint: number,
    fontSizePx: number,
  ): number {
    const precise = getPreciseFontProgram(family, bold, italic);
    const font =
      precise &&
      precise.hasGlyphForCodePoint(leftCodePoint) &&
      precise.hasGlyphForCodePoint(rightCodePoint)
        ? precise
        : this.getFont(resolveFaceFiles(family)[faceStyleKey(bold, italic)]);
    if (!font) return 0;
    const left = font.glyphForCodePoint(leftCodePoint);
    const right = font.glyphForCodePoint(rightCodePoint);
    if (left === 0 || right === 0) return 0;
    const units = kerningUnits(font, left, right);
    return units === 0 ? 0 : (units / font.unitsPerEm) * fontSizePx;
  }

  /** Parses and caches already-loaded bytes (used by the browser preloader). */
  ingest(fileName: string, bytes: Uint8Array): boolean {
    // A prior synchronous load may have cached `null` (no sync brotli in the
    // browser). Only skip when a successful parse is already cached, so the
    // preloaded bytes actually replace that failed attempt.
    if (this.parsedFonts.get(fileName)) {
      return false;
    }
    const parsed = tryParse(bytes);
    this.parsedFonts.set(fileName, parsed);
    return parsed !== null;
  }

  private getFont(fileName: string): SfntFontProgram | null {
    const cached = this.parsedFonts.get(fileName);
    if (cached !== undefined) {
      return cached;
    }
    // Node: load synchronously on first use. Browser: returns null until the
    // preloader has called ingest() for this file.
    const bytes = readFontAssetSync(fileName);
    const parsed = bytes ? tryParse(bytes) : null;
    this.parsedFonts.set(fileName, parsed);
    return parsed;
  }
}

function tryParse(bytes: Uint8Array): SfntFontProgram | null {
  try {
    return SfntFontProgram.parse(bytes);
  } catch {
    return null;
  }
}

const sharedProvider = new BundledFontMetricsProvider();

export function getFontMetricsProvider(): FontMetricsProvider {
  return sharedProvider;
}

/**
 * Loads (and parses) the bundled faces for the given families so that
 * {@link FontMetricsProvider.getAdvanceWidthPx} resolves synchronously in the
 * browser. Call this before the first layout/mount. In Node it is unnecessary
 * (synchronous `fs` loading covers it) but harmless.
 */
export async function preloadLayoutFonts(
  families?: Iterable<string | null | undefined>,
): Promise<boolean> {
  const requestedFamilies = families ? Array.from(families) : null;
  const startedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  const fontFaces = new Map<
    string,
    { fileName: string; familyNames: Set<string>; style: keyof FontFaceFiles }
  >();
  const collect = (familyNames: string[], files: FontFaceFiles): void => {
    for (const [style, fileName] of Object.entries(files) as Array<
      [keyof FontFaceFiles, string]
    >) {
      const entry = fontFaces.get(fileName) ?? {
        fileName,
        familyNames: new Set<string>(),
        style,
      };
      for (const familyName of familyNames) {
        entry.familyNames.add(familyName);
      }
      fontFaces.set(fileName, entry);
    }
  };

  if (requestedFamilies) {
    for (const family of requestedFamilies) {
      const resolved = resolveMetricCompatibleFamily(family ?? undefined);
      collect([resolved], resolveFaceFiles(resolved));
    }
  } else {
    for (const definition of OFFICE_COMPAT_FONT_FAMILIES) {
      collect([definition.family], definition.files);
    }
    collect(["Roboto"], ROBOTO_FONT_FILES);
  }

  fontLogger.info("preload:start", {
    requestedFamilies: requestedFamilies?.map(
      (family): string | null => family ?? null,
    ),
    faceCount: fontFaces.size,
    faces: Array.from(fontFaces.values()).map(
      (
        entry,
      ): {
        fileName: string;
        style: keyof FontFaceFiles;
        familyNames: string[];
      } => ({
        fileName: entry.fileName,
        style: entry.style,
        familyNames: Array.from(entry.familyNames),
      }),
    ),
  });

  const results = await Promise.all(
    Array.from(fontFaces.values(), async (entry) => {
      const bytes = await loadFontAsset(entry.fileName);
      if (!bytes) {
        return {
          fileName: entry.fileName,
          style: entry.style,
          bytes: 0,
          registrations: Array.from(entry.familyNames).map(
            (
              family,
            ): {
              family: string;
              style: keyof FontFaceFiles;
              status: "failed";
              error: string;
            } => ({
              family,
              style: entry.style,
              status: "failed" as const,
              error: "font asset returned no bytes",
            }),
          ),
        };
      }
      const metricsChanged = sharedProvider.ingest(entry.fileName, bytes);
      const originalBytes = readOriginalFontAsset(entry.fileName) ?? bytes;
      let browserFacesChanged = false;
      const registrations = await Promise.all(
        Array.from(entry.familyNames, (familyName) => {
          const cacheKey = `${familyName.toLowerCase()}|${entry.style}`;
          if (!browserFaceLoads.has(cacheKey)) browserFacesChanged = true;
          return registerBrowserFontFace(
            familyName,
            entry.style,
            originalBytes,
          );
        }),
      );
      return {
        fileName: entry.fileName,
        style: entry.style,
        bytes: bytes.byteLength,
        registrations,
        changed: metricsChanged || browserFacesChanged,
      };
    }),
  );
  const finishedAt =
    typeof performance !== "undefined" ? performance.now() : Date.now();
  fontLogger.info("preload:done", {
    durationMs: roundTo(finishedAt - startedAt, 2),
    results,
    documentFontsStatus:
      typeof document !== "undefined" && document.fonts
        ? document.fonts.status
        : "unavailable",
  });
  return results.some((result) => "changed" in result && result.changed);
}
