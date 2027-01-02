import type {
  EditorLayoutLine,
  EditorPageSettings,
  EditorState,
  EditorTextBoxData,
} from "@/core/model.js";
import {
  projectTextBoxContent,
  projectStackedTextBox,
} from "@/layoutProjection/textBoxFlow.js";
import { PX_PER_POINT } from "@/core/units.js";
import { resolveFloatingObjectRect } from "@/layoutProjection/floatingObjects.js";
import { resolveDrawingDimensions } from "@/layoutProjection/drawingGeometry.js";
import { buildPresetPath } from "./presetGeometry.js";
import { getPresetPathSegments } from "@/layoutProjection/presetGeometry.js";
import { resolveArrowheadGeometry } from "@/core/geometry/arrowheadGeometry.js";
import { freeformPathSegments } from "@/core/geometry/freeformGeometry.js";
import { hexToRgba } from "./paragraph/canvasTextEffects.js";
import {
  defaultDragPreviewStore,
  type DragPreviewStore,
} from "./dragPreview.js";
import { DEG_TO_RAD } from "./canvasBorders.js";
import { applyCanvasOutlineStyle } from "./canvasOutlineStyle.js";
import { resolveCanvasRunPaintStyle } from "./canvasFontResolution.js";
import { isHiddenTextSuppressed } from "@/core/smallCaps.js";
import { measureCharacterWidth } from "@/ui/textMeasurement/characterWidth.js";
import { TEXT_BASELINE_RATIO } from "@/core/layoutConstants.js";
import { resolveTextWarpPoint } from "@/core/geometry/textWarpGeometry.js";
import {
  resolveEffectiveTextStyleForParagraph,
  resolveImageSrc,
} from "@/core/model.js";
import { buildShadingPatternPrimitives } from "@/core/shadingPattern.js";
import { getCachedCanvasImage } from "./canvasImageCache.js";
import {
  getTextBoxPadding as getPadding,
  resolveTextBoxRenderHeight,
  resolveTextBoxVerticalOffset,
} from "./textBoxRenderHeight.js";
import {
  paintStackedLayout,
  resolveVerticalMode,
  withRotatedBox,
} from "./verticalText.js";
import type { CanvasBlockPainters } from "./canvasBlockPainters.js";

