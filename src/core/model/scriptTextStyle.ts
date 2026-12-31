import type { EditorTextStyle } from "./types/primitives.js";

export type EditorTextScript = "latin" | "eastAsia" | "complex";

function isComplexScriptCodePoint(codePoint: number): boolean {
  return (
    (codePoint >= 0x0590 && codePoint <= 0x08ff) ||
    (codePoint >= 0xfb1d && codePoint <= 0xfdff) ||
    (codePoint >= 0xfe70 && codePoint <= 0xfeff) ||
    (codePoint >= 0x1e900 && codePoint <= 0x1e95f)
  );
}

function isEastAsianCodePoint(codePoint: number): boolean {
  return (
    (codePoint >= 0x1100 && codePoint <= 0x11ff) ||
    (codePoint >= 0x2e80 && codePoint <= 0xa4cf) ||
    (codePoint >= 0xac00 && codePoint <= 0xd7af) ||
    (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
    (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
    (codePoint >= 0xff00 && codePoint <= 0xffef) ||
    (codePoint >= 0x20000 && codePoint <= 0x3ffff)
  );
}

export function resolveTextScript(
  char: string,
  styles?: Pick<EditorTextStyle, "complexScript" | "rtl">,
): EditorTextScript {
  const codePoint = char.codePointAt(0) ?? 0;
  if (isComplexScriptCodePoint(codePoint)) return "complex";
  if (isEastAsianCodePoint(codePoint)) return "eastAsia";
  if (
    (styles?.complexScript === true || styles?.rtl === true) &&
    codePoint !== 0x20
  ) {
    return "complex";
  }
  return "latin";
}

/**
 * Select the effective per-character text properties from OOXML script slots.
 * Latin text uses ascii/hAnsi, East Asian text uses eastAsia, and complex
 * scripts use szCs/bCs/iCs/cs. The legacy aggregate fields stay authoritative
 * whenever the script-specific override is absent.
 */
export function resolveTextStyleForChar<T extends EditorTextStyle>(
  styles: T | undefined,
  char: string,
): T | undefined {
  if (!styles) return styles;
  const script = resolveTextScript(char, styles);
  const overrides: Partial<EditorTextStyle> = {};
  const setFamily = (family: string | null | undefined): void => {
    if (family && family !== styles.fontFamily) overrides.fontFamily = family;
  };
  if (script === "complex") {
    setFamily(styles.fontFamilyCs);
    if (
      styles.fontSizeCs !== undefined &&
      styles.fontSizeCs !== null &&
      styles.fontSizeCs !== styles.fontSize
    ) {
      overrides.fontSize = styles.fontSizeCs;
    }
    if (styles.boldCs !== undefined && styles.boldCs !== styles.bold) {
      overrides.bold = styles.boldCs;
    }
    if (styles.italicCs !== undefined && styles.italicCs !== styles.italic) {
      overrides.italic = styles.italicCs;
    }
  } else if (script === "eastAsia") {
    setFamily(styles.fontFamilyEastAsia);
  } else {
    const codePoint = char.codePointAt(0) ?? 0;
    setFamily(
      codePoint <= 0x7f
        ? (styles.fontFamilyAscii ?? styles.fontFamily)
        : (styles.fontFamilyHAnsi ??
          styles.fontFamilyAscii ??
          styles.fontFamily),
    );
  }
  return Object.keys(overrides).length > 0
    ? ({ ...styles, ...overrides } as T)
    : styles;
}
