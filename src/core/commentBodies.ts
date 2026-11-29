import type { EditorBlockNode } from "./model.js";
import { getParagraphText } from "./model.js";
import { serializeParagraphRunsToHtml } from "./html/htmlTextSerializer.js";

function blockText(block: EditorBlockNode): string {
  if (block.type === "paragraph") {
    return getParagraphText(block);
  }
  return block.rows
    .map((row): string =>
      row.cells
        .map((cell): string => getCommentBlocksText(cell.blocks))
        .join("\t"),
    )
    .join("\n");
}

/**
 * Plain-text projection of a rich comment body. Keeps the existing comment UI
 * and compatibility APIs working while the source body stays available as
 * blocks for lossless DOCX round-trips.
 */
export function getCommentBlocksText(blocks: EditorBlockNode[]): string {
  return blocks.map(blockText).join("\n");
}

/**
 * HTML for a contenteditable comment editor. Only flat paragraph bodies are
 * representable there; imported table/complex bodies stay read-only so their
 * structure is never silently flattened by an edit.
 */
export function serializeCommentBlocksToHtml(
  blocks: readonly EditorBlockNode[] | undefined,
): string | undefined {
  if (
    !blocks ||
    blocks.length === 0 ||
    blocks.some((b) => b.type !== "paragraph")
  ) {
    return undefined;
  }
  return blocks
    .map((block) =>
      block.type === "paragraph"
        ? `<p>${serializeParagraphRunsToHtml(block.runs)}</p>`
        : "",
    )
    .join("");
}