function paintShapeFill(
  ctx: CanvasRenderingContext2D,
  textBox: EditorTextBoxData,
  fillPath: Path2D,
  x: number,
  y: number,
  width: number,
  height: number,
  state?: EditorState,
  onUpdate?: () => void,
): void {
  const shape = textBox.shape;
  const fill = shape?.fillStyle;
  if (fill?.type === "gradient" && fill.stops.length > 0) {
    const angle = ((fill.angle ?? 0) * Math.PI) / 180;
    const cx = x + width / 2;
    const cy = y + height / 2;
    const length = Math.hypot(width, height) / 2;
    const dx = Math.cos(angle) * length;
    const dy = Math.sin(angle) * length;
    const gradient = ctx.createLinearGradient(
      cx - dx,
      cy - dy,
      cx + dx,
      cy + dy,
    );
    for (const stop of fill.stops) {
      gradient.addColorStop(
        Math.max(0, Math.min(1, stop.position)),
        stop.alpha !== undefined
          ? hexToRgba(stop.color, stop.alpha)
          : stop.color,
      );
    }
    ctx.fillStyle = gradient;
    ctx.fill(fillPath);
    return;
  }
  if (fill?.type === "pattern") {
    const primitives = buildShadingPatternPrimitives(
      { pattern: fill.preset, foreground: fill.fgColor },
      width,
      height,
    );
    ctx.save();
    ctx.clip(fillPath);
    if (fill.bgColor) {
      ctx.fillStyle = fill.bgColor;
      ctx.fillRect(x, y, width, height);
    }
    if (primitives) {
      if (primitives.solidFill) {
        ctx.fillStyle = primitives.solidFill;
        ctx.fillRect(x, y, width, height);
      }
      ctx.fillStyle = fill.fgColor;
      ctx.strokeStyle = fill.fgColor;
      ctx.lineWidth = primitives.lineWidth;
      for (const dot of primitives.dots) {
        ctx.beginPath();
        ctx.arc(x + dot.x, y + dot.y, dot.r, 0, Math.PI * 2);
        ctx.fill();
      }
      if (primitives.lines.length > 0) {
        ctx.beginPath();
        for (const segment of primitives.lines) {
          ctx.moveTo(x + segment.x1, y + segment.y1);
          ctx.lineTo(x + segment.x2, y + segment.y2);
        }
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = fill.fgColor;
      ctx.fillRect(x, y, width, height);
    }
    ctx.restore();
    return;
  }
  if (fill?.type === "picture" && state && (fill.src || fill.linkedSrc)) {
    const src = resolveImageSrc(state.document, fill.src || fill.linkedSrc);
    if (src) {
      const image = getCachedCanvasImage(src, onUpdate ?? ((): void => {}));
      if (image.complete && image.naturalWidth > 0) {
        ctx.save();
        ctx.clip(fillPath);
        const left = x + (fill.fillRect?.left ?? 0) * width;
        const top = y + (fill.fillRect?.top ?? 0) * height;
        const frameWidth = Math.max(
          1,
          width -
            (fill.fillRect?.left ?? 0) * width -
            (fill.fillRect?.right ?? 0) * width,
        );
        const frameHeight = Math.max(
          1,
          height -
            (fill.fillRect?.top ?? 0) * height -
            (fill.fillRect?.bottom ?? 0) * height,
        );
        if (fill.fillMode === "tile" && fill.tile) {
          const scaleX =
            fill.tile.scaleX && fill.tile.scaleX > 0 ? fill.tile.scaleX : 1;
          const scaleY =
            fill.tile.scaleY && fill.tile.scaleY > 0 ? fill.tile.scaleY : 1;
          const tileWidth = Math.max(1, image.naturalWidth * scaleX);
          const tileHeight = Math.max(1, image.naturalHeight * scaleY);
          let count = 0;
          for (
            let ty = top - (fill.tile.offsetY ?? 0) - tileHeight;
            ty < top + frameHeight && count < 4096;
            ty += tileHeight
          ) {
            for (
              let tx = left - (fill.tile.offsetX ?? 0) - tileWidth;
              tx < left + frameWidth && count < 4096;
              tx += tileWidth
            ) {
              ctx.drawImage(image, tx, ty, tileWidth, tileHeight);
              count += 1;
            }
          }
        } else {
          ctx.drawImage(image, left, top, frameWidth, frameHeight);
        }
        ctx.restore();
        return;
      }
    }
  }
  if (shape?.fill) {
    ctx.fillStyle = shape.fill;
    ctx.fill(fillPath);
  }
}

export function drawTextBoxShape(
  ctx: CanvasRenderingContext2D,
  textBox: EditorTextBoxData,
  x: number,
  y: number,
  width: number,
  height: number,
  state?: EditorState,
  onUpdate?: () => void,
): void {
  const shape = textBox.shape;
  const borderColor = shape?.borderColor;
  const borderWidth = shape?.borderWidthPt ?? (borderColor ? 0.75 : 0);
  const effects = shape?.effects;
  const freeform = shape?.freeform;
  const buildPath = (
    segments: ReturnType<typeof freeformPathSegments>,
  ): Path2D | null => {
    if (segments.length === 0) return null;
    const path = new Path2D();
    for (const segment of segments) {
      if (segment.type === "move") path.moveTo(segment.x, segment.y);
      else if (segment.type === "line") path.lineTo(segment.x, segment.y);
      else path.closePath();
    }
    return path;
  };
  const presetPath = freeform
    ? null
    : buildPresetPath(shape?.preset, x, y, width, height);
  const fillPath = freeform
    ? buildPath(
        freeformPathSegments(freeform, x, y, width, height, {
          fillOnly: true,
        }),
      )
    : presetPath;
  const strokePath = freeform
    ? buildPath(freeformPathSegments(freeform, x, y, width, height))
    : presetPath;
  const strokeShape = (): void => {
    if (!borderColor || borderWidth <= 0 || !strokePath) return;
    const strokeWidth = Math.max(1, borderWidth * PX_PER_POINT);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = strokeWidth;
    applyCanvasOutlineStyle(
      ctx,
      {
        cap: shape?.borderCap,
        join: shape?.borderJoin,
        miterLimit: shape?.borderMiterLimit,
        dash: shape?.borderDash,
        customDash: shape?.borderCustomDash,
      },
      borderWidth,
    );
    ctx.stroke(strokePath);
    if (shape?.headEnd || shape?.tailEnd) {
      const arrowSegments = freeform
        ? freeformPathSegments(freeform, x, y, width, height)
        : getPresetPathSegments(shape?.preset, x, y, width, height);
      const arrows = resolveArrowheadGeometry(
        arrowSegments,
        shape.headEnd,
        shape.tailEnd,
        strokeWidth,
      );
      ctx.save();
      ctx.fillStyle = borderColor;
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = strokeWidth;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      for (const polygon of arrows.filled) {
        ctx.beginPath();
        for (const [index, point] of polygon.entries()) {
          if (index === 0) ctx.moveTo(point.x, point.y);
          else ctx.lineTo(point.x, point.y);
        }
        ctx.closePath();
        ctx.fill();
      }
      if (arrows.strokes.length > 0) {
        ctx.beginPath();
        for (const [start, end] of arrows.strokes) {
          ctx.moveTo(start.x, start.y);
          ctx.lineTo(end.x, end.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  ctx.save();

  if (effects?.outerShadow || effects?.glow) {
    ctx.save();
    if (effects.outerShadow) {
      const shadow = effects.outerShadow;
      const radians = (shadow.dirDeg * Math.PI) / 180;
      const distPx = shadow.distPt * PX_PER_POINT;
      ctx.shadowColor = hexToRgba(shadow.color, shadow.alpha ?? 1);
      ctx.shadowBlur = Math.max(0, shadow.blurPt) * PX_PER_POINT;
      ctx.shadowOffsetX = Math.cos(radians) * distPx;
      ctx.shadowOffsetY = Math.sin(radians) * distPx;
    } else if (effects.glow) {
      const glow = effects.glow;
      ctx.shadowColor = hexToRgba(glow.color, glow.alpha ?? 0.7);
      ctx.shadowBlur = Math.max(0, glow.radiusPt) * PX_PER_POINT;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }
    if (fillPath) {
      paintShapeFill(
        ctx,
        textBox,
        fillPath,
        x,
        y,
        width,
        height,
        state,
        onUpdate,
      );
    }
    strokeShape();
    ctx.restore();
  }

  if (effects?.softEdge) {
    const filterCtx = ctx as CanvasRenderingContext2D & { filter?: string };
    if ("filter" in filterCtx) {
      filterCtx.filter = `blur(${Math.max(0, effects.softEdge.radiusPt) * PX_PER_POINT}px)`;
    }
  }
  if (fillPath) {
    paintShapeFill(
      ctx,
      textBox,
      fillPath,
      x,
      y,
      width,
      height,
      state,
      onUpdate,
    );
  }
  strokeShape();
  ctx.restore();
}

export function renderTextBoxContent(
  ctx: CanvasRenderingContext2D,
  textBox: EditorTextBoxData,
  state: EditorState,
  x: number,
  y: number,
  width: number,
  height: number,
  pageIndex: number,
  onUpdate: () => void,
  painters: CanvasBlockPainters,
): void {
  const padding = getPadding(textBox);

  const innerX = x + padding.left;
  const innerY = y + padding.top;
  const innerWidth = Math.max(1, width - padding.left - padding.right);
  const innerHeight = Math.max(1, height - padding.top - padding.bottom);

  const mode = resolveVerticalMode(textBox.body?.vert);

  // Stacked (East-Asian upright) text does not flow through the horizontal
  // layout engine; paint each paragraph glyph-by-glyph instead.
  if (mode === "stack") {
    // `wordArtVert` is Word's "Stacked" Latin text: upright glyphs reading
    // top→bottom, with columns advancing left→right from the box's left edge.
    ctx.save();
    ctx.beginPath();
    ctx.rect(innerX, innerY, innerWidth, innerHeight);
    ctx.clip();
    const layouts = projectStackedTextBox(
      state.document,
      textBox,
      {
        x: innerX,
        y: innerY,
        width: innerWidth,
        height: innerHeight,
      },
      pageIndex,
    );
    for (const layout of layouts) paintStackedLayout(ctx, layout);
    ctx.restore();
    return;
  }

  // For rotated text the content is laid out in a width/height-swapped box so
  // the long axis runs vertically once rotated.
  const rotated = mode === "rotate-cw" || mode === "rotate-ccw";

  const blocks = projectTextBoxContent(
    state.document,
    textBox,
    width,
    height,
    pageIndex,
  );
  const contentHeight = blocks.reduce(
    (sum, block) => sum + Math.max(0, block.estimatedHeight),
    0,
  );
  const verticalOffset = resolveTextBoxVerticalOffset(
    textBox,
    contentHeight,
    innerHeight,
  );

  const paintBlocks = (
    originX: number,
    originY: number,
    blockWidth: number,
  ): void => {
    let cursorY = originY;
    for (const block of blocks) {
      if (block.sourceBlock.type === "paragraph" && block.layout) {
        painters.drawParagraph(
          ctx,
          block.sourceBlock,
          block.layout.lines,
          state,
          originX,
          cursorY,
          onUpdate,
          painters,
          pageIndex,
        );
      } else if (block.sourceBlock.type === "table") {
        painters.drawTable(
          ctx,
          block.sourceBlock,
          block.tableSegment,
          state,
          originX,
          cursorY,
          blockWidth,
          block.estimatedHeight,
          pageIndex,
          onUpdate,
          painters,
        );
      }
      cursorY += Math.max(0, block.estimatedHeight);
    }
  };

  if (
    !rotated &&
    textBox.textWarp &&
    blocks.every((block) => block.sourceBlock.type === "paragraph")
  ) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(innerX, innerY, innerWidth, innerHeight);
    ctx.clip();
    const box = {
      left: innerX,
      top: innerY,
      width: innerWidth,
      height: innerHeight,
    };
    let cursorY = innerY + verticalOffset;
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
              state.document.styles,
            );
            if (isHiddenTextSuppressed(styles)) continue;
            const fontSize = styles.fontSize ?? 16;
            const { font, fillStyle } = resolveCanvasRunPaintStyle(styles);
            ctx.save();
            ctx.font = font;
            ctx.fillStyle = fillStyle;
            ctx.textAlign = "center";
            ctx.textBaseline = "alphabetic";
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
                fontSize,
              );
              const x = innerX + slot.left + advance / 2;
              const point = resolveTextWarpPoint(
                textBox.textWarp,
                box,
                x,
                baselineY,
              );
              ctx.save();
              ctx.translate(point.x, point.y);
              ctx.rotate(point.rotationDeg * DEG_TO_RAD);
              if (point.opacity !== undefined) {
                ctx.globalAlpha *= point.opacity;
              }
              ctx.fillText(char.char, 0, 0);
              ctx.restore();
            }
            ctx.restore();
          }
        }
      }
      cursorY += Math.max(0, block.estimatedHeight);
    }
    ctx.restore();
    return;
  }

  if (rotated) {
    withRotatedBox(
      ctx,
      { x: innerX, y: innerY, width: innerWidth, height: innerHeight },
      mode,
      (lw): void => paintBlocks(0, 0, lw),
    );
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(innerX, innerY, innerWidth, innerHeight);
  ctx.clip();
  paintBlocks(innerX, innerY + verticalOffset, innerWidth);
  ctx.restore();
}

