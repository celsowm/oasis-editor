import type { EditorDocument } from "@/core/model.js";
import {
  buildListLabels,
  getBlockParagraphs,
  getDocumentSections,
  resolveParagraphList,
} from "@/core/model.js";

// A Han ideograph or kana letter counts individually. Other words are
// whitespace-delimited tokens containing a letter or digit.
const cjkLetter = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
const wordCharacter = /[\p{L}\p{N}]/u;

function bodyWordCount(text: string): number {
  let words = 0;
  let insideWord = false;
  for (const char of text) {
    if (char === "\uFFFC" || /\s/u.test(char)) {
      insideWord = false;
    } else if (wordCharacter.test(char) && char !== "ﾞ" && char !== "ﾟ") {
      if (cjkLetter.test(char)) {
        words++;
        insideWord = false;
      } else if (!insideWord) {
        words++;
        insideWord = true;
      }
    }
  }
  return words;
}

/** Statistics for the main document story, including nested table cells. */
export function getBodyStatistics(document: EditorDocument): {
  words: number;
  paragraphs: number;
} {
  const labels = buildListLabels(document);
  let paragraphs = 0;
  let words = 0;
  for (const section of getDocumentSections(document)) {
    for (const block of section.blocks) {
      for (const paragraph of getBlockParagraphs(block)) {
        paragraphs++;
        const text = paragraph.runs
          .map((run) => {
            if (run.kind === "fieldInstruction" || run.kind === "fieldChar")
              return "";
            if (
              run.kind === "text" ||
              run.kind === "field" ||
              run.kind === "ruby"
            )
              return run.text;
            return "\uFFFC";
          })
          .join("");
        words += bodyWordCount(text);
        if (
          resolveParagraphList(paragraph, document.styles)?.kind === "ordered"
        ) {
          const label = labels.get(paragraph.id) ?? "";
          words += label
            .split(/\s+/u)
            .filter((token) => wordCharacter.test(token)).length;
        }
      }
    }
  }
  return { words, paragraphs };
}
