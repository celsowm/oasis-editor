import {
  getDocumentParagraphs,
  getPageBodyBottom,
  getPageBodyTop,
  getPageContentWidth,
  getPageColumnRects,
  getPageHeaderZoneTop,
  type EditorEditingZone,
} from "@/core/model.js";
import type { PlacedObjectPlacement } from "@/layoutProjection/objectScene.js";
import { pageBodyLayout } from "@/layoutProjection/sectionBodyFlow.js";
import { turnSectionSnapshot } from "./sectionSnapshot.js";
import { collectFloatingChartPlacements } from "./canvasChartPlacements.js";
import { hasFloatingNativeCharts } from "@/layoutProjection/floatingNativeCharts.js";
import { buildObjectScene } from "@/layoutProjection/objectScene.js";
import { compareFloatingStackOrder } from "@/layoutProjection/floatingStacking.js";
import { FOOTNOTE_MARKER_GUTTER_PX } from "@/layoutProjection/index.js";
import {
  collectSnapshotParagraph,
  collectSnapshotTable,
  type SnapshotWalkContext,
} from "./canvasSnapshotWalkers.js";

import type {
  CanvasSnapshotParagraph,
  CanvasSnapshotInlineImage,
  CanvasSnapshotFloatingTextBox,
  CanvasSnapshotFloatingImage,
  CanvasSnapshotInlineTextBox,
  CanvasSnapshotFloatingTable,
  CanvasSnapshotPage,
  CanvasLayoutSnapshot,
  BuildCanvasLayoutSnapshotOptions,
} from "./canvasSnapshotTypes.js";
export type {
  ResolveTextBoxRenderHeight,
  CanvasSnapshotSlot,
  CanvasSnapshotLine,
  CanvasSnapshotTableCellInfo,
  CanvasSnapshotParagraph,
  CanvasSnapshotInlineImage,
  CanvasSnapshotFloatingTextBox,
  CanvasSnapshotFloatingImage,
  CanvasSnapshotInlineTextBox,
  CanvasSnapshotFloatingTable,
  CanvasSnapshotPage,
  CanvasLayoutSnapshot,
  BuildCanvasLayoutSnapshotOptions,
} from "./canvasSnapshotTypes.js";

function getCanvasPageElements(surface: HTMLElement): HTMLElement[] {
  const pages = Array.from(
    surface.querySelectorAll<HTMLElement>(
      '[data-renderer="canvas"][data-page-index]',
    ),
  );
  return pages.sort((a, b): number => {
    const left = Number(a.dataset.pageIndex ?? "0");
    const right = Number(b.dataset.pageIndex ?? "0");
    return left - right;
  });
}

/**
 * Coordinate contract ("screen-anchored local" space)
 * ----------------------------------------------------
 * The document layer (`.oasis-editor-editor-scroll-content`) is scaled with a
 * CSS `transform: scale(z)` and `transform-origin: top left`, so the layer's
 * local origin (0,0) maps to `surfaceRect.{left,top}` on screen and a child at
 * screen distance `d` from that origin sits at local `d / z`.
 *
 * Every coordinate in this snapshot is emitted as `surfaceRect.origin +
 * offsetLocal`, where `offsetLocal` is in unscaled (pre-transform) CSS px — the
 * same units the canvas draws in and the same units overlays use inside the
 * scaled layer. To achieve this we divide the only zoom-affected input (the page
 * element's `getBoundingClientRect`, which already reflects the transform) by
 * `z` relative to the surface origin; the model offsets added on top are already
 * unscaled. The result is invariant under zoom.
 *
 * Consumers:
 *  - Overlays (children of the scaled layer) use `value - surfaceRect` to get
 *    `offsetLocal` and let the transform do the visual scaling — no change.
 *  - Hit-testing receives screen-space pointer coords and converts them into
 *    this space at the single entry point (resolveCanvasSurfaceHitAtPoint).
 */
