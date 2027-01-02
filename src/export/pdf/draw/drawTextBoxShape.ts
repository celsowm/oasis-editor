import { isHiddenTextSuppressed } from "@/core/smallCaps.js";
import type {
  EditorDocument,
  EditorLayoutLine,
  EditorPageSettings,
  EditorTextBoxData,
} from "@/core/model.js";
import {
  buildListLabels,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { assertNever } from "@/core/assertNever.js";
import {
  projectTextBoxContent,
  projectStackedTextBox,
} from "@/layoutProjection/textBoxFlow.js";
import { resolveFloatingObjectRect } from "@/layoutProjection/floatingObjects.js";
import { resolveDrawingDimensions } from "@/layoutProjection/drawingGeometry.js";
import { getPresetPathSegments } from "@/layoutProjection/presetGeometry.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import type { OasisPdfPathSegment } from "@/export/pdf/writer/pdfTypes.js";
import { pxToPt, textStyleToFontSizePt } from "@/export/pdf/units.js";
import { TEXT_BASELINE_RATIO } from "@/core/layoutConstants.js";
import { resolveTextWarpPoint } from "@/core/geometry/textWarpGeometry.js";
import { resolveOutlineDashPatternPt } from "@/core/lineDash.js";
import { freeformPathSegments } from "@/core/geometry/freeformGeometry.js";
import { DEFAULT_FONT_SIZE_PX, PX_PER_POINT } from "@/core/units.js";
import { stackedTextDecorations } from "@/ui/textMeasurement/stackedDecorations.js";
import { measureCharacterWidth } from "@/ui/textMeasurement/characterWidth.js";
import { resolveTextBoxVerticalOffset } from "@/ui/canvas/textBoxRenderHeight.js";
import type { BlockDrawers } from "./blockDrawers.js";
import { addDrawingLinkAnnotation } from "./drawingLinkAnnotation.js";
import { buildShadingPatternPrimitives } from "@/core/shadingPattern.js";
import { registerPdfImageRun } from "@/export/pdf/images.js";
import type { EditorImageRunData } from "@/core/model.js";
import { resolveArrowheadGeometry } from "@/core/geometry/arrowheadGeometry.js";

interface TextBoxPaintContext {
  document: EditorDocument;
  fontRegistry: PdfFontRegistry;
  pageIndex: number;
}

function getPadding(textBox: EditorTextBoxData): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  return {
    left: textBox.body?.paddingLeft ?? 0,
    top: textBox.body?.paddingTop ?? 0,
    right: textBox.body?.paddingRight ?? 0,
    bottom: textBox.body?.paddingBottom ?? 0,
  };
}

