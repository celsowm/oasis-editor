import type {
  EditorBlockNode,
  EditorDocument,
  EditorSection,
  EditorTableCellNode,
  EditorTableRowNode,
  EditorTextRun,
} from "@/core/model.js";

const storyKeys = [
  "blocks",
  "header",
  "firstPageHeader",
  "evenPageHeader",
  "footer",
  "firstPageFooter",
  "evenPageFooter",
] as const satisfies readonly (keyof EditorSection)[];

interface ContentControlVisitor {
  block?: (block: EditorBlockNode) => EditorBlockNode;
  row?: (row: EditorTableRowNode) => void;
  cell?: (cell: EditorTableCellNode) => void;
}

function mapChanged<T>(items: T[], visit: (item: T) => T): T[] {
  const next = items.map(visit);
  return next.some((item, index) => item !== items[index]) ? next : items;
}

/** Visit the modeled Word stories, including tables and text boxes. */
export function traverseContentControlStories(
  document: EditorDocument,
  visitor: ContentControlVisitor,
): EditorDocument {
  const visited = new WeakMap<EditorBlockNode[], EditorBlockNode[]>();
  const visitBlocks = (blocks: EditorBlockNode[]): EditorBlockNode[] => {
    const cached = visited.get(blocks);
    if (cached) return cached;
    const next = mapChanged(blocks, (original) => {
      const block = visitor.block?.(original) ?? original;
      if (block.type === "paragraph") {
        const runs = mapChanged(block.runs, (run): EditorTextRun => {
          if (run.kind !== "textBox") return run;
          const inner = visitBlocks(run.textBox.blocks);
          return inner === run.textBox.blocks
            ? run
            : { ...run, textBox: { ...run.textBox, blocks: inner } };
        });
        return runs === block.runs ? block : { ...block, runs };
      }
      const rows = mapChanged(block.rows, (row) => {
        visitor.row?.(row);
        const cells = mapChanged(row.cells, (cell) => {
          visitor.cell?.(cell);
          const inner = visitBlocks(cell.blocks);
          return inner === cell.blocks ? cell : { ...cell, blocks: inner };
        });
        return cells === row.cells ? row : { ...row, cells };
      });
      return rows === block.rows ? block : { ...block, rows };
    });
    visited.set(blocks, next);
    return next;
  };
  const sections =
    document.sections &&
    mapChanged(document.sections, (section) => {
      let next = section;
      for (const key of storyKeys) {
        const blocks = section[key];
        if (!blocks) continue;
        const replacement = visitBlocks(blocks);
        if (replacement !== blocks) next = { ...next, [key]: replacement };
      }
      return next;
    });
  const visitNotes = <
    T extends { items: Record<string, { blocks: EditorBlockNode[] }> },
  >(
    notes: T | undefined,
  ): T | undefined => {
    if (!notes) return notes;
    let items = notes.items;
    for (const [id, note] of Object.entries(notes.items)) {
      const blocks = visitBlocks(note.blocks);
      if (blocks === note.blocks) continue;
      if (items === notes.items) items = { ...items };
      items[id] = { ...note, blocks };
    }
    return items === notes.items ? notes : { ...notes, items };
  };
  const footnotes = visitNotes(document.footnotes);
  const endnotes = visitNotes(document.endnotes);
  return sections === document.sections &&
    footnotes === document.footnotes &&
    endnotes === document.endnotes
    ? document
    : { ...document, sections, footnotes, endnotes };
}