/**
 * Paint a text box (shape + content) at the given box, honoring
 * `textBox.rotation`. Rotation pivots around the box center so the painted
 * result lines up with the selection overlay (which rotates the same way).
 * Shared by inline and floating text box rendering.
 */
export function paintTextBox(
  ctx: CanvasRenderingContext2D,
  textBox: EditorTextBoxData,
  state: EditorState,
  x: number,
  y: number,
  width: number,
  height: number,
  pageIndex: number,
  onUpdate: () => void,
  painters: CanvasBlockPainters,
): void {
  const rotation = textBox.rotation;
  if (rotation) {
    ctx.save();
    ctx.translate(x + width / 2, y + height / 2);
    ctx.rotate(rotation * DEG_TO_RAD);
    ctx.translate(-(x + width / 2), -(y + height / 2));
  }

  if (textBox.group) {
    paintShapeGroup(
      ctx,
      textBox,
      state,
      x,
      y,
      width,
      height,
      pageIndex,
      onUpdate,
      painters,
    );
  } else {
    drawTextBoxShape(ctx, textBox, x, y, width, height, state, onUpdate);
    renderTextBoxContent(
      ctx,
      textBox,
      state,
      x,
      y,
      width,
      height,
      pageIndex,
      onUpdate,
      painters,
    );
  }

  if (rotation) {
    ctx.restore();
  }
}

