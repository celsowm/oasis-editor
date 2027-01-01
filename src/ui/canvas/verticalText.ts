import type {
  EditorParagraphNode,
  EditorState,
  EditorTextStyle,
} from "@/core/model.js";
import {
  isInlineObjectRun,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { resolveCanvasRunPaintStyle } from "./canvasFontResolution.js";
import { DEFAULT_FONT_SIZE_PX, PX_PER_POINT } from "@/core/units.js";
import {
  placeRubyReading,
  placeStyledRubyReading,
  segmentRubyReading,
} from "@/ui/textMeasurement/rubyPlacement.js";
import { rubySpanAtOffset } from "@/ui/textMeasurement/rubySpanStyles.js";
import { stackedTextDecorations } from "@/ui/textMeasurement/stackedDecorations.js";
import { EMPHASIS_GLYPH } from "@/core/textStyleMappings.js";

/**
 * How a block of text should be painted given its OOXML flow direction.
 * - `horizontal`: normal left-to-right horizontal text (no transform).
 * - `rotate-cw`: rotated 90° clockwise — text reads top→bottom, columns
 *   advance right→left (`w:textDirection` `tbRl`, DrawingML `vert`).
 * - `rotate-ccw`: rotated 90° counter-clockwise — text reads bottom→top,
 *   columns advance left→right (`btLr`, `vert270`).
 * - `stack`: upright glyphs stacked top→bottom — DrawingML `wordArtVert` (and
 *   East-Asian CJK content).
 *
 * Note on the "V" variants: like Word, Latin `lrTbV` renders horizontally and
 * `tbRlV` renders rotated (≈ `tbRl`); only `wordArtVert` stacks glyphs upright.
 */
export type VerticalRenderMode =
  "horizontal" | "rotate-cw" | "rotate-ccw" | "stack";

/**
 * Map an OOXML text-direction token (`w:textDirection/@w:val` or
 * `wps:bodyPr/@vert`) to a canvas render mode.
 */
export function resolveVerticalMode(
  direction: string | null | undefined,
): VerticalRenderMode {
  switch (direction) {
    case "tbRl":
    case "tbRlV":
    case "vert":
      return "rotate-cw";
    case "btLr":
    case "vert270":
      return "rotate-ccw";
    case "wordArtVert":
      return "stack";
    // `lrTbV` falls through: Word renders it as horizontal Latin text.
    default:
      return "horizontal";
  }
}

export interface VerticalBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Map a point in a rotated box's local layout space (where `lx` runs along the
 * box's long/vertical axis and `ly` across its short axis) to screen space.
 * This is the point form of the affine transform applied by `withRotatedBox`.
 */
export function projectRotatedPoint(
  box: VerticalBox,
  mode: "rotate-cw" | "rotate-ccw",
  lx: number,
  ly: number,
): { x: number; y: number } {
  if (mode === "rotate-cw") {
    return { x: box.x + box.width - ly, y: box.y + lx };
  }
  return { x: box.x + ly, y: box.y + box.height - lx };
}

/**
 * Project a horizontal-layout caret slot into the screen-space rectangle it
 * occupies once the box is rotated. `flow` is the slot's position along the text
 * flow (its `left`), `cross` is its cross-flow position (`cursorY + slot.top`),
 * `advance` is the glyph advance along the flow, and `crossThickness` is the line
 * height. Returns the axis-aligned `{ left, top, height }` used by the generic
 * slot-based hit-test/selection scorers.
 */
export function projectRotatedSlot(
  box: VerticalBox,
  mode: "rotate-cw" | "rotate-ccw",
  flow: number,
  cross: number,
  advance: number,
  crossThickness: number,
): { left: number; top: number; height: number } {
  if (mode === "rotate-cw") {
    return {
      left: box.x + box.width - cross - crossThickness / 2,
      top: box.y + flow,
      height: Math.max(1, advance),
    };
  }
  return {
    left: box.x + cross + crossThickness / 2,
    top: box.y + box.height - flow - advance,
    height: Math.max(1, advance),
  };
}

/**
 * Run `paint` inside a canvas transform so that content laid out horizontally
 * in a width/height-swapped coordinate space appears rotated to fill `box`.
 *
 * The callback paints at local origin (0, 0) into a box whose dimensions are
 * `(layoutWidth = box.height, layoutHeight = box.width)` — i.e. text flows
 * along the box's long (vertical) axis.
 */
export function withRotatedBox(
  ctx: CanvasRenderingContext2D,
  box: VerticalBox,
  mode: "rotate-cw" | "rotate-ccw",
  paint: (layoutWidth: number, layoutHeight: number) => void,
): void {
  ctx.save();
  if (mode === "rotate-cw") {
    ctx.translate(box.x + box.width, box.y);
    ctx.rotate(Math.PI / 2);
  } else {
    ctx.translate(box.x, box.y + box.height);
    ctx.rotate(-Math.PI / 2);
  }
  ctx.beginPath();
  ctx.rect(0, 0, box.height, box.width);
  ctx.clip();
  paint(box.height, box.width);
  ctx.restore();
}

const STACK_LINE_FACTOR = 1.25;

/** Estimate the vertical extent (px) of a paragraph painted as stacked glyphs. */
export function estimateStackedParagraphHeight(
  paragraph: EditorParagraphNode,
  state: EditorState,
): number {
  let glyphs = 0;
  let maxFontSize = 0;
  const rubyHeights: Array<{ baseGlyphs: number; readingHeight: number }> = [];
  for (const run of paragraph.runs) {
    if (isInlineObjectRun(run)) {
      continue;
    }
    const styles = resolveEffectiveTextStyleForParagraph(
      run.styles,
      paragraph.style?.styleId,
      state.document.styles,
    );
    const fontSize = styles.fontSize ?? DEFAULT_FONT_SIZE_PX;
    maxFontSize = Math.max(maxFontSize, fontSize);
    if (run.kind === "ruby") {
      for (const span of run.ruby.baseRuns ?? [])
        maxFontSize = Math.max(
          maxFontSize,
          resolveEffectiveTextStyleForParagraph(
            span.styles,
            paragraph.style?.styleId,
            state.document.styles,
          ).fontSize ?? DEFAULT_FONT_SIZE_PX,
        );
    }
    for (const char of run.text) {
      if (char !== "\n") {
        glyphs += 1;
      }
    }
    if (run.kind === "ruby" && !run.text.includes("\n"))
      rubyHeights.push({
        baseGlyphs: Array.from(run.text).length,
        readingHeight:
          segmentRubyReading(run.ruby.ruby).length *
          run.ruby.size *
          PX_PER_POINT *
          STACK_LINE_FACTOR,
      });
  }
  if (glyphs === 0) {
    return Math.max(1, maxFontSize * STACK_LINE_FACTOR);
  }
  const glyphHeight = maxFontSize * STACK_LINE_FACTOR;
  return (
    glyphs * glyphHeight +
    rubyHeights.reduce(
      (extra, ruby) =>
        extra + Math.max(0, ruby.readingHeight - ruby.baseGlyphs * glyphHeight),
      0,
    )
  );
}

/**
 * Estimate the horizontal extent (px) of a single stacked column — the column
 * width `drawStackedParagraph` reserves for the paragraph's widest glyph.
 */
export function estimateStackedColumnWidth(
  paragraph: EditorParagraphNode,
  state: Pick<EditorState, "document">,
): number {
  let columnWidth = 0;
  let rubyWidth = 0;
  for (const run of paragraph.runs) {
    if (isInlineObjectRun(run)) continue;
    const styles = resolveEffectiveTextStyleForParagraph(
      run.styles,
      paragraph.style?.styleId,
      state.document.styles,
    );
    columnWidth = Math.max(
      columnWidth,
      (styles.fontSize ?? DEFAULT_FONT_SIZE_PX) * 1.1,
    );
    if (run.kind === "ruby") {
      for (const span of run.ruby.baseRuns ?? [])
        columnWidth = Math.max(
          columnWidth,
          (resolveEffectiveTextStyleForParagraph(
            span.styles,
            paragraph.style?.styleId,
            state.document.styles,
          ).fontSize ?? DEFAULT_FONT_SIZE_PX) * 1.1,
        );
    }
    if (run.kind === "ruby")
      rubyWidth = Math.max(rubyWidth, run.ruby.size * PX_PER_POINT * 1.1);
  }
  return (columnWidth > 0 ? columnWidth : 16) + rubyWidth;
}

/** One upright glyph positioned within a stacked column (screen space). */
export interface StackedGlyph {
  char: string;
  /** Paragraph text offset of this glyph. */
  offset: number;
  /** Column center x. */
  centerX: number;
  /** Glyph top y. */
  top: number;
  /** Column width. */
  width: number;
  /** Glyph height (advance along the column). */
  height: number;
  /** Canvas font string for painting. */
  font: string;
  /** Fill color. */
  color: string;
  styles: EditorTextStyle;
}

export interface StackedLayout {
  glyphs: StackedGlyph[];
  /** First unplaced UTF-16 offset when a linked frame runs out of room. */
  nextOffset?: number;
  readings: Array<{
    char: string;
    centerX: number;
    top: number;
    font: string;
    color: string;
    styles: EditorTextStyle;
    language?: string;
  }>;
  /** The x edge consumed, so callers can chain paragraphs as adjacent columns. */
  endColumnRight: number;
}

/**
 * Compute the upright-glyph layout for a paragraph stacked top→bottom inside
 * `box`. Columns advance right→left when `columnsRtl` (East-Asian CJK default),
 * or left→right for Latin WordArt "Stacked" text (`wordArtVert`). `startColumn`
 * is the right edge of the first column when RTL, or its left edge when LTR.
 * This is the single source of truth shared by `drawStackedParagraph` (paint)
 * and the layout snapshot (caret/selection geometry), so the two cannot drift.
 */
export function layoutStackedGlyphs(
  paragraph: EditorParagraphNode,
  state: Pick<EditorState, "document">,
  box: VerticalBox,
  startColumn: number,
  columnsRtl = true,
  stopAtEdge = false,
): StackedLayout {
  const startColumnRight = startColumn;

  // Resolve the widest font so columns have a stable width.
  const columnWidth = estimateStackedColumnWidth(paragraph, state);
  const rubyWidth = paragraph.runs.reduce(
    (width, run) =>
      run.kind === "ruby"
        ? Math.max(width, run.ruby.size * PX_PER_POINT * 1.1)
        : width,
    0,
  );

  let columnRight = startColumnRight;
  let columnCenter = columnsRtl
    ? columnRight - columnWidth / 2
    : columnRight + columnWidth / 2;
  let y = box.y;

  const newColumn = (): void => {
    if (columnsRtl) {
      columnRight -= columnWidth;
      columnCenter = columnRight - columnWidth / 2;
    } else {
      columnRight += columnWidth;
      columnCenter = columnRight + columnWidth / 2;
    }
    y = box.y;
  };

  const glyphs: StackedGlyph[] = [];
  const readings: StackedLayout["readings"] = [];
  let offset = 0;
  const fits = (height: number): boolean =>
    !stopAtEdge ||
    (columnRight + columnWidth <= box.x + box.width + 0.5 &&
      y + height <= box.y + box.height + 0.5);
  const overflow = (): StackedLayout => ({
    glyphs,
    readings,
    endColumnRight: columnRight,
    nextOffset: offset,
  });
  for (const run of paragraph.runs) {
    if (isInlineObjectRun(run)) {
      if (stopAtEdge) return overflow();
      offset += run.text.length;
      continue;
    }
    const styles = resolveEffectiveTextStyleForParagraph(
      run.styles,
      paragraph.style?.styleId,
      state.document.styles,
    );
    const fontSize = styles.fontSize ?? DEFAULT_FONT_SIZE_PX;
    const { font, fillStyle: color } = resolveCanvasRunPaintStyle(styles);
    const glyphHeight = fontSize * STACK_LINE_FACTOR;

    if (run.kind === "ruby" && !run.text.includes("\n")) {
      const rubySize = run.ruby.size * PX_PER_POINT;
      const readingHeight = rubySize * STACK_LINE_FACTOR;
      const baseChars = Array.from(run.text);
      let characterOffset = 0;
      const baseEntries = baseChars.map((char) => {
        const span =
          run.ruby.baseRuns &&
          rubySpanAtOffset(run.ruby.baseRuns, characterOffset);
        characterOffset += char.length;
        const glyphStyle = span
          ? resolveEffectiveTextStyleForParagraph(
              span.styles,
              paragraph.style?.styleId,
              state.document.styles,
            )
          : styles;
        return {
          char,
          glyphStyle,
          height:
            (glyphStyle.fontSize ?? DEFAULT_FONT_SIZE_PX) * STACK_LINE_FACTOR,
        };
      });
      const baseHeight = baseEntries.reduce(
        (sum, entry) => sum + entry.height,
        0,
      );
      const groupHeight = Math.max(
        baseHeight,
        segmentRubyReading(run.ruby.ruby).length * readingHeight,
      );
      if (y + groupHeight > box.y + box.height && y > box.y) newColumn();
      if (!fits(groupHeight)) return overflow();
      const groupTop = y;
      let baseTop = groupTop + (groupHeight - baseHeight) / 2;
      if (!styles.hidden) {
        let baseOffset = offset;
        for (const { char, glyphStyle, height } of baseEntries) {
          const glyphPaint = resolveCanvasRunPaintStyle(glyphStyle);
          glyphs.push({
            char,
            offset: baseOffset,
            centerX: columnCenter - rubyWidth / 2,
            top: baseTop,
            width: columnWidth - rubyWidth,
            height,
            font: glyphPaint.font,
            color: glyphPaint.fillStyle,
            styles: glyphStyle,
          });
          baseOffset += char.length;
          baseTop += height;
        }
        const readingStyle = {
          ...styles,
          ...run.ruby.styles,
          fontSize: rubySize,
        };
        const readingPaint = resolveCanvasRunPaintStyle(readingStyle);
        const measure = (text: string): number =>
          segmentRubyReading(text).length * readingHeight;
        const readingPieces = run.ruby.readingRuns
          ? placeStyledRubyReading(
              run.ruby.readingRuns,
              groupHeight,
              run.ruby.align,
              measure,
            )
          : placeRubyReading(
              run.ruby.ruby,
              groupHeight,
              run.ruby.align,
              measure,
            ).map((piece) => ({ ...piece, styles: undefined }));
        for (const piece of readingPieces) {
          let top = groupTop + piece.x;
          const pieceStyle = run.ruby.readingRuns
            ? {
                ...resolveEffectiveTextStyleForParagraph(
                  piece.styles,
                  paragraph.style?.styleId,
                  state.document.styles,
                ),
                fontSize: rubySize,
              }
            : readingStyle;
          const piecePaint = run.ruby.readingRuns
            ? resolveCanvasRunPaintStyle(pieceStyle)
            : readingPaint;
          for (const char of segmentRubyReading(piece.text)) {
            readings.push({
              char,
              centerX: columnCenter + (columnWidth - rubyWidth) / 2,
              top,
              font: piecePaint.font,
              color: piecePaint.fillStyle,
              styles: pieceStyle,
              language: run.ruby.lang,
            });
            top += readingHeight;
          }
        }
      }
      y += groupHeight;
      offset += run.text.length;
      continue;
    }

    for (const char of run.text) {
      if (char === "\n") {
        newColumn();
        offset += 1;
        continue;
      }
      if (y + glyphHeight > box.y + box.height && y > box.y) {
        newColumn();
      }
      if (!fits(glyphHeight)) return overflow();
      if (!styles.hidden) {
        glyphs.push({
          char,
          offset,
          centerX: columnCenter - rubyWidth / 2,
          top: y,
          width: columnWidth,
          height: glyphHeight,
          font,
          color,
          styles,
        });
      }
      y += glyphHeight;
      offset += char.length;
    }
  }

  return {
    glyphs,
    readings,
    endColumnRight: columnsRtl
      ? columnRight - columnWidth
      : columnRight + columnWidth,
  };
}

/**
 * Paint a paragraph as upright glyphs stacked top→bottom inside `box`.
 * Successive columns (after a hard break or when the box overflows) advance
 * right→left when `columnsRtl`, otherwise left→right. Returns the far edge
 * consumed so callers can chain paragraphs as adjacent columns.
 */
export function drawStackedParagraph(
  ctx: CanvasRenderingContext2D,
  paragraph: EditorParagraphNode,
  state: EditorState,
  box: VerticalBox,
  startColumn: number,
  columnsRtl = true,
): number {
  return paintStackedLayout(
    ctx,
    layoutStackedGlyphs(paragraph, state, box, startColumn, columnsRtl),
  );
}

export function paintStackedLayout(
  ctx: CanvasRenderingContext2D,
  layout: StackedLayout,
): number {
  const { glyphs, readings, endColumnRight } = layout;

  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  for (const glyph of glyphs) {
    ctx.font = glyph.font;
    ctx.fillStyle = glyph.color;
    ctx.fillText(glyph.char, glyph.centerX, glyph.top);
    const mark = glyph.styles.emphasisMark;
    if (mark && mark !== "none") {
      const emphasisGlyph = EMPHASIS_GLYPH[mark];
      if (emphasisGlyph) {
        const markSize = Math.max(4, glyph.height * 0.35);
        const side = mark === "underDot" ? -1 : 1;
        ctx.save();
        ctx.font = `400 ${markSize}px Calibri`;
        ctx.fillStyle = glyph.color;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(
          emphasisGlyph,
          glyph.centerX + side * glyph.width * 0.35,
          glyph.top + glyph.height / 2,
        );
        ctx.restore();
      }
    }
    paintStackedDecorations(
      ctx,
      glyph.styles,
      glyph.centerX,
      glyph.top,
      glyph.height,
    );
  }
  for (const reading of readings) {
    ctx.font = reading.font;
    ctx.fillStyle = reading.color;
    ctx.fillText(reading.char, reading.centerX, reading.top);
    paintStackedDecorations(
      ctx,
      reading.styles,
      reading.centerX,
      reading.top,
      (reading.styles.fontSize ?? DEFAULT_FONT_SIZE_PX) * STACK_LINE_FACTOR,
    );
  }
  ctx.restore();

  return endColumnRight;
}

function paintStackedDecorations(
  ctx: CanvasRenderingContext2D,
  styles: EditorTextStyle,
  centerX: number,
  top: number,
  height: number,
): void {
  for (const decoration of stackedTextDecorations(
    styles,
    centerX,
    top,
    height,
  )) {
    ctx.save();
    ctx.strokeStyle = decoration.color;
    ctx.lineWidth = decoration.width;
    ctx.setLineDash(decoration.dash ?? []);
    ctx.beginPath();
    ctx.moveTo(decoration.points[0]!.x, decoration.points[0]!.y);
    for (const point of decoration.points.slice(1))
      ctx.lineTo(point.x, point.y);
    ctx.stroke();
    ctx.restore();
  }
}
