import type { EditorDocument, EditorParagraphNode } from "@/core/model.js";
import { collectBodyFieldParagraphs } from "./bodyFieldParagraphs.js";
import {
  parseCitationInstruction,
  type CitationField,
} from "./bibliographyFormat.js";

export interface BibliographyCitationScan {
  /** Citation tags in first-appearance order. */
  citedTags: string[];
  /** Citation tag to one-based document citation number. */
  order: Map<string, number>;
}

function citationTags(citation: CitationField): string[] {
  return [citation.tag, ...citation.additionalTags];
}

function recordTags(
  tags: readonly string[],
  order: Map<string, number>,
  citedTags: string[],
): void {
  for (const tag of tags) {
    if (order.has(tag)) continue;
    order.set(tag, order.size + 1);
    citedTags.push(tag);
  }
}

function scanParagraph(
  paragraph: EditorParagraphNode,
  order: Map<string, number>,
  citedTags: string[],
): void {
  const stack: { raw: string; inResult: boolean }[] = [];
  for (const run of paragraph.runs) {
    if (run.kind === "fieldChar") {
      if (run.fieldChar.kind === "begin") {
        stack.push({ raw: "", inResult: false });
      } else if (run.fieldChar.kind === "separate") {
        const current = stack.at(-1);
        if (current) current.inResult = true;
      } else if (run.fieldChar.kind === "end") {
        const current = stack.pop();
        if (!current) continue;
        const citation = parseCitationInstruction(current.raw);
        if (citation) recordTags(citationTags(citation), order, citedTags);
      }
      continue;
    }
    if (run.kind !== "fieldInstruction") continue;
    const current = stack.at(-1);
    if (!current || current.inResult) continue;
    current.raw += run.fieldInstruction;
  }
}

/** Collect citation tags and numbering in body story order. Only synthetic
 * body paragraphs are scanned; headers/footers and deleted revisions do not
 * contribute to the document bibliography. */
export function scanBibliographyCitations(
  document: EditorDocument,
): BibliographyCitationScan {
  const order = new Map<string, number>();
  const citedTags: string[] = [];
  for (const { paragraph } of collectBodyFieldParagraphs(document)) {
    scanParagraph(paragraph, order, citedTags);
  }
  return { citedTags, order };
}
