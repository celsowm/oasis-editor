import { pageBodyLayout } from "@/layoutProjection/sectionBodyFlow.js";
import type {
  EditorEditingZone,
  EditorLayoutPage,
  EditorState,
} from "@/core/model.js";
import {
  getPageBodyBottom,
  getPageBodyTop,
  getPageContentWidth,
  getPageColumnRects,
  getPageHeaderZoneTop,
  resolveImageSrc,
} from "@/core/model.js";
import {
  CANVAS_MARGIN_GUIDE_COLOR,
  CANVAS_MUTED_MARK_COLOR,
} from "./canvasTheme.js";
import { PX_PER_POINT } from "@/core/units.js";
import { resolvePageBorderLines } from "@/core/geometry/pageBorderGeometry.js";
import {
  renderBlockList,
  renderFootnoteBlockList,
} from "./canvasBlockPainter.js";
import type { DragPreviewStore } from "./dragPreview.js";
import { defaultDragPreviewStore } from "./dragPreview.js";
import {
  collectPageChartPaint,
  applyChartPaintPreview,
  hasFloatingNativeCharts,
} from "@/layoutProjection/floatingNativeCharts.js";
import { paintNativeChartScene } from "./canvasNativeChartPainter.js";
import { getCachedCanvasImage } from "./canvasImageCache.js";

export function resolveCanvasFooterZoneTop(
  page: Pick<EditorLayoutPage, "pageSettings" | "bodyTop" | "footerTop">,
): number {
  const bodyTop = page.bodyTop ?? getPageBodyTop(page.pageSettings);
  const staticBodyBottom = getPageBodyBottom(page.pageSettings);
  const footerContentTop = page.footerTop ?? staticBodyBottom;
  return Math.max(bodyTop, Math.min(staticBodyBottom, footerContentTop));
}

type CanvasGetter = () => HTMLCanvasElement | undefined;
type PageGetter = () => EditorLayoutPage;
type StateGetter = () => EditorState;

export interface CanvasPageRenderer {
  schedulePaint: () => void;
  invalidatePage: () => void;
  invalidateDecorations: () => void;
  invalidateActiveZone: () => void;
  dispose: () => void;
}

