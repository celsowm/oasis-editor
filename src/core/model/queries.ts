/**
 * Paragraph-local queries: text/length/offset conversions that operate on a
 * single paragraph node. Document-wide queries live in `documentIndex.ts`.
 */
import type { EditorParagraphNode } from "./types/nodes.js";
import type { EditorPosition } from "./types/selection.js";

export function getParagraphText(paragraph: EditorParagraphNode): string {
  return paragraph.runs.map((run): string => run.text).join("");
}

export function getParagraphLength(paragraph: EditorParagraphNode): number {
  return paragraph.runs.reduce(
    (length, run): number => length + run.text.length,
    0,
  );
}

export function getRunIndex(
  paragraph: EditorParagraphNode,
  runId: string,
): number {
  const index = paragraph.runs.findIndex((run): boolean => run.id === runId);
  return index === -1 ? 0 : index;
}

export function getRunStartOffset(
  paragraph: EditorParagraphNode,
  runId: string,
): number {
  let offset = 0;
  for (const run of paragraph.runs) {
    if (run.id === runId) {
      return offset;
    }
    offset += run.text.length;
  }
  return 0;
}

export function paragraphOffsetToPosition(
  paragraph: EditorParagraphNode,
  paragraphOffset: number,
): EditorPosition {
  const maxOffset = Math.max(
    0,
    Math.min(paragraphOffset, getParagraphLength(paragraph)),
  );
  let consumed = 0;

  for (const run of paragraph.runs) {
    const nextConsumed = consumed + run.text.length;
    if (maxOffset <= nextConsumed) {
      return {
        paragraphId: paragraph.id,
        runId: run.id,
        offset: maxOffset - consumed,
      };
    }
    consumed = nextConsumed;
  }

  const fallbackRun = paragraph.runs[paragraph.runs.length - 1];
  return {
    paragraphId: paragraph.id,
    runId: fallbackRun.id,
    offset: fallbackRun.text.length,
  };
}

export function positionToParagraphOffset(
  paragraph: EditorParagraphNode,
  position: EditorPosition,
): number {
  const runIndex = getRunIndex(paragraph, position.runId);
  let offset = 0;

  for (let index = 0; index < runIndex; index += 1) {
    offset += paragraph.runs[index]?.text.length ?? 0;
  }

  const activeRun = paragraph.runs[runIndex];
  return (
    offset + Math.max(0, Math.min(position.offset, activeRun?.text.length ?? 0))
  );
}

/** The visible offset of a group of zero-width OOXML field controls. */
export function hasFieldBoundaryAtOffset(
  paragraph: EditorParagraphNode,
  offset: number,
): boolean {
  let consumed = 0;
  for (const run of paragraph.runs) {
    if (consumed > offset) return false;
    if (
      consumed === offset &&
      run.text.length === 0 &&
      (run.kind === "fieldChar" || run.kind === "fieldInstruction")
    )
      return true;
    consumed += run.text.length;
  }
  return false;
}

/** Affinity is meaningful only at an existing invisible control group. */
export function paragraphOffsetToFieldPosition(
  paragraph: EditorParagraphNode,
  offset: number,
  affinity?: EditorPosition["fieldBoundaryAffinity"],
): EditorPosition {
  const position = paragraphOffsetToPosition(paragraph, offset);
  if (affinity && hasFieldBoundaryAtOffset(paragraph, offset)) {
    position.fieldBoundaryAffinity = affinity;
  }
  return position;
}