/** Fills/strokes a shape / text box's geometry. Rectangle is in pixels. */
async function drawShapeGeometry(
  writer: OasisPdfWriter,
  pageIndex: number,
  textBox: EditorTextBoxData,
  xPx: number,
  yPx: number,
  widthPx: number,
  heightPx: number,
  document?: EditorDocument,
): Promise<void> {
  const freeform = textBox.shape?.freeform;
  const presetSegmentsAt = (
    offsetXPx = 0,
    offsetYPx = 0,
  ): ReturnType<typeof getPresetPathSegments> =>
    getPresetPathSegments(
      textBox.shape?.preset,
      pxToPt(xPx + offsetXPx),
      pxToPt(yPx + offsetYPx),
      pxToPt(widthPx),
      pxToPt(heightPx),
    );
  const freeformSegments = (
    offsetXPx = 0,
    offsetYPx = 0,
    fillOnly = false,
  ): OasisPdfPathSegment[] =>
    freeform
      ? freeformPathSegments(freeform, xPx, yPx, widthPx, heightPx, {
          offsetX: offsetXPx,
          offsetY: offsetYPx,
          fillOnly,
        }).map((segment): OasisPdfPathSegment => {
          if (segment.type === "close") return segment;
          return {
            type: segment.type,
            x: pxToPt(segment.x),
            y: pxToPt(segment.y),
          };
        })
      : presetSegmentsAt(offsetXPx, offsetYPx);
  const fillSegmentsAt = (
    offsetXPx = 0,
    offsetYPx = 0,
  ): OasisPdfPathSegment[] => freeformSegments(offsetXPx, offsetYPx, true);
  const strokeSegmentsAt = (
    offsetXPx = 0,
    offsetYPx = 0,
  ): OasisPdfPathSegment[] => freeformSegments(offsetXPx, offsetYPx, false);

  const fill = textBox.shape?.fill;
  const fillStyle = textBox.shape?.fillStyle;
  const paintFill = async (
    segments: OasisPdfPathSegment[],
    fillSegments: OasisPdfPathSegment[] = segments,
  ): Promise<void> => {
    if (segments.length === 0) return;
    if (fillStyle?.type === "gradient" && fillStyle.stops.length >= 2) {
      const angle = ((fillStyle.angle ?? 0) * Math.PI) / 180;
      const cx = xPx + widthPx / 2;
      const cy = yPx + heightPx / 2;
      const length = Math.hypot(widthPx, heightPx) / 2;
      const dx = Math.cos(angle) * length;
      const dy = Math.sin(angle) * length;
      writer.fillPathWithAxialGradient(pageIndex, segments, {
        x0: pxToPt(cx - dx),
        y0: pxToPt(cy - dy),
        x1: pxToPt(cx + dx),
        y1: pxToPt(cy + dy),
        stops: fillStyle.stops.map((stop) => ({
          offset: Math.max(0, Math.min(1, stop.position)),
          color: stop.color,
        })),
      });
      return;
    }
    if (fillStyle?.type === "gradient" && fillStyle.stops[0]) {
      writer.drawPath(pageIndex, {
        segments,
        fill: fillStyle.stops[0].color,
      });
      return;
    }
    if (fillStyle?.type === "pattern") {
      const primitives = buildShadingPatternPrimitives(
        { pattern: fillStyle.preset, foreground: fillStyle.fgColor },
        widthPx,
        heightPx,
      );
      writer.saveGraphicsState(pageIndex);
      writer.clipPath(pageIndex, segments);
      if (fillStyle.bgColor) {
        writer.drawRect(pageIndex, {
          x: pxToPt(xPx),
          y: pxToPt(yPx),
          width: pxToPt(widthPx),
          height: pxToPt(heightPx),
          fill: fillStyle.bgColor,
        });
      }
      if (primitives) {
        if (primitives.solidFill) {
          writer.drawRect(pageIndex, {
            x: pxToPt(xPx),
            y: pxToPt(yPx),
            width: pxToPt(widthPx),
            height: pxToPt(heightPx),
            fill: primitives.solidFill,
          });
        }
        for (const dot of primitives.dots) {
          writer.drawRect(pageIndex, {
            x: pxToPt(xPx + dot.x - dot.r),
            y: pxToPt(yPx + dot.y - dot.r),
            width: pxToPt(dot.r * 2),
            height: pxToPt(dot.r * 2),
            fill: fillStyle.fgColor,
          });
        }
        for (const segment of primitives.lines) {
          writer.drawLine(pageIndex, {
            x1: pxToPt(xPx + segment.x1),
            y1: pxToPt(yPx + segment.y1),
            x2: pxToPt(xPx + segment.x2),
            y2: pxToPt(yPx + segment.y2),
            stroke: fillStyle.fgColor,
            lineWidth: pxToPt(primitives.lineWidth),
          });
        }
      } else {
        writer.drawRect(pageIndex, {
          x: pxToPt(xPx),
          y: pxToPt(yPx),
          width: pxToPt(widthPx),
          height: pxToPt(heightPx),
          fill: fillStyle.fgColor,
        });
      }
      writer.restoreGraphicsState(pageIndex);
      return;
    }
    if (
      fillStyle?.type === "picture" &&
      document &&
      (fillStyle.src || fillStyle.linkedSrc)
    ) {
      const image: EditorImageRunData = {
        src: fillStyle.src || "",
        width: widthPx,
        height: heightPx,
        ...(fillStyle.linkedSrc ? { linkedSrc: fillStyle.linkedSrc } : {}),
      };
      const resourceName = await registerPdfImageRun(writer, document, image);
      if (resourceName) {
        writer.saveGraphicsState(pageIndex);
        writer.clipPath(pageIndex, segments);
        const left = xPx + (fillStyle.fillRect?.left ?? 0) * widthPx;
        const top = yPx + (fillStyle.fillRect?.top ?? 0) * heightPx;
        const frameWidth = Math.max(
          1,
          widthPx -
            (fillStyle.fillRect?.left ?? 0) * widthPx -
            (fillStyle.fillRect?.right ?? 0) * widthPx,
        );
        const frameHeight = Math.max(
          1,
          heightPx -
            (fillStyle.fillRect?.top ?? 0) * heightPx -
            (fillStyle.fillRect?.bottom ?? 0) * heightPx,
        );
        if (fillStyle.fillMode === "tile" && fillStyle.tile) {
          const scaleX =
            fillStyle.tile.scaleX && fillStyle.tile.scaleX > 0
              ? fillStyle.tile.scaleX
              : 1;
          const scaleY =
            fillStyle.tile.scaleY && fillStyle.tile.scaleY > 0
              ? fillStyle.tile.scaleY
              : 1;
          const tileWidth = Math.max(1, image.width * scaleX);
          const tileHeight = Math.max(1, image.height * scaleY);
          let count = 0;
          for (
            let ty = top - (fillStyle.tile.offsetY ?? 0) - tileHeight;
            ty < top + frameHeight && count < 4096;
            ty += tileHeight
          ) {
            for (
              let tx = left - (fillStyle.tile.offsetX ?? 0) - tileWidth;
              tx < left + frameWidth && count < 4096;
              tx += tileWidth
            ) {
              writer.drawImage(pageIndex, {
                resourceName,
                x: pxToPt(tx),
                y: pxToPt(ty),
                width: pxToPt(tileWidth),
                height: pxToPt(tileHeight),
              });
              count += 1;
            }
          }
        } else {
          writer.drawImage(pageIndex, {
            resourceName,
            x: pxToPt(left),
            y: pxToPt(top),
            width: pxToPt(frameWidth),
            height: pxToPt(frameHeight),
          });
        }
        writer.restoreGraphicsState(pageIndex);
        return;
      }
    }
    if (fill) writer.drawPath(pageIndex, { segments, fill });
    void fillSegments;
  };
  const borderColor = textBox.shape?.borderColor;
  const borderWidthPt =
    textBox.shape?.borderWidthPt ?? (borderColor ? 0.75 : 0);
  const paintArrowheads = (
    segments: OasisPdfPathSegment[],
    lineWidthPt: number,
  ): void => {
    if (
      !borderColor ||
      lineWidthPt <= 0 ||
      (!textBox.shape?.headEnd && !textBox.shape?.tailEnd)
    )
      return;
    const arrows = resolveArrowheadGeometry(
      segments,
      textBox.shape?.headEnd,
      textBox.shape?.tailEnd,
      lineWidthPt,
    );
    for (const polygon of arrows.filled) {
      if (polygon.length < 3) continue;
      writer.drawPath(pageIndex, {
        segments: [
          { type: "move", x: polygon[0]!.x, y: polygon[0]!.y },
          ...polygon.slice(1).map((point) => ({
            type: "line" as const,
            x: point.x,
            y: point.y,
          })),
          { type: "close" as const },
        ],
        fill: borderColor,
      });
    }
    for (const [start, end] of arrows.strokes) {
      writer.drawLine(pageIndex, {
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        stroke: borderColor,
        lineWidth: lineWidthPt,
      });
    }
  };
  const dashArray = resolveOutlineDashPatternPt({
    dash: textBox.shape?.borderDash,
    customDash: textBox.shape?.borderCustomDash,
    lineWidthPt: borderWidthPt,
  });
  const effects = textBox.shape?.effects;
  const opacityAround = async (
    opacity: number | undefined,
    draw: () => void | Promise<void>,
  ): Promise<void> => {
    if (opacity === undefined || opacity >= 1) {
      await draw();
      return;
    }
    writer.saveGraphicsState(pageIndex);
    writer.setOpacity(pageIndex, Math.max(0, opacity));
    await draw();
    writer.restoreGraphicsState(pageIndex);
  };

  if (effects?.outerShadow) {
    const shadow = effects.outerShadow;
    const radians = (shadow.dirDeg * Math.PI) / 180;
    const distPx = shadow.distPt * PX_PER_POINT;
    const segments = fillSegmentsAt(
      Math.cos(radians) * distPx,
      Math.sin(radians) * distPx,
    );
    if (segments.length > 0) {
      await opacityAround(shadow.alpha ?? 1, () =>
        writer.drawPath(pageIndex, {
          segments,
          fill: shadow.color,
        }),
      );
    }
  }
  if (effects?.glow) {
    const glow = effects.glow;
    const segments = strokeSegmentsAt();
    if (segments.length > 0) {
      await opacityAround(glow.alpha ?? 0.7, () =>
        writer.drawPath(pageIndex, {
          segments,
          stroke: glow.color,
          lineWidth: Math.max(0.5, glow.radiusPt * 2),
          lineJoin: "round",
        }),
      );
    }
  }

  const softEdgeOpacity = effects?.softEdge
    ? Math.max(0.35, 1 - Math.min(0.5, effects.softEdge.radiusPt / 20))
    : undefined;
  await opacityAround(softEdgeOpacity, async () => {
    if (freeform) {
      if (fill || fillStyle) {
        const segments = fillSegmentsAt();
        if (segments.length > 0) {
          await paintFill(segments);
        }
      }
      if (borderColor && borderWidthPt > 0) {
        const segments = strokeSegmentsAt();
        if (segments.length > 0) {
          writer.drawPath(pageIndex, {
            segments,
            stroke: borderColor,
            lineWidth: borderWidthPt,
            lineCap: textBox.shape?.borderCap,
            lineJoin: textBox.shape?.borderJoin,
            miterLimit:
              textBox.shape?.borderMiterLimit ??
              (textBox.shape?.borderJoin === "miter" ? 8 : undefined),
            ...(dashArray.length > 0 ? { dashArray } : {}),
          });
          paintArrowheads(segments, borderWidthPt);
        }
      }
      return;
    }
    if (!fillStyle) {
      writer.drawPath(pageIndex, {
        segments: presetSegmentsAt(),
        fill,
        stroke: borderColor && borderWidthPt > 0 ? borderColor : undefined,
        lineWidth: borderWidthPt,
        lineCap: textBox.shape?.borderCap,
        lineJoin: textBox.shape?.borderJoin,
        miterLimit:
          textBox.shape?.borderMiterLimit ??
          (textBox.shape?.borderJoin === "miter" ? 8 : undefined),
        ...(dashArray.length > 0 ? { dashArray } : {}),
      });
      paintArrowheads(presetSegmentsAt(), borderWidthPt);
      return;
    }
    await paintFill(presetSegmentsAt());
    if (borderColor && borderWidthPt > 0) {
      const segments = presetSegmentsAt();
      writer.drawPath(pageIndex, {
        segments,
        stroke: borderColor,
        lineWidth: borderWidthPt,
        lineCap: textBox.shape?.borderCap,
        lineJoin: textBox.shape?.borderJoin,
        miterLimit:
          textBox.shape?.borderMiterLimit ??
          (textBox.shape?.borderJoin === "miter" ? 8 : undefined),
        ...(dashArray.length > 0 ? { dashArray } : {}),
      });
      paintArrowheads(segments, borderWidthPt);
    }
  });
}

