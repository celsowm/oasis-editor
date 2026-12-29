import type { EditorRubyData, EditorTextStyle } from "@/core/model.js";

type Span = { text: string; styles?: EditorTextStyle };
type RubySpans = {
  baseRuns?: Span[];
  readingRuns?: Span[];
  baseStyle?: EditorTextStyle | null;
  readingStyle?: EditorTextStyle | null;
};
const booleans = new Set(["bold", "italic", "underline", "strike"]);
const strings = new Set([
  "fontFamily",
  "color",
  "underlineStyle",
  "underlineColor",
]);

function validStyle(value: unknown): value is EditorTextStyle {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, item]) => {
    if (item === undefined) return true;
    if (booleans.has(key)) return typeof item === "boolean";
    if (strings.has(key))
      return item === null || (typeof item === "string" && item.length <= 256);
    if (key === "fontSize")
      return (
        item === null ||
        (typeof item === "number" &&
          Number.isFinite(item) &&
          item > 0 &&
          item <= 2112)
      );
    if (key === "language")
      return (
        item === null ||
        (!!item &&
          typeof item === "object" &&
          !Array.isArray(item) &&
          Object.entries(item).every(
            ([name, val]) =>
              ["value", "eastAsia", "bidi"].includes(name) &&
              (val === null || (typeof val === "string" && val.length <= 128)),
          ))
      );
    return false;
  });
}

function validSpans(value: unknown, text: string): value is Span[] | undefined {
  if (value === undefined) return true;
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 2048 &&
    value.every(
      (span) =>
        span &&
        typeof span === "object" &&
        !Array.isArray(span) &&
        Object.keys(span).every((key) => key === "text" || key === "styles") &&
        typeof span.text === "string" &&
        validStyle(span.styles),
    ) &&
    value.map((span) => span.text).join("") === text
  );
}

/** Only accept bounded, representable data from potentially untrusted HTML. */
export function parseRubyClipboardSpans(
  raw: string,
  base: string,
  reading: string,
): RubySpans | undefined {
  if (raw.length > 262144) return undefined;
  try {
    const data: unknown = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data))
      return undefined;
    const record = data as Record<string, unknown>;
    if (
      Object.keys(record).some(
        (key) =>
          !["baseRuns", "readingRuns", "baseStyle", "readingStyle"].includes(
            key,
          ),
      ) ||
      !validSpans(record.baseRuns, base) ||
      !validSpans(record.readingRuns, reading) ||
      (record.baseStyle !== null && !validStyle(record.baseStyle)) ||
      (record.readingStyle !== null && !validStyle(record.readingStyle))
    )
      return undefined;
    return {
      baseRuns: record.baseRuns,
      readingRuns: record.readingRuns,
      baseStyle: record.baseStyle as EditorTextStyle | null | undefined,
      readingStyle: record.readingStyle as EditorTextStyle | null | undefined,
    };
  } catch {
    return undefined;
  }
}

export function encodeRubyClipboardSpans(
  ruby: EditorRubyData,
  base: string,
  baseStyle?: EditorTextStyle,
): string | undefined {
  if (!ruby.baseRuns && !ruby.readingRuns) return "";
  const data = JSON.stringify({
    baseRuns: ruby.baseRuns,
    readingRuns: ruby.readingRuns,
    baseStyle: baseStyle ?? null,
    readingStyle: ruby.styles ?? null,
  });
  return parseRubyClipboardSpans(data, base, ruby.ruby) ? data : undefined;
}
