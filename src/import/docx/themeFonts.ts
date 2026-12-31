import { type Element as XmlElement } from "@xmldom/xmldom";
import {
  DRAWINGML_NS,
  getChildrenByTagNameNS,
  getFirstChildByTagNameNS,
  getAttributeValue,
} from "./xmlHelpers.js";

export interface ThemeFontMap {
  majorHAnsi?: string;
  minorHAnsi?: string;
  majorEastAsia?: string;
  minorEastAsia?: string;
  majorBidi?: string;
  minorBidi?: string;
  majorScripts?: Record<string, string>;
  minorScripts?: Record<string, string>;
}

const latinTypeface = (fontElement: XmlElement | null): string | undefined => {
  const latin = getFirstChildByTagNameNS(fontElement, DRAWINGML_NS, "latin");
  const typeface = latin?.getAttribute("typeface")?.trim();
  return typeface || undefined;
};

const complexScriptTypeface = (
  fontElement: XmlElement | null,
): string | undefined => {
  const cs = getFirstChildByTagNameNS(fontElement, DRAWINGML_NS, "cs");
  const typeface = cs?.getAttribute("typeface")?.trim();
  return typeface || undefined;
};

const eastAsiaTypeface = (
  fontElement: XmlElement | null,
): string | undefined => {
  const eastAsia = getFirstChildByTagNameNS(fontElement, DRAWINGML_NS, "ea");
  const typeface = eastAsia?.getAttribute("typeface")?.trim();
  return typeface || undefined;
};

function supplementalScripts(
  fontElement: XmlElement | null,
): Record<string, string> {
  const scripts: Record<string, string> = {};
  for (const font of getChildrenByTagNameNS(
    fontElement,
    DRAWINGML_NS,
    "font",
  )) {
    const script = font.getAttribute("script")?.trim();
    const typeface = font.getAttribute("typeface")?.trim();
    if (script && typeface) scripts[script] = typeface;
  }
  return scripts;
}

/**
 * Extracts font-scheme data from the `<a:themeElements>` DOM node already
 * parsed by {@link parseDocxTheme}. Does not re-parse XML.
 */
export function extractThemeFonts(
  themeElements: XmlElement | null | undefined,
): ThemeFontMap {
  const fontScheme = getFirstChildByTagNameNS(
    themeElements,
    DRAWINGML_NS,
    "fontScheme",
  );
  const majorFont = getFirstChildByTagNameNS(
    fontScheme,
    DRAWINGML_NS,
    "majorFont",
  );
  const minorFont = getFirstChildByTagNameNS(
    fontScheme,
    DRAWINGML_NS,
    "minorFont",
  );
  const majorScripts = supplementalScripts(majorFont);
  const minorScripts = supplementalScripts(minorFont);
  return {
    majorHAnsi: latinTypeface(majorFont),
    minorHAnsi: latinTypeface(minorFont),
    majorEastAsia: eastAsiaTypeface(majorFont),
    minorEastAsia: eastAsiaTypeface(minorFont),
    majorBidi: complexScriptTypeface(majorFont),
    minorBidi: complexScriptTypeface(minorFont),
    ...(Object.keys(majorScripts).length > 0 ? { majorScripts } : {}),
    ...(Object.keys(minorScripts).length > 0 ? { minorScripts } : {}),
  };
}

type ThemeFontStringKey =
  | "majorHAnsi"
  | "minorHAnsi"
  | "majorEastAsia"
  | "minorEastAsia"
  | "majorBidi"
  | "minorBidi";

function normalizeThemeFontKey(
  themeKey: string | null,
): ThemeFontStringKey | undefined {
  return themeKey === "majorAscii" || themeKey === "majorHAnsi"
    ? "majorHAnsi"
    : themeKey === "minorAscii" || themeKey === "minorHAnsi"
      ? "minorHAnsi"
      : themeKey === "majorEastAsia"
        ? "majorEastAsia"
        : themeKey === "minorEastAsia"
          ? "minorEastAsia"
          : themeKey === "majorBidi"
            ? "majorBidi"
            : themeKey === "minorBidi"
              ? "minorBidi"
              : undefined;
}