/**
 * Lays out and draws the text box's inner block content (paragraphs/tables),
 * clipped to the padded inner box. Mirrors the canvas `renderTextBoxContent`
 * (horizontal, rotated and upright stacked text).
 */
async function drawTextBoxContent(
  writer: OasisPdfWriter,
  textBox: EditorTextBoxData,
  ctx: TextBoxPaintContext,
  xPx: number,
  yPx: number,
  widthPx: number,
  heightPx: number,
  drawers: BlockDrawers,
): Promise<void> {
  if (textBox.blocks.length === 0 && !textBox.link) {
    return;
  }
  const padding = getPadding(textBox);
  const innerX = xPx + padding.left;
  const innerY = yPx + padding.top;
  const innerWidth = Math.max(1, widthPx - padding.left - padding.right);
  const innerHeight = Math.max(1, heightPx - padding.top - padding.bottom);

  if (textBox.body?.vert === "wordArtVert") {
    writer.saveGraphicsState(ctx.pageIndex);
    writer.clipRect(
      ctx.pageIndex,
      pxToPt(innerX),
      pxToPt(innerY),
      pxToPt(innerWidth),
      pxToPt(innerHeight),
    );
    const layouts = projectStackedTextBox(
      ctx.document,
      textBox,
      {
        x: innerX,
        y: innerY,
        width: innerWidth,
        height: innerHeight,
      },
      ctx.pageIndex,
    );
    for (const layout of layouts) {
      for (const item of [...layout.glyphs, ...layout.readings]) {
        const size = item.styles.fontSize ?? DEFAULT_FONT_SIZE_PX;
        const face = ctx.fontRegistry.resolveFontFace({
          fontFamily: item.styles.fontFamily,
          bold: item.styles.bold,
          italic: item.styles.italic,
        });
        const chars = Array.from(item.char);
        const widths = chars.map((char) =>
          measureCharacterWidth(char, item.styles, size),
        );
        let x =
          item.centerX - widths.reduce((sum, width) => sum + width, 0) / 2;
        for (const [index, char] of chars.entries()) {
          writer.drawText(ctx.pageIndex, {
            x: pxToPt(x),
            y: pxToPt(item.top + size * 0.8),
            text: char,
            fontSize: pxToPt(size),
            fontResourceName: face.writerResourceName,
            bold: item.styles.bold,
            italic: item.styles.italic,
            color: item.styles.color ?? "#000000",
            eastAsianLanguage:
              ("language" in item ? item.language : undefined) ??
              item.styles.language?.eastAsia ??
              undefined,
          });
          x += widths[index]!;
        }
        const height = "height" in item ? item.height : size * 1.25;
        for (const decoration of stackedTextDecorations(
          item.styles,
          item.centerX,
          item.top,
          height,
        )) {
          for (let i = 1; i < decoration.points.length; i++) {
            const start = decoration.points[i - 1]!;
            const end = decoration.points[i]!;
            writer.drawLine(ctx.pageIndex, {
              x1: pxToPt(start.x),
              y1: pxToPt(start.y),
              x2: pxToPt(end.x),
              y2: pxToPt(end.y),
              stroke: decoration.color,
              lineWidth: pxToPt(decoration.width),
              dashArray: decoration.dash?.map(pxToPt),
            });
          }
        }
      }
    }
    writer.restoreGraphicsState(ctx.pageIndex);
    return;
  }

  const rotation =
    textBox.body?.vert === "vert"
      ? 90
      : textBox.body?.vert === "vert270"
        ? -90
        : 0;
  const flowWidth = rotation ? innerHeight : innerWidth;
  const flowX = rotation ? innerX + (innerWidth - innerHeight) / 2 : innerX;
  const flowY = rotation ? innerY + (innerHeight - innerWidth) / 2 : innerY;
  const blocks = projectTextBoxContent(
    ctx.document,
    textBox,
    widthPx,
    heightPx,
    ctx.pageIndex,
  );
  if (blocks.length === 0) {
    return;
  }

  const listOrdinals = buildListLabels(ctx.document);
  const contentHeight = blocks.reduce(
    (sum, block) => sum + Math.max(0, block.estimatedHeight),
    0,
  );
  const verticalOffset = rotation
    ? 0
    : resolveTextBoxVerticalOffset(textBox, contentHeight, innerHeight);
  writer.saveGraphicsState(ctx.pageIndex);
  writer.clipRect(
    ctx.pageIndex,
    pxToPt(innerX),
    pxToPt(innerY),
    pxToPt(innerWidth),
    pxToPt(innerHeight),
  );
  if (
    !rotation &&
    textBox.textWarp &&
    blocks.every((block) => block.sourceBlock.type === "paragraph")
  ) {
    const box = {
      left: innerX,
      top: innerY,
      width: innerWidth,
      height: innerHeight,
    };
    let cursorY = flowY + verticalOffset;
    for (const block of blocks) {
      if (block.sourceBlock.type === "paragraph" && block.layout) {
        const paragraph = block.sourceBlock;
        for (const line of block.layout.lines) {
          const slotByOffset = new Map(
            line.slots.map((slot) => [slot.offset, slot] as const),
          );
          const baselineY =
            cursorY + line.top + line.height * TEXT_BASELINE_RATIO;
          for (const fragment of line.fragments) {
            if (
              fragment.image ||
              fragment.textBox ||
              fragment.horizontalRule ||
              fragment.signatureLine ||
              fragment.math ||
              fragment.opaque ||
              fragment.nativeChart ||
              fragment.nativeSmartArt ||
              fragment.ruby ||
              fragment.floatingChart
            ) {
              continue;
            }
            const styles = resolveEffectiveTextStyleForParagraph(
              fragment.styles,
              paragraph.style?.styleId,
              ctx.document.styles,
            );
            if (isHiddenTextSuppressed(styles)) continue;
            const face = ctx.fontRegistry.resolveFontFace({
              fontFamily: styles.fontFamily,
              bold: styles.bold,
              italic: styles.italic,
            });
            const fontSizePt = textStyleToFontSizePt(styles);
            const fontSizePx = styles.fontSize ?? DEFAULT_FONT_SIZE_PX;
            for (const char of fragment.chars) {
              if (
                char.char === "\n" ||
                char.char === "\t" ||
                char.char === " "
              ) {
                continue;
              }
              const slot = slotByOffset.get(char.paragraphOffset);
              if (!slot) continue;
              const advance = measureCharacterWidth(
                char.char,
                styles,
                fontSizePx,
              );
              const centerX = flowX + slot.left + advance / 2;
              const point = resolveTextWarpPoint(
                textBox.textWarp,
                box,
                centerX,
                baselineY,
              );
              const needsState =
                Boolean(point.rotationDeg) ||
                (point.opacity !== undefined && point.opacity < 1);
              if (needsState) {
                writer.saveGraphicsState(ctx.pageIndex);
              }
              if (point.rotationDeg) {
                writer.rotateAbout(
                  ctx.pageIndex,
                  pxToPt(point.x),
                  pxToPt(point.y),
                  point.rotationDeg,
                );
              }
              if (point.opacity !== undefined && point.opacity < 1) {
                writer.setOpacity(ctx.pageIndex, point.opacity);
              }
              writer.drawText(ctx.pageIndex, {
                x: pxToPt(point.x - advance / 2),
                y: pxToPt(point.y),
                text: char.char,
                fontSize: fontSizePt,
                fontResourceName: face.writerResourceName,
                bold: styles.bold,
                italic: styles.italic,
                color: styles.color ?? "#000000",
                eastAsianLanguage:
                  styles.language?.eastAsia ??
                  styles.language?.value ??
                  undefined,
              });
              if (needsState) {
                writer.restoreGraphicsState(ctx.pageIndex);
              }
            }
          }
        }
      }
      cursorY += Math.max(0, block.estimatedHeight);
    }
    writer.restoreGraphicsState(ctx.pageIndex);
    return;
  }
  if (rotation)
    writer.rotateAbout(
      ctx.pageIndex,
      pxToPt(innerX + innerWidth / 2),
      pxToPt(innerY + innerHeight / 2),
      rotation,
    );
  let cursorY = flowY + verticalOffset;
  for (const block of blocks) {
    switch (block.sourceBlock.type) {
      case "paragraph":
        if (block.layout) {
          await drawers.drawParagraph(
            writer,
            ctx.pageIndex,
            block.sourceBlock,
            block.layout.lines,
            ctx.document,
            flowX,
            cursorY,
            ctx.fontRegistry,
            listOrdinals,
            drawers,
          );
        }
        break;
      case "table":
        await drawers.drawTableBlock(
          writer,
          ctx.pageIndex,
          block,
          ctx.document,
          flowX,
          cursorY,
          flowWidth,
          ctx.fontRegistry,
          listOrdinals,
          drawers,
        );
        break;
      default:
        assertNever(block.sourceBlock, "block");
    }
    cursorY += Math.max(0, block.estimatedHeight);
  }
  writer.restoreGraphicsState(ctx.pageIndex);
}

