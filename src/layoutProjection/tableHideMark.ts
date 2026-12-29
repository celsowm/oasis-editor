import type {
  EditorLayoutLine,
  EditorLayoutParagraph,
  EditorParagraphNode,
  EditorTableCellNode,
} from "@/core/model.js";
import { isInlineObjectRun } from "@/core/model.js";

export interface HideMarkLastParagraph {
  paragraph: EditorParagraphNode;
  blockIndex: number;
  empty: boolean;
}

/** An empty paragraph is one with no text and no inline object runs. */
export function isParagraphEmptyForHideMark(
  paragraph: EditorParagraphNode,
): boolean {
  return paragraph.runs.every(
    (run): boolean =>
      !isInlineObjectRun(run) &&
      (run.kind === "text" || run.kind === undefined) &&
      (!run.text || run.text.length === 0),
  );
}

/**
 * When the cell sets `w:hideMark` and its last block is a paragraph, returns
 * that paragraph and whether it is empty. A cell's hidden mark only affects
 * its last paragraph.
 */
export function getHideMarkLastParagraph(
  cell: EditorTableCellNode,
): HideMarkLastParagraph | null {
  if (!cell.style?.hideMark) return null;
  const blockIndex = cell.blocks.length - 1;
  if (blockIndex < 0) return null;
  const last = cell.blocks[blockIndex];
  if (!last || last.type !== "paragraph") return null;
  return {
    paragraph: last,
    blockIndex,
    empty: isParagraphEmptyForHideMark(last),
  };
}

/**
 * The final empty line holding only the paragraph mark after a closing hard
 * line break (`text<w:br/>¶`), or null when the last line has content.
 */
export function findClosingMarkLine(
  layout: Pick<EditorLayoutParagraph, "lines" | "text">,
): EditorLayoutLine | null {
  const { lines, text } = layout;
  if (lines.length < 2) return null;
  const last = lines[lines.length - 1]!;
  if (last.startOffset !== last.endOffset) return null;
  if (last.fragments && last.fragments.length > 0) return null;
  const breakOffset = last.startOffset - 1;
  if (breakOffset < 0 || text[breakOffset] !== "\n") return null;
  return last;
}

export function isRotatedCellTextDirection(
  direction: string | null | undefined,
): boolean {
  return (
    direction === "tbRl" ||
    direction === "tbRlV" ||
    direction === "vert" ||
    direction === "btLr" ||
    direction === "vert270"
  );
}
