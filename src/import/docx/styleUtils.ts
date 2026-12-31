import { type Element as XmlElement } from "@xmldom/xmldom";
import { getAttributeValue } from "./xmlHelpers.js";
import { normalizeImportedHexColor } from "./units.js";
import { type ThemeColorMap, resolveThemeColor } from "./themeColors.js";

export function stripUndefined<T extends object>(
  value: T,
): Partial<T> | undefined {
  const entries = Object.entries(value).filter(
    ([, v]): boolean => v !== undefined,
  );
  return entries.length > 0
    ? (Object.fromEntries(entries) as Partial<T>)
    : undefined;
}

export function emptyOrUndefined<T extends object>(obj: T): T | undefined {
  return Object.keys(obj).length > 0 ? obj : undefined;
}

export function mergeStyles<T extends object>(
  base: T | undefined,
  local: T | undefined,
): T | undefined {
  return emptyOrUndefined({ ...(base ?? {}), ...(local ?? {}) } as T);
}

export function parseShdFill(
  element: XmlElement | null,
  colors?: ThemeColorMap,
): string | undefined {
  if (!element) return undefined;
  const fillAttr = getAttributeValue(element, "fill");
  if (fillAttr === "auto") return undefined;
  if (colors) {
    const themeFill = resolveThemeColor(element, colors);
    if (themeFill) return themeFill;
  }
  return normalizeImportedHexColor(fillAttr);
}

export function parseShading(
  element: XmlElement | null,
  colors?: ThemeColorMap,
):
  | {
      fill?: string;
      pattern?: { pattern: string; foreground?: string };
    }
  | undefined {
  if (!element) return undefined;
  const val = getAttributeValue(element, "val");
  if (val === "nil") return undefined;
  const fill = parseShdFill(element, colors);
  const foregroundAttr = getAttributeValue(element, "color");
  const foreground =
    (colors ? resolveThemeColor(element, colors) : undefined) ??
    (foregroundAttr && foregroundAttr !== "auto"
      ? normalizeImportedHexColor(foregroundAttr)
      : undefined);
  const pattern =
    val && val !== "clear"
      ? {
          pattern: val,
          ...(foreground ? { foreground } : {}),
        }
      : undefined;
  if (!fill && !pattern) return undefined;
  return {
    ...(fill ? { fill } : {}),
    ...(pattern ? { pattern } : {}),
  };
}