/**
 * Paints a text box / shape (geometry + inner content) at the given box,
 * honoring `textBox.rotation` by rotating about the box center — mirroring the
 * canvas `paintTextBox`. Shared by inline and floating text box rendering.
 */
export async function paintTextBox(
  writer: OasisPdfWriter,
  textBox: EditorTextBoxData,
  ctx: TextBoxPaintContext,
  xPx: number,
  yPx: number,
  widthPx: number,
  heightPx: number,
  drawers: BlockDrawers,
): Promise<void> {
  const rotation = textBox.rotation;
  const alt = textBox.decorative ? undefined : textBox.alt?.trim();
  const markedTag = textBox.decorative
    ? "Artifact"
    : alt
      ? "Figure"
      : undefined;
  if (markedTag) {
    writer.beginMarkedContent(
      ctx.pageIndex,
      markedTag,
      markedTag === "Figure" && alt ? { alt } : undefined,
    );
  }
  if (rotation) {
    writer.saveGraphicsState(ctx.pageIndex);
    writer.rotateAbout(
      ctx.pageIndex,
      pxToPt(xPx + widthPx / 2),
      pxToPt(yPx + heightPx / 2),
      rotation,
    );
  }

  if (textBox.group) {
    const group = textBox.group;
    const sx = widthPx / Math.max(1e-6, group.childExtentX);
    const sy = heightPx / Math.max(1e-6, group.childExtentY);
    if (group.flipH || group.flipV) {
      writer.saveGraphicsState(ctx.pageIndex);
      writer.scaleAbout(
        ctx.pageIndex,
        pxToPt(xPx + widthPx / 2),
        pxToPt(yPx + heightPx / 2),
        group.flipH ? -1 : 1,
        group.flipV ? -1 : 1,
      );
    }
    if (group.canvas) {
      const canvasBox = {
        ...textBox,
        group: undefined,
        blocks: [],
        shape: {
          preset: "rect",
          fill: group.canvas.fill,
          fillStyle: group.canvas.fillStyle,
          borderColor: group.canvas.stroke,
          borderWidthPt: group.canvas.strokeWidthPt,
        },
      };
      await drawShapeGeometry(
        writer,
        ctx.pageIndex,
        canvasBox,
        xPx,
        yPx,
        widthPx,
        heightPx,
        ctx.document,
      );
      writer.saveGraphicsState(ctx.pageIndex);
      writer.clipRect(
        ctx.pageIndex,
        pxToPt(xPx),
        pxToPt(yPx),
        pxToPt(widthPx),
        pxToPt(heightPx),
      );
    }
    for (const child of group.children) {
      const childX = xPx + (child.offsetX - group.childOffsetX) * sx;
      const childY = yPx + (child.offsetY - group.childOffsetY) * sy;
      const childWidth = Math.max(1, child.data.width * sx);
      const childHeight = Math.max(1, child.data.height * sy);
      await paintTextBox(
        writer,
        child.data,
        ctx,
        childX,
        childY,
        childWidth,
        childHeight,
        drawers,
      );
    }
    if (group.canvas) {
      writer.restoreGraphicsState(ctx.pageIndex);
    }
    if (group.flipH || group.flipV) {
      writer.restoreGraphicsState(ctx.pageIndex);
    }
  } else {
    await drawShapeGeometry(
      writer,
      ctx.pageIndex,
      textBox,
      xPx,
      yPx,
      widthPx,
      heightPx,
      ctx.document,
    );
    await drawTextBoxContent(
      writer,
      textBox,
      ctx,
      xPx,
      yPx,
      widthPx,
      heightPx,
      drawers,
    );
  }

  if (rotation) {
    writer.restoreGraphicsState(ctx.pageIndex);
  }
  if (!textBox.hidden) {
    addDrawingLinkAnnotation(
      writer,
      ctx.pageIndex,
      textBox.hyperlink,
      {
        x: pxToPt(xPx),
        y: pxToPt(yPx),
        width: pxToPt(widthPx),
        height: pxToPt(heightPx),
      },
      rotation,
    );
  }
  if (markedTag) writer.endMarkedContent(ctx.pageIndex);
}