export function createCanvasPageRenderer(options: {
  getCanvas: CanvasGetter;
  getPage: PageGetter;
  getState: StateGetter;
  /**
   * Editor-scoped preview store (Engine 3.0) threaded to the painters.
   * Absent keeps the shared module store.
   */
  dragPreviewStore?: DragPreviewStore;
}): CanvasPageRenderer {
  let lastPaintedPage: EditorLayoutPage | undefined;
  let lastStyles: unknown;
  let lastDesign: unknown;
  let lastShowMargins: boolean | undefined;
  let lastShowParagraphMarks: boolean | undefined;
  let lastShowFieldCodes: boolean | undefined;
  let lastActiveZone: EditorEditingZone | undefined;
  let lastActiveFootnoteId: string | undefined;
  let lastWidth = 0;
  let lastHeight = 0;
  let lastDpr = 0;
  let watermarkImage: HTMLImageElement | undefined;
  let watermarkImageSrc: string | undefined;
  let rafHandle: number | null = null;

  const schedulePaint = (): void => {
    if (rafHandle !== null) return;
    rafHandle = requestAnimationFrame(paint);
  };

  const invalidatePage = (): void => {
    lastPaintedPage = undefined;
  };

  const invalidateDecorations = (): void => {
    lastShowMargins = undefined;
    lastShowParagraphMarks = undefined;
    lastShowFieldCodes = undefined;
  };

  const invalidateActiveZone = (): void => {
    lastActiveZone = undefined;
    lastActiveFootnoteId = undefined;
  };

  const paint = (): void => {
    rafHandle = null;
    const canvas = options.getCanvas();
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const page = options.getPage();
    const state = options.getState();
    const styles = state.document.styles;
    const design = state.document.design;
    const showMargins = state.showMargins;
    const showParagraphMarks = state.showParagraphMarks;
    const showFieldCodes = state.showFieldCodes;
    const activeZone = state.activeZone ?? "main";
    const activeFootnoteId = state.activeFootnoteId;
    if (
      page === lastPaintedPage &&
      styles === lastStyles &&
      design === lastDesign &&
      showMargins === lastShowMargins &&
      showParagraphMarks === lastShowParagraphMarks &&
      showFieldCodes === lastShowFieldCodes &&
      activeZone === lastActiveZone &&
      activeFootnoteId === lastActiveFootnoteId
    ) {
      return;
    }
    lastPaintedPage = page;
    lastStyles = styles;
    lastDesign = design;
    lastShowMargins = showMargins;
    lastShowParagraphMarks = showParagraphMarks;
    lastShowFieldCodes = showFieldCodes;
    lastActiveZone = activeZone;
    lastActiveFootnoteId = activeFootnoteId;

    const dpr = window.devicePixelRatio || 1;
    const width = page.pageSettings.width;
    const height = page.pageSettings.height;
    if (lastWidth !== width || lastHeight !== height || lastDpr !== dpr) {
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      lastWidth = width;
      lastHeight = height;
      lastDpr = dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.fillStyle = design?.pageColor || "#ffffff";
    ctx.fillRect(0, 0, width, height);

    const pageBackgroundPicture = design?.pageBackgroundPicture;
    if (pageBackgroundPicture?.src && typeof Image !== "undefined") {
      const resolvedSrc = resolveImageSrc(
        state.document,
        pageBackgroundPicture.src,
      );
      if (resolvedSrc) {
        const backgroundImage = getCachedCanvasImage(resolvedSrc, (): void => {
          invalidatePage();
          schedulePaint();
        });
        if (
          backgroundImage.complete &&
          backgroundImage.naturalWidth > 0 &&
          backgroundImage.naturalHeight > 0
        ) {
          ctx.save();
          if (pageBackgroundPicture.fillMode === "tile") {
            const tileWidth = backgroundImage.naturalWidth;
            const tileHeight = backgroundImage.naturalHeight;
            const maxTiles = 1024;
            let count = 0;
            for (let y = 0; y < height && count < maxTiles; y += tileHeight) {
              for (let x = 0; x < width && count < maxTiles; x += tileWidth) {
                ctx.drawImage(backgroundImage, x, y, tileWidth, tileHeight);
                count += 1;
              }
            }
          } else {
            ctx.drawImage(backgroundImage, 0, 0, width, height);
          }
          ctx.restore();
        }
      }
    }

    const watermark = design?.watermark;
    if (watermark) {
      ctx.save();
      ctx.translate(width / 2, height / 2);
      ctx.rotate(((watermark.rotation ?? -45) * Math.PI) / 180);
      ctx.globalAlpha = Math.max(0, Math.min(1, watermark.opacity ?? 0.25));
      ctx.fillStyle = watermark.color ?? "#94a3b8";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (
        watermark.kind === "image" &&
        watermark.src &&
        typeof Image !== "undefined"
      ) {
        if (watermarkImageSrc !== watermark.src) {
          watermarkImageSrc = watermark.src;
          watermarkImage = new Image();
          watermarkImage.onload = (): void => {
            invalidatePage();
            schedulePaint();
          };
          watermarkImage.src = watermark.src;
        }
        if (watermarkImage?.complete && watermarkImage.naturalWidth > 0) {
          const scale = watermark.scale ?? 1;
          ctx.drawImage(
            watermarkImage,
            (-watermarkImage.naturalWidth * scale) / 2,
            (-watermarkImage.naturalHeight * scale) / 2,
            watermarkImage.naturalWidth * scale,
            watermarkImage.naturalHeight * scale,
          );
        }
      } else {
        ctx.font = `${(watermark.fontSize ?? 48) * PX_PER_POINT}px ${watermark.fontFamily ?? "Arial"}`;
        ctx.fillText(watermark.text ?? "", 0, 0);
      }
      ctx.restore();
    }

    const section =
      state.document.sections?.[
        page.sectionIndex ?? state.activeSectionIndex ?? 0
      ];
    const paintPageBorder = (layer: "front" | "back"): void => {
      const border = section?.pageBorder;
      if (!border || (border.zOrder ?? "back") !== layer) return;
      const lines = resolvePageBorderLines(
        border,
        page.pageSettings,
        page.index,
        width,
        height,
      );
      if (lines.length === 0) return;
      ctx.save();
      for (const line of lines) {
        ctx.strokeStyle = line.color;
        ctx.lineWidth = Math.max(1, line.width) * PX_PER_POINT;
        if (line.style === "dashed")
          ctx.setLineDash([8 * PX_PER_POINT, 5 * PX_PER_POINT]);
        else if (line.style === "dotted")
          ctx.setLineDash([2 * PX_PER_POINT, 4 * PX_PER_POINT]);
        else ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(line.x1, line.y1);
        ctx.lineTo(line.x2, line.y2);
        ctx.stroke();
      }
      ctx.restore();
    };
    paintPageBorder("back");

    const marginX =
      page.pageSettings.margins.left + page.pageSettings.margins.gutter;
    const bodyTop = page.bodyTop ?? getPageBodyTop(page.pageSettings);
    const headerTop = page.headerTop ?? getPageHeaderZoneTop(page.pageSettings);
    const footerTop =
      page.footerTop ?? page.bodyBottom ?? getPageBodyBottom(page.pageSettings);
    const footerZoneTop = resolveCanvasFooterZoneTop(page);
    const bodyWidth = getPageContentWidth(page.pageSettings);
    const zoneBodyBottom = page.bodyBottom ?? height;
    const onUpdate = (): void => {
      invalidatePage();
      schedulePaint();
    };

    if (activeZone === "main") {
      ctx.save();
      ctx.fillStyle = "rgba(148, 163, 184, 0.08)";
      if (bodyTop > 0) {
        ctx.fillRect(0, 0, width, bodyTop);
      }
      if (footerZoneTop < height) {
        ctx.fillRect(0, footerZoneTop, width, height - footerZoneTop);
      }
      ctx.restore();
    }

    const body = pageBodyLayout(page);
    const rotateBody = (): void => {
      if (!page.bodyFlow) return;
      const clockwise = page.bodyFlow.mode === "rotate-cw";
      ctx.translate(clockwise ? width : 0, clockwise ? 0 : height);
      ctx.rotate(clockwise ? Math.PI / 2 : -Math.PI / 2);
    };
    const columns = body.settings.columns;
    ctx.save();
    rotateBody();
    const columnRects =
      columns && columns.count > 1 ? getPageColumnRects(body.settings) : null;

    if (state.showMargins) {
      const contentHeight = page.bodyFlow
        ? page.maxHeight
        : Math.max(24, Math.floor(zoneBodyBottom - body.top));
      ctx.save();
      ctx.strokeStyle = CANVAS_MARGIN_GUIDE_COLOR;
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 5]);
      if (columnRects) {
        for (const rect of columnRects) {
          ctx.strokeRect(rect.left, body.top, rect.width, contentHeight);
        }
      } else {
        ctx.strokeRect(body.left, body.top, body.width, contentHeight);
      }
      ctx.restore();
    }

    // Vertical rule between columns (`w:sep`).
    if (columnRects && columns?.separator) {
      const contentHeight = page.bodyFlow
        ? page.maxHeight
        : Math.max(24, Math.floor(zoneBodyBottom - body.top));
      ctx.save();
      ctx.strokeStyle = CANVAS_MUTED_MARK_COLOR;
      ctx.lineWidth = 1;
      for (let i = 0; i < columnRects.length - 1; i += 1) {
        const rect = columnRects[i]!;
        const next = columnRects[i + 1]!;
        const ruleX =
          Math.round((rect.left + rect.width + next.left) / 2) + 0.5;
        ctx.beginPath();
        ctx.moveTo(ruleX, body.top);
        ctx.lineTo(ruleX, body.top + contentHeight);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
    const inHeaderFooterMode =
      activeZone === "header" || activeZone === "footer";
    const bodyAlpha = inHeaderFooterMode || activeZone === "footnote" ? 0.5 : 1;
    const headerAlpha =
      activeZone === "main" ? 0.42 : activeZone === "header" ? 1 : 0.42;
    const footerAlpha =
      activeZone === "main" ? 0.42 : activeZone === "footer" ? 1 : 0.42;
    const footnoteAlpha =
      activeZone === "footnote" ? 1 : activeZone === "main" ? 0.86 : 0.42;

    ctx.save();
    ctx.globalAlpha = headerAlpha;
    renderBlockList(
      ctx,
      state,
      page.headerBlocks ?? [],
      marginX,
      headerTop,
      bodyWidth,
      page.index,
      onUpdate,
      page.pageSettings,
      options.dragPreviewStore,
    );
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = bodyAlpha;
    rotateBody();
    const collectedChartLayers = hasFloatingNativeCharts(state.document)
      ? collectPageChartPaint(page, state.document)
      : undefined;
    let chartLayers: ReturnType<typeof collectPageChartPaint> | undefined;
    if (
      collectedChartLayers &&
      (collectedChartLayers.behind.length > 0 ||
        collectedChartLayers.front.length > 0)
    ) {
      const chartPreview = (
        options.dragPreviewStore ?? defaultDragPreviewStore()
      ).get();
      chartLayers = {
        behind: applyChartPaintPreview(
          collectedChartLayers.behind,
          chartPreview,
        ),
        front: applyChartPaintPreview(collectedChartLayers.front, chartPreview),
      };
    }
    for (const { entry, scene } of chartLayers?.behind ?? []) {
      paintNativeChartScene(
        ctx,
        scene,
        entry.object.bounds.left,
        entry.object.bounds.top,
      );
    }
    if (
      columnRects &&
      page.blocks.some((b): boolean => b.columnIndex !== undefined)
    ) {
      // Newspaper columns: paint each column's blocks from the body top at its
      // own X/width. renderBlockList accumulates its cursor from originY per
      // call, so per-column invocation restarts each column at the top.
      const byColumn = new Map<number, typeof page.blocks>();
      for (const block of page.blocks) {
        const column = block.columnIndex ?? 0;
        const bucket = byColumn.get(column) ?? [];
        bucket.push(block);
        byColumn.set(column, bucket);
      }
      for (const [column, columnBlocks] of byColumn) {
        const rect = columnRects[column] ?? columnRects[0]!;
        renderBlockList(
          ctx,
          state,
          columnBlocks,
          rect.left,
          body.top,
          rect.width,
          page.index,
          onUpdate,
          body.settings,
          options.dragPreviewStore,
          false,
        );
      }
    } else {
      renderBlockList(
        ctx,
        state,
        page.blocks,
        body.left,
        body.top,
        body.width,
        page.index,
        onUpdate,
        body.settings,
        options.dragPreviewStore,
        false,
      );
    }
    for (const { entry, scene } of chartLayers?.front ?? []) {
      paintNativeChartScene(
        ctx,
        scene,
        entry.object.bounds.left,
        entry.object.bounds.top,
      );
    }
    ctx.restore();

    if (
      page.footnoteBlocks &&
      page.footnoteBlocks.length > 0 &&
      page.footnoteTop !== undefined
    ) {
      ctx.save();
      ctx.globalAlpha = footnoteAlpha;
      const clipTop = page.footnoteSeparatorTop ?? page.footnoteTop;
      const clipBottom = Math.max(clipTop, footerZoneTop);
      ctx.beginPath();
      ctx.rect(0, clipTop, width, clipBottom - clipTop);
      ctx.clip();
      if (
        page.footnoteSeparatorTop !== undefined &&
        page.footnoteSeparatorLine !== false
      ) {
        ctx.strokeStyle = "#64748b";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(marginX, page.footnoteSeparatorTop + 0.5);
        ctx.lineTo(
          marginX + Math.min(180, bodyWidth * 0.35),
          page.footnoteSeparatorTop + 0.5,
        );
        ctx.stroke();
      }
      if (page.footnoteSeparatorBlocks?.length) {
        renderBlockList(
          ctx,
          state,
          page.footnoteSeparatorBlocks,
          marginX,
          page.footnoteSeparatorTop ?? page.footnoteTop,
          bodyWidth,
          page.index,
          onUpdate,
          page.pageSettings,
          options.dragPreviewStore,
        );
      }
      renderFootnoteBlockList(
        ctx,
        state,
        page.footnoteBlocks,
        page.footnoteReferenceIds ?? [],
        marginX,
        page.footnoteTop,
        bodyWidth,
        page.index,
        onUpdate,
        options.dragPreviewStore,
        page.footnoteColumns ?? 1,
      );
      ctx.restore();
    }

    if (page.bodyBottom !== undefined) {
      ctx.save();
      ctx.globalAlpha = footerAlpha;
      renderBlockList(
        ctx,
        state,
        page.footerBlocks ?? [],
        marginX,
        footerTop,
        bodyWidth,
        page.index,
        onUpdate,
        page.pageSettings,
        options.dragPreviewStore,
      );
      ctx.restore();
    }

    if (activeZone !== "main") {
      ctx.save();
      ctx.strokeStyle = "rgba(71, 85, 105, 0.55)";
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 4]);
      const guideLeft = Math.max(0, marginX - 10);
      const guideRight = Math.min(width, marginX + bodyWidth + 10);
      ctx.beginPath();
      ctx.moveTo(guideLeft, bodyTop + 0.5);
      ctx.lineTo(guideRight, bodyTop + 0.5);
      ctx.moveTo(guideLeft, zoneBodyBottom + 0.5);
      ctx.lineTo(guideRight, zoneBodyBottom + 0.5);
      ctx.stroke();
      ctx.restore();
    }
    paintPageBorder("front");
  };

  return {
    schedulePaint,
    invalidatePage,
    invalidateDecorations,
    invalidateActiveZone,
    dispose(): void {
      if (rafHandle !== null) {
        cancelAnimationFrame(rafHandle);
        rafHandle = null;
      }
    },
  };
}