export function buildCanvasLayoutSnapshot(
  options: BuildCanvasLayoutSnapshotOptions,
): CanvasLayoutSnapshot | null {
  const { surface, state, documentLayout } = options;
  const zoomFactor =
    options.zoomFactor && options.zoomFactor > 0 ? options.zoomFactor : 1;
  const canvasPages = getCanvasPageElements(surface);
  if (documentLayout.pages.length === 0 || canvasPages.length === 0) {
    return null;
  }
  const canvasPageByIndex = new Map(
    canvasPages.map(
      (page): readonly [number, HTMLElement] =>
        [Number(page.dataset.pageIndex ?? "-1"), page] as const,
    ),
  );

  const paragraphs = getDocumentParagraphs(state.document);
  const paragraphIndexById = new Map(
    paragraphs.map(
      (paragraph, index): readonly [string, number] =>
        [paragraph.id, index] as const,
    ),
  );
  const surfaceRect = surface.getBoundingClientRect();
  const snapshotPages: CanvasSnapshotPage[] = [];
  const snapshotParagraphs: CanvasSnapshotParagraph[] = [];
  const chartPlacements: PlacedObjectPlacement[] = [];
  const smartArtPlacements: PlacedObjectPlacement[] = [];
  const floatingChartPlacements: PlacedObjectPlacement[] = [];
  const hasOpaqueObjects = hasFloatingNativeCharts(state.document);
  const inlineImages: CanvasSnapshotInlineImage[] = [];
  const floatingImages: CanvasSnapshotFloatingImage[] = [];
  const inlineTextBoxes: CanvasSnapshotInlineTextBox[] = [];
  const floatingTextBoxes: CanvasSnapshotFloatingTextBox[] = [];
  const floatingTables: CanvasSnapshotFloatingTable[] = [];
  const unsupportedRegions: CanvasLayoutSnapshot["unsupportedRegions"] = [];

  for (const page of documentLayout.pages) {
    const pageElement = canvasPageByIndex.get(page.index) ?? null;
    if (!pageElement) {
      continue;
    }

    // The DOM rect already reflects the CSS `transform: scale(z)`. Re-express it
    // in unscaled local space anchored at the surface origin so the model offsets
    // added downstream (which are unscaled) compose correctly. At z=1 this is a
    // no-op; see the coordinate contract above.
    const rawPageRect = pageElement.getBoundingClientRect();
    const pageRect = {
      left:
        surfaceRect.left + (rawPageRect.left - surfaceRect.left) / zoomFactor,
      top: surfaceRect.top + (rawPageRect.top - surfaceRect.top) / zoomFactor,
      width: rawPageRect.width / zoomFactor,
      height: rawPageRect.height / zoomFactor,
    };
    const bodyTop = page.bodyTop ?? getPageBodyTop(page.pageSettings);
    const bodyBottom = page.bodyBottom ?? getPageBodyBottom(page.pageSettings);
    const headerTop = page.headerTop ?? getPageHeaderZoneTop(page.pageSettings);
    const footerTop =
      page.footerTop ?? page.bodyBottom ?? getPageBodyBottom(page.pageSettings);
    const snapshotPage: CanvasSnapshotPage = {
      index: page.index,
      left: pageRect.left,
      top: pageRect.top,
      width: pageRect.width,
      height: pageRect.height,
      bodyTop,
      bodyBottom,
      footerTop,
      footnoteTop: page.footnoteTop,
      footnoteSeparatorTop: page.footnoteSeparatorTop,
    };
    snapshotPages.push(snapshotPage);
    if (hasOpaqueObjects) {
      floatingChartPlacements.push(
        ...collectFloatingChartPlacements(page, state.document, pageRect),
      );
    }

    const contentLeft =
      pageRect.left +
      page.pageSettings.margins.left +
      page.pageSettings.margins.gutter;
    const contentWidth = getPageContentWidth(page.pageSettings);

    const walkContext: SnapshotWalkContext = {
      state,
      page,
      pageRect,
      paragraphIndexById,
      snapshotParagraphs,
      chartPlacements,
      smartArtPlacements,
      inlineImages,
      floatingImages,
      inlineTextBoxes,
      floatingTextBoxes,
      floatingTables,
      unsupportedRegions,
    };

    const collectParagraphBlock = (
      zone: EditorEditingZone,
      blocks: typeof page.blocks,
      startTop: number,
      options: {
        footnoteId?: string;
        footnoteIdForBlock?: (
          block: (typeof page.blocks)[number],
        ) => string | undefined;
        contentLeft?: number;
        contentWidth?: number;
        blockGap?: number;
        columnRects?: { left: number; width: number }[];
      } = {},
    ): void => {
      let cursorY = startTop;
      let blockContentLeft = options.contentLeft ?? contentLeft;
      let blockContentWidth = options.contentWidth ?? contentWidth;
      // Multi-column body: each block carries its column index; when it changes
      // we restart the vertical cursor at the body top and shift X to that
      // column's rect. All downstream geometry (caret slots, hit-testing,
      // images, tables) is derived from blockContentLeft/Width, so columns work
      // through this single placement change.
      const columnRects = getPageColumnRects(walkContext.page.pageSettings);
      let lastColumnIndex: number | undefined;
      const explicitColumnCursors = new Map<number, number>();
      for (const block of blocks) {
        if (options.columnRects && block.columnIndex !== undefined) {
          const rect =
            options.columnRects[block.columnIndex] ?? options.columnRects[0]!;
          blockContentLeft = rect.left;
          blockContentWidth = rect.width;
          cursorY = explicitColumnCursors.get(block.columnIndex) ?? startTop;
        } else if (
          block.columnIndex !== undefined &&
          block.columnIndex !== lastColumnIndex
        ) {
          lastColumnIndex = block.columnIndex;
          const rect = columnRects[block.columnIndex] ?? columnRects[0]!;
          blockContentLeft = pageRect.left + rect.left;
          blockContentWidth = rect.width;
          cursorY = startTop;
        }
        const blockFootnoteId =
          options.footnoteIdForBlock?.(block) ?? options.footnoteId;
        const walkArgs = {
          zone,
          block,
          blockContentLeft,
          blockContentWidth,
          cursorY,
          startTop,
          blockFootnoteId,
        };
        if (block.sourceBlock.type === "paragraph" && block.layout) {
          collectSnapshotParagraph(walkContext, walkArgs);
        } else if (block.sourceBlock.type === "table") {
          collectSnapshotTable(walkContext, walkArgs);
        }
        if (options.columnRects && block.columnIndex !== undefined) {
          explicitColumnCursors.set(
            block.columnIndex,
            cursorY +
              Math.max(0, block.estimatedHeight) +
              (options.blockGap ?? 0),
          );
        } else {
          cursorY +=
            Math.max(0, block.estimatedHeight) + (options.blockGap ?? 0);
        }
      }
    };

    collectParagraphBlock(
      "header",
      page.headerBlocks ?? [],
      pageRect.top + headerTop,
    );
    const body = pageBodyLayout(page);
    const firstParagraph = snapshotParagraphs.length;
    if (page.bodyFlow) {
      walkContext.page = { ...page, pageSettings: body.settings };
      walkContext.pageRect = {
        ...pageRect,
        width: body.settings.width,
        height: body.settings.height,
      };
    }
    collectParagraphBlock("main", page.blocks, pageRect.top + body.top, {
      contentLeft: pageRect.left + body.left,
      contentWidth: body.width,
    });
    if (page.bodyFlow) {
      walkContext.page = page;
      walkContext.pageRect = pageRect;
      turnSectionSnapshot(walkContext, firstParagraph);
    }
    if (page.footnoteBlocks && page.footnoteTop !== undefined) {
      const footnoteReferenceIds = page.footnoteReferenceIds ?? [];
      const footnoteColumnCount = Math.max(1, page.footnoteColumns ?? 1);
      const footnoteColumnGap = 18;
      const footnoteColumnWidth =
        footnoteColumnCount > 1
          ? Math.max(
              24,
              (contentWidth - footnoteColumnGap * (footnoteColumnCount - 1)) /
                footnoteColumnCount,
            )
          : contentWidth;
      const footnoteColumnRects =
        footnoteColumnCount > 1
          ? Array.from({ length: footnoteColumnCount }, (_, column) => ({
              left:
                contentLeft +
                column * (footnoteColumnWidth + footnoteColumnGap) +
                FOOTNOTE_MARKER_GUTTER_PX,
              width: Math.max(
                24,
                footnoteColumnWidth - FOOTNOTE_MARKER_GUTTER_PX,
              ),
            }))
          : undefined;
      if (page.footnoteSeparatorBlocks?.length) {
        collectParagraphBlock(
          "footnote",
          page.footnoteSeparatorBlocks,
          pageRect.top + (page.footnoteSeparatorTop ?? page.footnoteTop),
          {
            contentLeft,
            contentWidth,
            blockGap: 2,
          },
        );
      }
      collectParagraphBlock(
        "footnote",
        page.footnoteBlocks,
        pageRect.top + page.footnoteTop,
        {
          footnoteIdForBlock: (block): string | undefined =>
            footnoteReferenceIds.find((footnoteId): boolean =>
              block.blockId.startsWith(`${footnoteId}:`),
            ),
          contentLeft: contentLeft + FOOTNOTE_MARKER_GUTTER_PX,
          contentWidth: Math.max(24, contentWidth - FOOTNOTE_MARKER_GUTTER_PX),
          blockGap: 2,
          ...(footnoteColumnRects ? { columnRects: footnoteColumnRects } : {}),
        },
      );
    }
    collectParagraphBlock(
      "footer",
      page.footerBlocks ?? [],
      pageRect.top + footerTop,
    );
  }

  const paragraphsById = new Map<string, CanvasSnapshotParagraph[]>();
  for (const paragraph of snapshotParagraphs) {
    const current = paragraphsById.get(paragraph.paragraphId) ?? [];
    current.push(paragraph);
    paragraphsById.set(paragraph.paragraphId, current);
  }
  for (const [paragraphId, entries] of paragraphsById.entries()) {
    entries.sort((left, right): number => {
      if (left.pageIndex !== right.pageIndex)
        return left.pageIndex - right.pageIndex;
      if (left.startOffset !== right.startOffset)
        return left.startOffset - right.startOffset;
      return left.top - right.top;
    });
    paragraphsById.set(paragraphId, entries);
  }

  const stackedFloating = [
    ...floatingImages.map((item, order) => ({ item, order })),
    ...floatingTextBoxes.map((item, order) => ({ item, order })),
  ].sort((a, b) =>
    compareFloatingStackOrder(
      { relativeHeight: a.item.relativeHeight, order: a.order },
      { relativeHeight: b.item.relativeHeight, order: b.order },
    ),
  );
  for (const [stackOrder, entry] of stackedFloating.entries()) {
    entry.item.stackOrder = stackOrder;
  }
  floatingImages.sort((a, b) => (a.stackOrder ?? 0) - (b.stackOrder ?? 0));
  floatingTextBoxes.sort((a, b) => (a.stackOrder ?? 0) - (b.stackOrder ?? 0));

  return {
    surfaceRect,
    pages: snapshotPages,
    paragraphs: snapshotParagraphs,
    paragraphsById,
    inlineCharts: buildObjectScene(chartPlacements),
    inlineSmartArts: buildObjectScene(smartArtPlacements),
    floatingCharts: buildObjectScene(floatingChartPlacements),
    inlineImages,
    floatingImages,
    inlineTextBoxes,
    floatingTextBoxes,
    floatingTables,
    unsupportedRegions,
  };
}