/**
 * Paints the floating (anchored) text boxes / shapes of a single paragraph,
 * mirroring the canvas `drawFloatingTextBoxesForParagraph`: positions are
 * resolved with {@link resolveFloatingObjectRect} into absolute page
 * coordinates. Inline (non-floating) boxes are handled in the fragment loop.
 */
export interface PdfFloatingTextBoxParagraphContext {
  writer: OasisPdfWriter;
  document: EditorDocument;
  fontRegistry: PdfFontRegistry;
  pageIndex: number;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  drawers: BlockDrawers;
  cellBounds?: { left: number; right: number };
}

export async function drawFloatingTextBoxFragmentForParagraph(options: {
  context: PdfFloatingTextBoxParagraphContext;
  line: EditorLayoutLine;
  fragment: EditorLayoutLine["fragments"][number];
  layer?: "behind" | "front";
}): Promise<void> {
  const { context, line, fragment } = options;
  const {
    writer,
    document,
    fontRegistry,
    pageIndex,
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    paragraphTop,
    drawers,
    cellBounds,
  } = context;
  const textBox = fragment.textBox;
  if (!textBox?.floating || textBox.hidden) return;
  const isBehind = Boolean(textBox.floating.behindDoc);
  if (options.layer && (options.layer === "behind") !== isBehind) return;
  const slot = line.slots.find(
    (candidate) => candidate.offset === fragment.startOffset,
  );
  const anchorLeft = contentLeft + (slot?.left ?? 0);
  const lineTop = paragraphTop + line.top;

  const mirrorMargins = document.settings?.mirrorMargins;
  const resolved = resolveDrawingDimensions(
    {
      width: textBox.width,
      height: textBox.height,
      relativeWidth: textBox.relativeWidth,
      relativeHeight: textBox.relativeHeight,
    },
    { pageSettings, pageIndex, mirrorMargins },
  );
  const rect = resolveFloatingObjectRect({
    object: {
      width: resolved.width,
      height:
        textBox.body?.autoFit && !textBox.link
          ? textBox.height
          : resolved.height,
      floating: textBox.floating,
    },
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    paragraphTop,
    lineTop,
    anchorLeft,
    pageIndex,
    mirrorMargins,
    cellBounds,
  });

  await paintTextBox(
    writer,
    textBox,
    { document, fontRegistry, pageIndex },
    rect.x,
    rect.y,
    rect.width,
    rect.height,
    drawers,
  );
}

export async function drawFloatingTextBoxesForParagraph(options: {
  writer: OasisPdfWriter;
  document: EditorDocument;
  fontRegistry: PdfFontRegistry;
  pageIndex: number;
  lines: EditorLayoutLine[];
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  drawers: BlockDrawers;
  layer?: "behind" | "front";
  cellBounds?: { left: number; right: number };
}): Promise<void> {
  const context: PdfFloatingTextBoxParagraphContext = {
    writer: options.writer,
    document: options.document,
    fontRegistry: options.fontRegistry,
    pageIndex: options.pageIndex,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    drawers: options.drawers,
    cellBounds: options.cellBounds,
  };
  for (const line of options.lines) {
    for (const fragment of line.fragments) {
      await drawFloatingTextBoxFragmentForParagraph({
        context,
        line,
        fragment,
        layer: options.layer,
      });
    }
  }
}
