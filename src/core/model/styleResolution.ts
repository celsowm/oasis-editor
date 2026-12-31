/**
 * Style resolution: named-style chain walking, three-level merge
 * (defaults ← named ← local) and "effective style" derivation.
 *
 * Single source of truth for the cascading policy. The old
 * `mergeTextStyles` / `mergeParagraphStyles` pair is now backed by a
 * generic `createObjectMerger<T>` so the same algorithm serves every
 * style type (DIP: depends on a merger abstraction, not on two copy-pasted
 * implementations).
 */
import type {
  EditorNamedStyle,
  EditorParagraphStyle,
  EditorTextStyle,
} from "./types/styles.js";
import {
  DEFAULT_PARAGRAPH_STYLE,
  DEFAULT_TEXT_STYLE,
} from "./styleDefaults.js";

/**
 * A "mergeable" style is any object whose own enumerable string keys can
 * be copied with `Object.entries`. We accept any object shape — real
 * style interfaces don't declare an index signature and shouldn't have to.
 */
export type Mergeable = object;

export interface StyleMerger<T> {
  merge(resolved: T, local: Partial<T> | undefined): T;
}

export function createObjectMerger<T>(): StyleMerger<T> {
  return {
    merge(resolved, local): T {
      if (!local) {
        return { ...(resolved as object) } as T;
      }
      const out: Record<string, unknown> = { ...(resolved as object) };
      for (const [key, value] of Object.entries(
        local as Record<string, unknown>,
      )) {
        if (value !== undefined) {
          out[key] = value;
        }
      }
      return out as T;
    },
  };
}

export const textStyleMerger = createObjectMerger<EditorTextStyle>();
export const paragraphStyleMerger = createObjectMerger<EditorParagraphStyle>();

/**
 * Merge policy used throughout the editor:
 *  - `undefined` in `local` → inherit from `resolved` (key is skipped)
 *  - `null` in `local`    → reset to system default (caller handles `null`)
 *  - any other value      → override `resolved`
 */
export function mergeTextStyles(
  resolved: EditorTextStyle,
  local: EditorTextStyle | undefined,
): EditorTextStyle {
  return textStyleMerger.merge(resolved, local);
}

export function mergeParagraphStyles(
  resolved: EditorParagraphStyle,
  local: EditorParagraphStyle | undefined,
): EditorParagraphStyle {
  const merged = paragraphStyleMerger.merge(resolved, local);
  if (resolved.indentChars || local?.indentChars) {
    const chars = { ...resolved.indentChars };
    if (local?.indentLeft !== undefined) delete chars.left;
    if (local?.indentRight !== undefined) delete chars.right;
    if (
      local?.indentFirstLine !== undefined ||
      local?.indentHanging !== undefined ||
      local?.indentChars?.firstLine !== undefined ||
      local?.indentChars?.hanging !== undefined
    ) {
      delete chars.firstLine;
      delete chars.hanging;
    }
    merged.indentChars =
      local?.indentChars === null ? null : { ...chars, ...local?.indentChars };
  }
  // Tab stops are positional exceptions, not a replacement array. Retain
  // clear tombstones through the cascade for DOCX export; layout ignores them.
  if (Array.isArray(local?.tabs)) {
    const inherited = [...(resolved.tabs ?? [])];
    for (const stop of local.tabs) {
      const index = inherited.findIndex(
        (t) => Math.abs(t.position - stop.position) < 1e-6,
      );
      if (index >= 0) inherited.splice(index, 1);
      inherited.push(stop);
    }
    merged.tabs = inherited.sort((a, b) => a.position - b.position);
  }
  return merged;
}

export function resolveDefaultParagraphStyleId(
  styles: Record<string, EditorNamedStyle> | undefined,
): string | undefined {
  if (!styles) {
    return undefined;
  }

  const exactNormal = Object.values(styles).find(
    (style): boolean =>
      style.type === "paragraph" && style.id.toLowerCase() === "normal",
  );
  if (exactNormal) {
    return exactNormal.id;
  }

  const namedNormal = Object.values(styles).find(
    (style): boolean =>
      style.type === "paragraph" && style.name.toLowerCase() === "normal",
  );
  if (namedNormal) {
    return namedNormal.id;
  }

  return undefined;
}

function documentDefaultParagraphStyle(
  styles: Record<string, EditorNamedStyle> | undefined,
): EditorParagraphStyle {
  if (!styles) return {};
  const defaultId = resolveDefaultParagraphStyleId(styles);
  const defaultStyle = defaultId ? styles[defaultId] : undefined;
  const keys = defaultStyle?.docDefaultParagraphKeys;
  if (!defaultStyle?.paragraphStyle || !keys?.length) return {};
  return Object.fromEntries(
    keys
      .filter((key) => defaultStyle.paragraphStyle?.[key] !== undefined)
      .map((key) => [key, defaultStyle.paragraphStyle![key]]),
  ) as EditorParagraphStyle;
}

