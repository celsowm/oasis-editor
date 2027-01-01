import type { SnapshotWalkContext } from "./canvasSnapshotWalkers.js";
import { projectRotatedPoint } from "./verticalText.js";

/** Turn the same logical coordinates used by the body painter into viewport
 * coordinates. Each rotated line retains its own range and caret stops. */
export function turnSectionSnapshot(
  context: SnapshotWalkContext,
  firstParagraph: number,
): void {
  const { page, pageRect } = context;
  const mode = page.bodyFlow?.mode;
  if (!mode) return;
  const box = {
    x: pageRect.left,
    y: pageRect.top,
    width: pageRect.width,
    height: pageRect.height,
  };
  const point = (left: number, top: number): { x: number; y: number } =>
    projectRotatedPoint(box, mode, left - box.x, top - box.y);
  const turnRect = (rect: {
    left: number;
    top: number;
    width: number;
    height: number;
  }): void => {
    const start = point(rect.left, rect.top);
    const end = point(rect.left + rect.width, rect.top + rect.height);
    rect.left = Math.min(start.x, end.x);
    rect.top = Math.min(start.y, end.y);
    const width = rect.width;
    rect.width = rect.height;
    rect.height = width;
  };
  const cells = new Set<object>();
  for (const paragraph of context.snapshotParagraphs.slice(firstParagraph)) {
    turnRect(paragraph);
    if (paragraph.tableCell && !cells.has(paragraph.tableCell)) {
      cells.add(paragraph.tableCell);
      turnRect(paragraph.tableCell);
    }
    paragraph.verticalMode = mode;
    for (const line of paragraph.lines) {
      line.top = paragraph.top;
      line.height = paragraph.height;
      for (const slot of line.slots) {
        const start = point(slot.left, slot.top);
        slot.left = mode === "rotate-cw" ? start.x - slot.height : start.x;
        slot.top = start.y;
        slot.caretWidth = slot.height;
        slot.height = 1;
      }
    }
  }
  for (const items of [
    context.inlineImages,
    context.inlineTextBoxes,
    context.floatingImages,
    context.floatingTextBoxes,
    context.floatingTables,
    context.unsupportedRegions,
  ]) {
    for (const item of items) {
      if (item.pageIndex === page.index && item.zone === "main") turnRect(item);
    }
  }
}