export function resolveThemeFont(
  fonts: XmlElement | null,
  themeFonts: ThemeFontMap,
): string | undefined {
  const themeKey =
    getAttributeValue(fonts, "asciiTheme") ??
    getAttributeValue(fonts, "hAnsiTheme") ??
    getAttributeValue(fonts, "eastAsiaTheme") ??
    getAttributeValue(fonts, "cstheme");
  if (!themeKey) {
    return undefined;
  }
  const normalizedThemeKey = normalizeThemeFontKey(themeKey);
  return normalizedThemeKey ? themeFonts[normalizedThemeKey] : undefined;
}

export type ThemeFontSlot = "ascii" | "hAnsi" | "eastAsia" | "cs";

export interface ThemeFontLang {
  val?: string;
  eastAsia?: string;
  bidi?: string;
}

/** Map a BCP-47 language tag to the DrawingML supplemental-font script code. */
export function themeScriptForLanguage(
  tag: string | null | undefined,
): string | undefined {
  const language = tag?.trim().toLowerCase();
  if (!language) return undefined;
  if (language.startsWith("ja")) return "Jpan";
  if (language.startsWith("ko")) return "Hang";
  if (language.startsWith("zh")) {
    return /(?:hant|tw|hk|mo)/.test(language) ? "Hant" : "Hans";
  }
  if (/^(?:ar|fa|ur|ps|ckb|sd|ug)/.test(language)) return "Arab";
  if (/^(?:he|iw|yi)/.test(language)) return "Hebr";
  if (language.startsWith("th")) return "Thai";
  if (/^(?:hi|mr|ne|sa)/.test(language)) return "Deva";
  if (language.startsWith("bn")) return "Beng";
  if (language.startsWith("ta")) return "Taml";
  if (language.startsWith("te")) return "Telu";
  if (language.startsWith("kn")) return "Knda";
  if (language.startsWith("ml")) return "Mlym";
  if (language.startsWith("gu")) return "Gujr";
  if (language.startsWith("pa")) return "Guru";
  if (language.startsWith("or")) return "Orya";
  if (language.startsWith("si")) return "Sinh";
  if (language.startsWith("my")) return "Mymr";
  if (language.startsWith("km")) return "Khmr";
  if (language.startsWith("lo")) return "Laoo";
  if (language.startsWith("bo")) return "Tibt";
  if (/^(?:ru|uk|bg|sr|mk|be|kk|ky|mn)/.test(language)) return "Cyrl";
  if (language.startsWith("el")) return "Grek";
  if (language.startsWith("vi")) return "Latn";
  return undefined;
}

/** Resolve the theme font for one `w:rFonts` script slot, including empty
 * `a:ea`/`a:cs` fallback to the theme language's supplemental `a:font`. */
export function resolveThemeFontForSlot(
  fonts: XmlElement | null,
  themeFonts: ThemeFontMap,
  slot: ThemeFontSlot,
  themeFontLang?: ThemeFontLang,
): string | undefined {
  if (!fonts) return undefined;
  const attribute =
    slot === "ascii"
      ? "asciiTheme"
      : slot === "hAnsi"
        ? "hAnsiTheme"
        : slot === "eastAsia"
          ? "eastAsiaTheme"
          : "cstheme";
  const themeKey = getAttributeValue(fonts, attribute);
  if (!themeKey) return undefined;
  const normalized = normalizeThemeFontKey(themeKey);
  if (!normalized) return undefined;
  const direct = themeFonts[normalized];
  if (direct) return direct;
  const major = normalized.startsWith("major");
  if (normalized === "majorEastAsia" || normalized === "minorEastAsia") {
    const script = themeScriptForLanguage(themeFontLang?.eastAsia);
    const supplemental = script
      ? (major ? themeFonts.majorScripts : themeFonts.minorScripts)?.[script]
      : undefined;
    return supplemental ?? themeFonts[major ? "majorHAnsi" : "minorHAnsi"];
  }
  if (normalized === "majorBidi" || normalized === "minorBidi") {
    const script = themeScriptForLanguage(themeFontLang?.bidi);
    const supplemental = script
      ? (major ? themeFonts.majorScripts : themeFonts.minorScripts)?.[script]
      : undefined;
    return supplemental ?? themeFonts[major ? "majorHAnsi" : "minorHAnsi"];
  }
  return undefined;
}
