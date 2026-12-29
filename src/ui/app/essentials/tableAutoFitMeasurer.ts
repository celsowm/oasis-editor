import type { TableAutoFitMeasurer } from "@/core/commands/table.js";
import {
  getActiveSectionIndex,
  getLayoutPageSettings,
  getPageContentWidth,
  type EditorParagraphNode,
  type EditorState,
} from "@/core/model.js";
import { resolveHorizontalCellChromePx } from "@/app/controllers/tableResize/tableResizeConstraints.js";
import { pxToPt } from "@/app/controllers/tableResize/tableResizeUnits.js";
import {
  measureParagraphMaxContentWidthPx,
  measureParagraphMinContentWidthPx,
} from "@/ui/textMeasurement.js";

/**
 * Builds the measurer AutoFit needs from the real text measurement pipeline.
 * Only paragraph content sizes a column; other blocks (nested tables) fall
 * back to the cell chrome and are sized by their own layout.
 */
export function createTableAutoFitMeasurer(
  state: EditorState,
): TableAutoFitMeasurer {
  const sections = state.document.sections;
  const settings =
    sections?.[getActiveSectionIndex(state)]?.pageSettings ??
    state.document.pageSettings;
  const pageWidthPx = settings
    ? getPageContentWidth(
        getLayoutPageSettings(settings, state.document.settings),
      )
    : 624;
  const styles = state.document.styles;
  return {
    availableWidthPt: pxToPt(Math.max(1, pageWidthPx)),
    measureCell: (cell): { min: number; max: number } => {
      const paragraphs = cell.blocks.filter(
        (block): block is EditorParagraphNode => block.type === "paragraph",
      );
      const chrome = resolveHorizontalCellChromePx(cell);
      const min = Math.max(
        1,
        ...paragraphs.map((paragraph): number =>
          measureParagraphMinContentWidthPx(paragraph, styles),
        ),
      );
      const max = Math.max(
        1,
        ...paragraphs.map((paragraph): number =>
          measureParagraphMaxContentWidthPx(paragraph, styles),
        ),
      );
      return {
        min: pxToPt((cell.style?.noWrap ? max : min) + chrome),
        max: pxToPt(max + chrome),
      };
    },
  };
}
