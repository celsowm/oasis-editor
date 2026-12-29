import type {
  EditorBlockNode,
  EditorParagraphNode,
  EditorParagraphStyle,
  EditorSection,
} from "@/core/model.js";

const copies = new WeakMap<
  EditorParagraphNode,
  Map<NonNullable<EditorSection["lineGrid"]>, EditorParagraphNode>
>();

function isGridEligible(paragraph: EditorParagraphNode): boolean {
  const style = paragraph.style;
  if (style?.lineGridPitch) return false;
  if (style?.snapToGrid === false) return false;
  if (style?.styleId && /heading/i.test(style.styleId)) return false;
  return (style?.lineRule ?? "auto") === "auto";
}

function withGrid(
  paragraph: EditorParagraphNode,
  grid: NonNullable<EditorSection["lineGrid"]>,
): EditorParagraphNode {
  let byGrid = copies.get(paragraph);
  if (!byGrid) copies.set(paragraph, (byGrid = new Map()));
  let copy = byGrid.get(grid);
  if (!copy) {
    copy = {
      ...paragraph,
      style: {
        ...(paragraph.style ?? {}),
        lineGridPitch: grid.pitch,
        lineGridType: grid.type as EditorParagraphStyle["lineGridType"],
        gridCharSpace: grid.charSpace,
      },
    };
    byGrid.set(grid, copy);
  }
  return copy;
}

/**
 * The section's blocks with its `w:docGrid` pitch applied to eligible
 * paragraphs that carry none (inserted after import). Copies are
 * cached per paragraph so layout caches keyed by identity keep working.
 */
export function applySectionLineGrid(
  section: EditorSection,
  adjustLineHeightInTable = true,
): EditorBlockNode[] {
  if (!section.lineGrid || section.lineGrid.pitch <= 0) return section.blocks;
  const grid = section.lineGrid;
  function apply(blocks: EditorBlockNode[]): EditorBlockNode[] {
    const result = blocks.map((block): EditorBlockNode => {
      if (block.type === "paragraph") {
        return isGridEligible(block) ? withGrid(block, grid) : block;
      }
      if (!adjustLineHeightInTable) return block;
      const rows = block.rows.map((row) => {
        const cells = row.cells.map((cell) => {
          const children = apply(cell.blocks);
          return children === cell.blocks
            ? cell
            : { ...cell, blocks: children };
        });
        return cells.some((cell, index) => cell !== row.cells[index])
          ? { ...row, cells }
          : row;
      });
      return rows.some((row, index) => row !== block.rows[index])
        ? { ...block, rows }
        : block;
    });
    return result.some((block, index) => block !== blocks[index])
      ? result
      : blocks;
  }
  return apply(section.blocks);
}
