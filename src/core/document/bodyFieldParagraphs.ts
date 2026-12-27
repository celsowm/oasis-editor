import type {
  EditorBlockNode,
  EditorDocument,
  EditorParagraphNode,
} from "@/core/model.js";
import { getDocumentSections } from "@/core/model.js";

interface BodyFieldParagraph {
  paragraph: EditorParagraphNode;
  sectionIndex: number;
  scope: number;
}

/** Main-story order for SEQ, selection and bookmarks. A cell owns its own
 * field markers, and a nested table interrupts the surrounding paragraph run. */
export function collectBodyFieldParagraphs(
  document: EditorDocument,
): BodyFieldParagraph[] {
  const body: BodyFieldParagraph[] = [];
  let scope = 0;
  const visit = (
    blocks: readonly EditorBlockNode[],
    sectionIndex: number,
  ): void => {
    for (const block of blocks) {
      if (block.type === "paragraph") {
        body.push({ paragraph: block, sectionIndex, scope });
        continue;
      }
      for (const row of block.rows) {
        for (const cell of row.cells) {
          scope++;
          visit(cell.blocks, sectionIndex);
        }
      }
      scope++;
    }
  };
  getDocumentSections(document).forEach((section, index) =>
    visit(section.blocks, index),
  );
  return body;
}