function paintShapeGroup(
  ctx: CanvasRenderingContext2D,
  textBox: EditorTextBoxData,
  state: EditorState,
  x: number,
  y: number,
  width: number,
  height: number,
  pageIndex: number,
  onUpdate: () => void,
  painters: CanvasBlockPainters,
): void {
  const group = textBox.group;
  if (!group) return;
  const sx = width / Math.max(1e-6, group.childExtentX);
  const sy = height / Math.max(1e-6, group.childExtentY);
  ctx.save();
  if (group.flipH || group.flipV) {
    ctx.translate(x + width / 2, y + height / 2);
    ctx.scale(group.flipH ? -1 : 1, group.flipV ? -1 : 1);
    ctx.translate(-(x + width / 2), -(y + height / 2));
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
    drawTextBoxShape(ctx, canvasBox, x, y, width, height, state, onUpdate);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
  }
  for (const child of group.children) {
    const childX = x + (child.offsetX - group.childOffsetX) * sx;
    const childY = y + (child.offsetY - group.childOffsetY) * sy;
    const childWidth = Math.max(1, child.data.width * sx);
    const childHeight = Math.max(1, child.data.height * sy);
    paintTextBox(
      ctx,
      child.data,
      state,
      childX,
      childY,
      childWidth,
      childHeight,
      pageIndex,
      onUpdate,
      painters,
    );
  }
  if (group.canvas) {
    ctx.restore();
  }
  ctx.restore();
}