function documentDefaultTextStyle(
  styles: Record<string, EditorNamedStyle> | undefined,
): EditorTextStyle {
  if (!styles) return {};
  const defaultId = resolveDefaultParagraphStyleId(styles);
  const defaultStyle = defaultId ? styles[defaultId] : undefined;
  const keys = defaultStyle?.docDefaultTextKeys;
  if (!defaultStyle?.textStyle || !keys?.length) return {};
  return Object.fromEntries(
    keys
      .filter((key) => defaultStyle.textStyle?.[key] !== undefined)
      .map((key) => [key, defaultStyle.textStyle![key]]),
  ) as EditorTextStyle;
}

export function resolveNamedTextStyle(
  styleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
  seen: Set<string> = new Set(),
): EditorTextStyle {
  const isRoot = seen.size === 0;
  if (!styleId || !styles || !styles[styleId] || seen.has(styleId)) {
    return isRoot ? documentDefaultTextStyle(styles) : {};
  }
  seen.add(styleId);

  const namedStyle = styles[styleId];
  const baseStyle = namedStyle.basedOn
    ? resolveNamedTextStyle(namedStyle.basedOn, styles, seen)
    : isRoot
      ? documentDefaultTextStyle(styles)
      : {};

  return {
    ...baseStyle,
    ...(namedStyle.textStyle ?? {}),
  };
}

export function resolveNamedParagraphStyle(
  styleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
  seen: Set<string> = new Set(),
): EditorParagraphStyle {
  const isRoot = seen.size === 0;
  if (!styleId || !styles || !styles[styleId] || seen.has(styleId)) {
    return isRoot ? documentDefaultParagraphStyle(styles) : {};
  }
  seen.add(styleId);

  const namedStyle = styles[styleId];
  const baseStyle = namedStyle.basedOn
    ? resolveNamedParagraphStyle(namedStyle.basedOn, styles, seen)
    : isRoot
      ? documentDefaultParagraphStyle(styles)
      : {};

  return mergeParagraphStyles(baseStyle, namedStyle.paragraphStyle);
}

/**
 * Resolve the effective text style for a run:
 * 1. Resolve named style via styleId + basedOn chain
 * 2. Apply local overrides (undefined → inherit, null → keep as null for reset)
 * 3. Fill in system defaults for any remaining undefined values
 */
export function resolveEffectiveTextStyle(
  style: EditorTextStyle | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
): Required<EditorTextStyle> {
  const named = resolveNamedTextStyle(style?.styleId, styles);
  const merged = mergeTextStyles(named, style);
  return { ...DEFAULT_TEXT_STYLE, ...merged };
}

/**
 * Resolve the effective text style for a run, inheriting textStyle from the
 * paragraph named style when the run does not override it locally.
 */
export function resolveEffectiveTextStyleForParagraph(
  style: EditorTextStyle | undefined,
  paragraphStyleId: string | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
): Required<EditorTextStyle> {
  const effectiveParagraphStyleId =
    paragraphStyleId ?? resolveDefaultParagraphStyleId(styles);
  const paragraphNamed = resolveNamedTextStyle(
    effectiveParagraphStyleId,
    styles,
  );
  const runNamed = resolveNamedTextStyle(style?.styleId, styles);
  const inherited = mergeTextStyles(paragraphNamed, runNamed);
  const merged = mergeTextStyles(inherited, style);
  return { ...DEFAULT_TEXT_STYLE, ...merged };
}

/**
 * Resolve the effective paragraph style:
 * 1. Resolve named style via styleId + basedOn chain
 * 2. Apply local overrides (undefined → inherit, null → keep as null for reset)
 * 3. Fill in system defaults for any remaining undefined values
 */
export function resolveEffectiveParagraphStyle(
  style: EditorParagraphStyle | undefined,
  styles: Record<string, EditorNamedStyle> | undefined,
): Required<EditorParagraphStyle> {
  const effectiveStyleId =
    style?.styleId ?? resolveDefaultParagraphStyleId(styles);
  const named = resolveNamedParagraphStyle(effectiveStyleId, styles);
  const merged = mergeParagraphStyles(named, {
    ...style,
    styleId: effectiveStyleId,
  });
  return { ...DEFAULT_PARAGRAPH_STYLE, ...merged };
}
