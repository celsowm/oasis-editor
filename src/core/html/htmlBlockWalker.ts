import {
  createEditorNodeId,
  createEditorStyledRun,
} from "@/core/editorState.js";
import type {
  EditorParagraphListStyle,
  EditorTextRun,
  EditorTextStyle,
  EditorRubyAlign,
} from "@/core/model.js";
import { parseInlineImage } from "./inlineImageParser.js";
import { parseInlineStyles } from "./inlineStyleParser.js";
import { parseRubyClipboardSpans } from "./rubyClipboard.js";

/**
 * Recursively collects inline runs from a DOM node, propagating inherited text
 * styles down the tree. Shared between the clipboard paste parser and the HTML
 * document importer so both treat inline formatting identically.
 *
 * - Text nodes become styled runs.
 * - `<br>` becomes a newline run.
 * - `<img>` becomes an object-replacement run carrying the parsed image data.
 * - Any other element merges its inline styles and recurses into its children.
 */
export function collectInlineRuns(
  node: Node,
  inheritedStyle: EditorTextStyle | undefined,
): EditorTextRun[] {
  if (node.nodeType === node.TEXT_NODE) {
    const text = node.textContent ?? "";
    return text.length > 0 ? [createEditorStyledRun(text, inheritedStyle)] : [];
  }

  if (node.nodeType !== node.ELEMENT_NODE) {
    return [];
  }

  const element = node as Element;
  if (
    [
      "SCRIPT",
      "STYLE",
      "TEMPLATE",
      "NOSCRIPT",
      "IFRAME",
      "OBJECT",
      "EMBED",
      "SVG",
    ].includes(element.tagName)
  )
    return [];
  if (element.tagName === "BR") {
    return [createEditorStyledRun("\n", inheritedStyle)];
  }

  const image = parseInlineImage(element);
  if (image) {
    return [createEditorStyledRun("￼", inheritedStyle, image)];
  }

  const nextStyle = {
    ...(inheritedStyle ?? {}),
    ...(parseInlineStyles(element) ?? {}),
  } as EditorTextStyle;
  if (element.tagName === "RUBY") {
    const pairs: Array<{ base: EditorTextRun[]; reading: Element }> = [];
    let pending: EditorTextRun[] = [];
    let valid = true;
    for (const child of Array.from(element.childNodes)) {
      const tag =
        child.nodeType === child.ELEMENT_NODE
          ? (child as Element).tagName
          : undefined;
      if (tag === "RP") continue;
      if (tag === "RT") {
        if (!pending.length || pending.some((run) => run.kind !== "text")) {
          valid = false;
          break;
        }
        pairs.push({ base: pending, reading: child as Element });
        pending = [];
      } else {
        pending.push(...collectInlineRuns(child, nextStyle));
      }
    }
    if (valid && pairs.length > 0 && pending.length === 0) {
      return pairs.map(({ base, reading }) => {
        const baseText = base.map((run) => run.text).join("");
        const readingText = reading.textContent ?? "";
        const readingRuns = Array.from(reading.childNodes).flatMap((child) =>
          collectInlineRuns(child, parseInlineStyles(reading)),
        );
        const metadata = element.getAttribute("data-oasis-spans");
        const savedSpans = metadata
          ? parseRubyClipboardSpans(metadata, baseText, readingText)
          : undefined;
        const number = (name: string, fallback: number): number => {
          const raw = element.getAttribute(name);
          const value = raw === null || raw.trim() === "" ? NaN : Number(raw);
          return Number.isFinite(value) && value >= 0 && value <= 1584
            ? value
            : fallback;
        };
        const baseSize = number(
          "data-oasis-base-size",
          (base[0]?.styles?.fontSize ?? 16) * 0.75,
        );
        const size = number("data-oasis-size", Math.max(1, baseSize / 2));
        const rawAlign = element.getAttribute("data-oasis-align");
        const aligns: EditorRubyAlign[] = [
          "center",
          "left",
          "right",
          "rightVertical",
          "distributeLetter",
          "distributeSpace",
        ];
        const align = aligns.includes(rawAlign as EditorRubyAlign)
          ? (rawAlign as EditorRubyAlign)
          : "center";
        const lang = reading.getAttribute("lang");
        return {
          id: createEditorNodeId("run"),
          kind: "ruby",
          text: baseText,
          styles:
            savedSpans && savedSpans.baseStyle !== undefined
              ? (savedSpans.baseStyle ?? undefined)
              : base[0]?.styles,
          ruby: {
            ruby: readingText,
            align,
            size,
            baseSize,
            raise: number("data-oasis-raise", 0.8 * baseSize + 0.2 * size),
            ...(lang ? { lang } : {}),
            ...(savedSpans && savedSpans.readingStyle !== undefined
              ? savedSpans.readingStyle
                ? { styles: savedSpans.readingStyle }
                : {}
              : parseInlineStyles(reading)
                ? { styles: parseInlineStyles(reading) }
                : {}),
            ...(savedSpans?.baseRuns
              ? { baseRuns: savedSpans.baseRuns }
              : base.length > 1
                ? {
                    baseRuns: base.map((run) => ({
                      text: run.text,
                      styles: run.styles,
                    })),
                  }
                : {}),
            ...(savedSpans?.readingRuns
              ? { readingRuns: savedSpans.readingRuns }
              : readingRuns.length > 1 &&
                  readingRuns.every((run) => run.kind === "text")
                ? {
                    readingRuns: readingRuns.map((run) => ({
                      text: run.text,
                      styles: run.styles,
                    })),
                  }
                : {}),
          },
        };
      });
    }
  }
  // Microsoft Word HTML uses mso-tab-count on spans containing NBSP filler.
  // Only interpret a bounded integer; never execute or import arbitrary CSS.
  if (element.tagName === "SPAN") {
    const raw = element.getAttribute("style") ?? "";
    const count = /(?:^|;)\s*mso-tab-count\s*:\s*(\d+)\s*(?:;|$)/i.exec(raw);
    if (count && /^\s*$/u.test(element.textContent ?? "")) {
      const n = Number(count[1]);
      if (n > 0 && n <= 64)
        return [createEditorStyledRun("\t".repeat(n), nextStyle)];
    }
  }
  const childRuns: EditorTextRun[] = [];
  for (const child of Array.from(element.childNodes)) {
    childRuns.push(...collectInlineRuns(child, nextStyle));
  }
  return childRuns;
}

/** Tags that map to a single editor paragraph. */
export function isParagraphTag(tagName: string): boolean {
  return (
    tagName === "P" ||
    tagName === "DIV" ||
    tagName === "LI" ||
    /^H[1-6]$/.test(tagName)
  );
}

/** Returns the list kind for `<ul>`/`<ol>`, or `null` for other tags. */
export function listKindForTag(
  tagName: string,
): EditorParagraphListStyle["kind"] | null {
  if (tagName === "UL") return "bullet";
  if (tagName === "OL") return "ordered";
  return null;
}