export interface FloatingTextBoxParagraphContext {
  ctx: CanvasRenderingContext2D;
  state: EditorState;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  pageIndex: number;
  onUpdate: () => void;
  painters: CanvasBlockPainters;
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore;
  cellBounds?: { left: number; right: number };
}

export function drawFloatingTextBoxFragmentForParagraph(options: {
  context: FloatingTextBoxParagraphContext;
  line: EditorLayoutLine;
  fragment: EditorLayoutLine["fragments"][number];
  layer: "behind" | "front";
}): void {
  const {
    ctx,
    state,
    pageSettings,
    contentLeft,
    contentTop,
    contentWidth,
    paragraphTop,
    pageIndex,
    onUpdate,
    painters,
    cellBounds,
  } = options.context;
  const { line, fragment } = options;
  const textBox = fragment.textBox;
  if (!textBox?.floating || textBox.hidden) return;
  const isBehind = Boolean(textBox.floating.behindDoc);
  if ((options.layer === "behind") !== isBehind) return;

  const slot = line.slots.find(
    (candidate) => candidate.offset === fragment.startOffset,
  );
  const anchorLeft = contentLeft + (slot?.left ?? 0);
  const lineTop = paragraphTop + line.top;

  const mirrorMargins = state.document.settings?.mirrorMargins;
  const resolved = resolveDrawingDimensions(
    {
      width: textBox.width,
      height: textBox.height,
      relativeWidth: textBox.relativeWidth,
      relativeHeight: textBox.relativeHeight,
    },
    { pageSettings, pageIndex, mirrorMargins },
  );
  const effectiveHeight = textBox.body?.autoFit
    ? resolveTextBoxRenderHeight(textBox, state, pageIndex, resolved.width)
    : resolved.height;

  const rect = resolveFloatingObjectRect({
    object: {
      width: resolved.width,
      height: effectiveHeight,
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

  const preview = (
    options.context.dragPreviewStore ?? defaultDragPreviewStore()
  ).for(fragment.paragraphId, fragment.startOffset);
  paintTextBox(
    ctx,
    preview?.rotation === undefined
      ? textBox
      : { ...textBox, rotation: preview.rotation },
    state,
    // Engine 3.0: center + delta placement (space-invariant), as in
    // canvasInlineImage — absolute frame coords would misplace page ≥2.
    preview?.frame
      ? rect.x + rect.width / 2 + preview.dx - preview.frame.width / 2
      : rect.x + (preview?.dx ?? 0),
    preview?.frame
      ? rect.y + rect.height / 2 + preview.dy - preview.frame.height / 2
      : rect.y + (preview?.dy ?? 0),
    preview?.frame ? preview.frame.width : rect.width,
    preview?.frame ? preview.frame.height : rect.height,
    pageIndex,
    onUpdate,
    painters,
  );
}

export function drawFloatingTextBoxesForParagraph(options: {
  ctx: CanvasRenderingContext2D;
  paragraphLines: EditorLayoutLine[];
  state: EditorState;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  pageIndex: number;
  onUpdate: () => void;
  layer: "behind" | "front";
  painters: CanvasBlockPainters;
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore;
  cellBounds?: { left: number; right: number };
}): void {
  const context: FloatingTextBoxParagraphContext = {
    ctx: options.ctx,
    state: options.state,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    pageIndex: options.pageIndex,
    onUpdate: options.onUpdate,
    painters: options.painters,
    dragPreviewStore: options.dragPreviewStore,
    cellBounds: options.cellBounds,
  };
  for (const line of options.paragraphLines) {
    for (const fragment of line.fragments) {
      drawFloatingTextBoxFragmentForParagraph({
        context,
        line,
        fragment,
        layer: options.layer,
      });
    }
  }
}
