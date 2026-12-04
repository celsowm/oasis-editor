import type {
  EditorBlockNode,
  EditorParagraphNode,
  EditorSection,
} from "@/core/model.js";

const IMPLICIT_SINGLE_LINE_HEIGHT = 1.1;

const copies = new WeakMap<
  EditorParagraphNode,
  Map<number, EditorParagraphNode>
>();

function isGridEligible(paragraph: EditorParagraphNode): boolean {
  const style = paragraph.style;
  if (style?.lineGridPitch) return false;
  if (style?.snapToGrid === false) return false;
  if (style?.styleId && /heading/i.test(style.styleId)) return false;
  if (style?.lineHeight === undefined) return true;
  return (
    style.lineHeight === IMPLICIT_SINGLE_LINE_HEIGHT &&
    (style.lineRule ?? "auto") === "auto"
  );
}

function withGrid(
  paragraph: EditorParagraphNode,
  pitch: number,
  type: string | null | undefined,
): EditorParagraphNode {
  let byPitch = copies.get(paragraph);
  if (!byPitch) copies.set(paragraph, (byPitch = new Map()));
  let copy = byPitch.get(pitch);
  if (!copy) {
    copy = {
      ...paragraph,
      style: {
        ...(paragraph.style ?? {}),
        lineGridPitch: pitch,
        lineGridType: type as EditorParagraphNode["style"] extends infer S
          ? S extends { lineGridType?: infer T }
            ? T
            : never
          : never,
      },
    };
    byPitch.set(pitch, copy);
  }
  return copy;
}

/**
 * The section's blocks with its `w:docGrid` pitch applied to eligible
 * top-level paragraphs that carry none (inserted after import). Copies are
 * cached per paragraph so layout caches keyed by identity keep working.
 */
export function applySectionLineGrid(
  section: EditorSection,
): EditorBlockNode[] {
  const grid = section.lineGrid;
  if (!grid || grid.pitch <= 0) return section.blocks;
  let changed = false;
  const blocks = section.blocks.map((block): EditorBlockNode => {
    if (block.type !== "paragraph" || !isGridEligible(block)) return block;
    changed = true;
    return withGrid(block, grid.pitch, grid.type);
  });
  return changed ? blocks : section.blocks;
}
