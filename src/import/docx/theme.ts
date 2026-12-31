import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import type { EditorThemeData } from "@/core/model.js";
import { DRAWINGML_NS, getChildrenByTagNameNS } from "./xmlHelpers.js";
import {
  extractThemeFonts,
  type ThemeFontLang,
  type ThemeFontMap,
} from "./themeFonts.js";
import { extractThemeColors, type ThemeColorMap } from "./themeColors.js";
import {
  extractThemeFormatStyles,
  type ThemeFormatStyles,
} from "./themeStyles.js";

/**
 * Resolved `word/theme/theme1.xml` data threaded through the importer: the font
 * scheme (for `*Theme` run fonts) and the color scheme (for `w:themeColor`).
 */
export interface DocxImportTheme {
  fonts: ThemeFontMap;
  embeddedFontAliases?: ReadonlyMap<string, string>;
  colors: ThemeColorMap;
  styles?: ThemeFormatStyles;
  data?: EditorThemeData;
  themeFontLang?: ThemeFontLang;
}

/**
 * Parses `word/theme/theme1.xml` once and extracts both font and color scheme
 * data. This is the only place the XML is parsed; the individual extractors
 * ({@link extractThemeFonts}, {@link extractThemeColors}) work on the DOM node.
 */
export function parseDocxTheme(themeXml: string | null): DocxImportTheme {
  if (!themeXml) {
    return { fonts: {}, colors: {} };
  }

  const document = new DOMParser().parseFromString(themeXml, "application/xml");
  const root = document.documentElement;
  const themeElements = root
    ? (getChildrenByTagNameNS(root, DRAWINGML_NS, "themeElements")[0] ?? null)
    : null;

  const fonts = extractThemeFonts(themeElements);
  const colors = extractThemeColors(themeElements);
  const fmtScheme = themeElements
    ? getChildrenByTagNameNS(themeElements, DRAWINGML_NS, "fmtScheme")[0]
    : undefined;
  const styles = extractThemeFormatStyles(fmtScheme, colors);
  const effectStyles = styles?.effects
    .map((entry) => entry.effects)
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  return {
    fonts,
    colors,
    ...(styles ? { styles } : {}),
    data: {
      name: root?.getAttribute("name") || undefined,
      colors: { ...colors },
      fonts: {
        major: Object.fromEntries(
          Object.entries(fonts).filter(
            ([key, value]) =>
              key.startsWith("major") && typeof value === "string",
          ),
        ) as Record<string, string>,
        minor: Object.fromEntries(
          Object.entries(fonts).filter(
            ([key, value]) =>
              key.startsWith("minor") && typeof value === "string",
          ),
        ) as Record<string, string>,
      },
      effectsXml: fmtScheme
        ? Array.from(fmtScheme.childNodes)
            .map((child) => new XMLSerializer().serializeToString(child))
            .join("")
        : undefined,
      ...(effectStyles && effectStyles.length > 0 ? { effectStyles } : {}),
      sourceXml: themeXml,
    },
  };
}
