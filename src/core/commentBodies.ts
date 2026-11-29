import type { EditorBlockNode } from "./model.js";
import { getParagraphText } from "./model.js";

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
