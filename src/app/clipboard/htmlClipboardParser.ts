import { createEditorStyledRun } from "@/core/editorState.js";
import {
  type EditorParagraphListStyle,
  type EditorTextRun,
  getRunImage,
} from "@/core/model.js";
import type { EditorClipboardParagraphSpec } from "@/core/commands/clipboard.js";
import { cloneStyle } from "@/core/textStyle/textStyleMutations.js";
import { cloneRubyData } from "@/core/document/cloneRuby.js";
import { parseParagraphStyle } from "@/core/html/htmlStyleParser.js";
import {
  collectInlineRuns,
  isParagraphTag,
  listKindForTag,
} from "@/core/html/htmlBlockWalker.js";

export function parseEditorClipboardHtmlWithDom(
  html: string,
): EditorClipboardParagraphSpec[] {
  if (typeof document === "undefined" || html.trim().length === 0) {
    return [];
  }

  const template = document.createElement("template");
  template.innerHTML = html;

  const paragraphs: EditorClipboardParagraphSpec[] = [];
  const rootNodes = Array.from(template.content.childNodes);

  const appendParagraph = (
    element: Element | null,
    runs: EditorTextRun[],
    list?: EditorParagraphListStyle,
  ): void => {
    const fallbackRuns = runs.length > 0 ? runs : [createEditorStyledRun("")];
    paragraphs.push({
      runs: fallbackRuns.map((run) => {
        const image = getRunImage(run);
        return {
          text: run.text,
          styles: cloneStyle(run.styles),
          image: image ? { ...image } : undefined,
          ruby: run.kind === "ruby" ? cloneRubyData(run.ruby) : undefined,
        };
      }),
      style: element ? parseParagraphStyle(element) : undefined,
      list,
    });
  };

  const processList = (
    element: Element,
    kind: EditorParagraphListStyle["kind"],
  ): void => {
    for (const child of Array.from(element.children)) {
      if (child.tagName !== "LI") {
        continue;
      }
      appendParagraph(child, collectInlineRuns(child, undefined), {
        kind,
        level: 0,
      });
    }
  };

  for (const node of rootNodes) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? "";
      if (text.trim().length > 0) {
        appendParagraph(null, [createEditorStyledRun(text)]);
      }
      continue;
    }

    if (node.nodeType !== Node.ELEMENT_NODE) {
      continue;
    }

    const element = node as Element;
    const listKind = listKindForTag(element.tagName);
    if (listKind) {
      processList(element, listKind);
      continue;
    }

    if (isParagraphTag(element.tagName)) {
      appendParagraph(
        element,
        collectInlineRuns(element, undefined),
        element.tagName === "LI" ? { kind: "bullet", level: 0 } : undefined,
      );
      continue;
    }

    const inlineRuns = collectInlineRuns(element, undefined);
    if (inlineRuns.length > 0) {
      appendParagraph(null, inlineRuns);
    }
  }

  return paragraphs;
}
