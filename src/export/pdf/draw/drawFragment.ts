import { resolveSmartArtTextPreviewSource } from "@/core/commands/nativeSmartArtSourceText.js";
import type {
  EditorDocument,
  EditorLayoutFragment,
  EditorLayoutLine,
  EditorParagraphNode,
  EditorTextStyle,
  EditorPageSettings,
  EditorCaretSlot,
} from "@/core/model.js";
import {
  resolveEffectiveParagraphStyle,
  resolveEffectiveTextStyleForParagraph,
} from "@/core/model.js";
import { resolveOpenTypeFeatureTags } from "@/core/textStyleMappings.js";
import {
  TEXT_BASELINE_RATIO,
  resolveTextAlignmentBaselineOffset,
} from "@/core/layoutConstants.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { paintTextBox } from "./drawTextBoxShape.js";
import type { BlockDrawers } from "./blockDrawers.js";
import { drawImageObject } from "./drawImageObject.js";
import { OasisPdfWriter } from "@/export/pdf/OasisPdfWriter.js";
import {
  DEFAULT_FONT_SIZE_PX,
  pxToPt,
  ptToPx,
  textStyleToFontSizePt,
} from "@/export/pdf/units.js";
import {
  resolveFragmentBounds,
  resolveFragmentSlots,
} from "./fragmentGeometry.js";
import { PX_PER_POINT } from "@/layoutProjection/constants.js";
import {
  getImageFloatingGeometry,
  resolveFloatingObjectRect,
} from "@/layoutProjection/floatingObjects.js";
import {
  resolveDecorationLineY,
  DOUBLE_STRIKE_OFFSET_PX,
} from "@/core/decorationGeometry.js";
import {
  isLowercaseSmallCapsChar,
  resolveRenderedTextChar,
} from "@/core/smallCaps.js";
import {
  resolveNativeSmartArtRun,
  resolveSmartArtCachedScene,
} from "@/ooxml/word/nativeSmartArtSource.js";
import {
  drawNativeSmartArtToPdf,
  drawCachedSmartArtToPdf,
} from "./drawNativeSmartArt.js";
import { drawMathExpressionToPdf } from "./drawMath.js";
import {
  drawAuthoredNativeChartToPdf,
  tryDrawNativeChartToPdf,
} from "./drawNativeChart.js";

// Fragment-level sub-modules — each owns one rendering concern.
import {
  drawFragmentHighlight,
  drawFragmentShading,
  drawFragmentBorder,
} from "./fragment/pdfRunBackground.js";
import { resolveGradientShadingName } from "./fragment/pdfGradient.js";
import { drawUnderlineWithStyle } from "./fragment/pdfTextDecoration.js";
import {
  drawFragmentEmphasis,
  drawTabLeaders,
} from "./fragment/pdfEmphasisAndTabLeaders.js";
import {
  emitTextChunk,
  groupSlotChunksByWhitespace,
  groupSlotChunksByOffsetGaps,
  type TextChunkCtx,
} from "./fragment/pdfTextChunks.js";

export { drawFragmentHighlight, drawFragmentShading, drawFragmentBorder };
export { drawFragmentEmphasis };

export async function drawFloatingImagesForParagraph(options: {
  writer: OasisPdfWriter;
  pageIndex: number;
  lines: EditorLayoutLine[];
  document: EditorDocument;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  layer: "behind" | "front";
}): Promise<void> {
  for (const line of options.lines) {
    const slots = new Map(
      line.slots.map((slot): [number, EditorCaretSlot] => [slot.offset, slot]),
    );
    for (const fragment of line.fragments) {
      const image = fragment.image;
      if (!image?.floating) continue;
      const isBehind = Boolean(image.floating.behindDoc);
      if ((options.layer === "behind") !== isBehind) continue;
      const slot = slots.get(fragment.startOffset);
      const rect = resolveFloatingObjectRect({
        object: getImageFloatingGeometry(image),
        pageSettings: options.pageSettings,
        contentLeft: options.contentLeft,
        contentTop: options.contentTop,
        contentWidth: options.contentWidth,
        paragraphTop: options.paragraphTop,
        lineTop: options.paragraphTop + line.top,
        anchorLeft: options.contentLeft + (slot?.left ?? 0),
      });
      await drawImageObject(
        options.writer,
        options.pageIndex,
        options.document,
        image,
        pxToPt(rect.x),
        pxToPt(rect.y),
        pxToPt(rect.width),
        pxToPt(rect.height),
      );
    }
  }
}

export function drawFragmentDecoration(
  writer: OasisPdfWriter,
  pageIndex: number,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  originX: number,
  originY: number,
  styles: Required<EditorTextStyle>,
  kind: "underline" | "strike" | "doubleStrike",
): void {
  const bounds = resolveFragmentBounds(
    line,
    fragment,
    styles.fontSize ?? DEFAULT_FONT_SIZE_PX,
  );
  if (!bounds) return;

  const y = originY + resolveDecorationLineY(kind, line.top, line.height);
  const x1 = originX + bounds.left;
  const x2 = originX + bounds.right;
  const stroke =
    kind === "underline"
      ? (styles.underlineColor ?? styles.color ?? "#000000")
      : (styles.color ?? "#000000");

  if (kind === "strike") {
    writer.drawLine(pageIndex, {
      x1: pxToPt(x1),
      y1: pxToPt(y),
      x2: pxToPt(x2),
      y2: pxToPt(y),
      stroke,
      lineWidth: pxToPt(1),
    });
    return;
  }
  if (kind === "doubleStrike") {
    writer.drawLine(pageIndex, {
      x1: pxToPt(x1),
      y1: pxToPt(y - DOUBLE_STRIKE_OFFSET_PX),
      x2: pxToPt(x2),
      y2: pxToPt(y - DOUBLE_STRIKE_OFFSET_PX),
      stroke,
      lineWidth: pxToPt(1),
    });
    writer.drawLine(pageIndex, {
      x1: pxToPt(x1),
      y1: pxToPt(y + DOUBLE_STRIKE_OFFSET_PX),
      x2: pxToPt(x2),
      y2: pxToPt(y + DOUBLE_STRIKE_OFFSET_PX),
      stroke,
      lineWidth: pxToPt(1),
    });
    return;
  }

  drawUnderlineWithStyle(
    writer,
    pageIndex,
    x1,
    x2,
    y,
    stroke,
    styles.underlineStyle,
  );
}

function drawLinkAnnotation(
  writer: OasisPdfWriter,
  pageIndex: number,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  originX: number,
  originY: number,
  styles: EditorTextStyle,
): void {
  if (!styles.link) return;
  const linkBounds = resolveFragmentBounds(
    line,
    fragment,
    styles.fontSize ?? DEFAULT_FONT_SIZE_PX,
  );
  if (!linkBounds || linkBounds.right <= linkBounds.left) return;
  const isInternal = styles.link.startsWith("#");
  writer.addLinkAnnotation(pageIndex, {
    x: pxToPt(originX + linkBounds.left),
    y: pxToPt(originY + line.top),
    width: pxToPt(linkBounds.right - linkBounds.left),
    height: pxToPt(line.height),
    ...(isInternal ? { destName: styles.link.slice(1) } : { uri: styles.link }),
  });
}

function emitFragmentGlyphs(
  chunkCtx: TextChunkCtx,
  chars: ReturnType<typeof resolveFragmentSlots>,
  originX: number,
  styles: EditorTextStyle,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  paragraphAlign: string,
): void {
  const chunks =
    paragraphAlign === "justify"
      ? groupSlotChunksByWhitespace(chars)
      : groupSlotChunksByOffsetGaps(chars);
  for (const chunk of chunks) {
    let segment: typeof chunk = [];
    let segmentReduced = false;
    const flush = (): void => {
      if (segment.length === 0) return;
      const text = segment
        .map((char): string => resolveRenderedTextChar(char.char, styles))
        .join("");
      if (text.length > 0) {
        const fontSizePt = segmentReduced
          ? chunkCtx.fontSizePt * 0.8
          : chunkCtx.fontSizePt;
        emitTextChunk(
          {
            ...chunkCtx,
            fontSizePt,
            baseTextOptions: {
              ...chunkCtx.baseTextOptions,
              fontSize: fontSizePt,
            },
          },
          originX + segment[0]!.left,
          text,
        );
      }
      segment = [];
    };
    for (const char of chunk) {
      const reduced = Boolean(
        styles.smallCaps && isLowercaseSmallCapsChar(char.char),
      );
      if (segment.length > 0 && reduced !== segmentReduced) flush();
      segmentReduced = reduced;
      segment.push(char);
    }
    flush();
  }
  // Trailing hyphen on last fragment of an auto-hyphenated line.
  if (line.trailingHyphen && fragment.endOffset >= line.endOffset) {
    const endSlot =
      line.slots.find((slot): boolean => slot.offset === line.endOffset) ??
      line.slots[line.slots.length - 1];
    if (endSlot) emitTextChunk(chunkCtx, originX + endSlot.left, "-");
  }
}

export async function drawFragmentText(
  writer: OasisPdfWriter,
  pageIndex: number,
  paragraph: EditorParagraphNode,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  document: EditorDocument,
  originX: number,
  originY: number,
  fontRegistry: PdfFontRegistry,
  drawers: BlockDrawers,
): Promise<void> {
  if (fragment.opaque) {
    if (fragment.floatingChart) return;
    const slot = line.slots.find((c) => c.offset === fragment.startOffset);
    if (!slot) return;
    const x = originX + slot.left,
      y = originY + line.top + line.height - fragment.opaque.height;
    const w = fragment.opaque.width,
      h = fragment.opaque.height;
    if (
      tryDrawNativeChartToPdf(
        writer,
        fontRegistry,
        pageIndex,
        document,
        fragment.opaque,
        { x, y, width: w, height: h },
        paragraph.id,
      )
    ) {
      return;
    }
    const smartArtSource = resolveSmartArtTextPreviewSource(
      document,
      paragraph.id,
      fragment.opaque,
    );
    const cache = resolveSmartArtCachedScene(
      smartArtSource,
      fragment.opaque,
      document.design?.themeData,
    );
    if (cache) {
      drawCachedSmartArtToPdf(writer, fontRegistry, pageIndex, cache, x, y);
      return;
    }
    const diagram = resolveNativeSmartArtRun(smartArtSource, fragment.opaque);
    if (diagram) {
      drawNativeSmartArtToPdf(writer, fontRegistry, pageIndex, diagram, x, y);
      return;
    }
    for (const [x1, y1, x2, y2] of [
      [x, y, x + w, y],
      [x + w, y, x + w, y + h],
      [x + w, y + h, x, y + h],
      [x, y + h, x, y],
      [x, y, x + w, y + h],
    ]) {
      writer.drawLine(pageIndex, {
        x1: pxToPt(x1!),
        y1: pxToPt(y1!),
        x2: pxToPt(x2!),
        y2: pxToPt(y2!),
        stroke: "#64748b",
        lineWidth: 0.75,
      });
    }
    return;
  }
  if (fragment.nativeSmartArt) {
    const slot = line.slots.find((c) => c.offset === fragment.startOffset);
    if (!slot) return;
    const diagram = fragment.nativeSmartArt;
    drawNativeSmartArtToPdf(
      writer,
      fontRegistry,
      pageIndex,
      diagram,
      originX + slot.left,
      originY + line.top + line.height - diagram.height,
    );
    return;
  }
  if (fragment.nativeChart) {
    if (fragment.floatingChart) return;
    const slot =
      line.slots.find((c): boolean => c.offset === fragment.startOffset) ??
      line.slots.find((c): boolean => c.offset >= fragment.startOffset);
    if (!slot) return;
    const chart = fragment.nativeChart;
    const rect = {
      x: originX + slot.left,
      y: originY + line.top + line.height - chart.height,
      width: chart.width,
      height: chart.height,
    };
    if (
      drawAuthoredNativeChartToPdf(
        writer,
        fontRegistry,
        pageIndex,
        chart,
        rect,
        document.design?.themeData,
      )
    ) {
      return;
    }
    writer.drawRect(pageIndex, {
      x: pxToPt(rect.x),
      y: pxToPt(rect.y),
      width: pxToPt(rect.width),
      height: pxToPt(rect.height),
      stroke: "#64748b",
      lineWidth: 0.75,
    });
    return;
  }
  if (fragment.image) {
    if (fragment.image.floating) return;
    const slot =
      line.slots.find((c): boolean => c.offset === fragment.startOffset) ??
      line.slots.find((c): boolean => c.offset >= fragment.startOffset);
    if (!slot) return;
    await drawImageObject(
      writer,
      pageIndex,
      document,
      fragment.image,
      pxToPt(originX + slot.left),
      pxToPt(originY + line.top + line.height - fragment.image.height),
      pxToPt(fragment.image.width),
      pxToPt(fragment.image.height),
    );
    return;
  }

  if (fragment.textBox) {
    if (fragment.textBox.floating) return;
    const slot =
      line.slots.find((c): boolean => c.offset === fragment.startOffset) ??
      line.slots.find((c): boolean => c.offset >= fragment.startOffset);
    if (!slot) return;
    await paintTextBox(
      writer,
      fragment.textBox,
      { document, fontRegistry, pageIndex },
      originX + slot.left,
      originY + line.top + line.height - fragment.textBox.height,
      fragment.textBox.width,
      fragment.textBox.height,
      drawers,
    );
    return;
  }

  if (fragment.math) {
    const slot =
      line.slots.find((c): boolean => c.offset === fragment.startOffset) ??
      line.slots.find((c): boolean => c.offset >= fragment.startOffset);
    if (!slot) return;
    const styles = resolveEffectiveTextStyleForParagraph(
      fragment.styles,
      paragraph.style?.styleId,
      document.styles,
    );
    drawMathExpressionToPdf({
      writer,
      fonts: fontRegistry,
      pageIndex,
      expression: fragment.math,
      x: originX + slot.left,
      baselineY: originY + line.top + line.height * TEXT_BASELINE_RATIO,
      fontSizePx: ptToPx(textStyleToFontSizePt(styles)),
      color: styles.color ?? "#000000",
    });
    return;
  }

  const styles = resolveEffectiveTextStyleForParagraph(
    fragment.styles,
    paragraph.style?.styleId,
    document.styles,
  );
  if (styles.hidden) return;

  const fontFace = fontRegistry.resolveFontFace({
    fontFamily: styles.fontFamily,
    bold: styles.bold,
    italic: styles.italic,
  });
  const fontSizePt = textStyleToFontSizePt(styles);
  const baselineShiftPx = (styles.baselineShift ?? 0) * PX_PER_POINT;
  const paragraphStyle = resolveEffectiveParagraphStyle(
    paragraph.style,
    document.styles,
  );
  const textAlignOffset = resolveTextAlignmentBaselineOffset(
    paragraphStyle.textAlignment,
    styles.fontSize ?? DEFAULT_FONT_SIZE_PX,
    line.height,
  );
  const baselineY =
    originY +
    line.top +
    line.height * TEXT_BASELINE_RATIO -
    baselineShiftPx +
    textAlignOffset;
  const chars = resolveFragmentSlots(line, fragment);
  const text = chars
    .map((char): string => resolveRenderedTextChar(char.char, styles))
    .join("");
  // A tab-only styled run has no glyph slots but still has a leader to paint.
  if (chars.length === 0 || text.length === 0) {
    drawTabLeaders(
      writer,
      pageIndex,
      line,
      fragment,
      originX,
      baselineY,
      styles.color ?? "#000000",
    );
    return;
  }

  drawLinkAnnotation(
    writer,
    pageIndex,
    line,
    fragment,
    originX,
    originY,
    styles,
  );

  drawFragmentShading(
    writer,
    pageIndex,
    line,
    fragment,
    originX,
    originY,
    styles,
  );
  drawFragmentHighlight(
    writer,
    pageIndex,
    line,
    fragment,
    originX,
    originY,
    styles,
  );
  drawFragmentBorder(
    writer,
    pageIndex,
    line,
    fragment,
    originX,
    originY,
    styles,
  );

  drawTabLeaders(
    writer,
    pageIndex,
    line,
    fragment,
    originX,
    baselineY,
    styles.color ?? "#000000",
  );

  const paragraphAlign =
    resolveEffectiveParagraphStyle(paragraph.style, document.styles).align ??
    "left";
  const fontFeatures = resolveOpenTypeFeatureTags(
    styles,
    textStyleToFontSizePt(styles),
  );
  const baseTextOptions = {
    fontSize: fontSizePt,
    bold: styles.bold,
    italic: styles.italic,
    fontResourceName: fontFace.writerResourceName,
    characterSpacing: styles.characterSpacing ?? 0,
    horizontalScale: styles.characterScale ?? 100,
    fontFeatures,
  };
  const mainColor =
    styles.textFill?.type === "solid"
      ? styles.textFill.color
      : styles.textFill?.type === "gradient" && styles.textFill.stops[0]
        ? styles.textFill.stops[0].color
        : (styles.color ?? "#000000");
  const gradientShadingName = resolveGradientShadingName(
    writer,
    pageIndex,
    line,
    fragment,
    originX,
    originY,
    styles,
  );
  const chunkCtx: TextChunkCtx = {
    writer,
    pageIndex,
    baselineY,
    fontSizePt,
    mainColor,
    gradientShadingName,
    styles,
    baseTextOptions,
  };

  emitFragmentGlyphs(
    chunkCtx,
    chars,
    originX,
    styles,
    line,
    fragment,
    paragraphAlign,
  );

  if (styles.underline) {
    drawFragmentDecoration(
      writer,
      pageIndex,
      line,
      fragment,
      originX,
      originY,
      styles,
      "underline",
    );
  }
  if (styles.strike) {
    drawFragmentDecoration(
      writer,
      pageIndex,
      line,
      fragment,
      originX,
      originY,
      styles,
      "strike",
    );
  }
  if (styles.doubleStrike) {
    drawFragmentDecoration(
      writer,
      pageIndex,
      line,
      fragment,
      originX,
      originY,
      styles,
      "doubleStrike",
    );
  }
  if (styles.emphasisMark) {
    drawFragmentEmphasis(
      writer,
      pageIndex,
      line,
      fragment,
      originX,
      originY,
      styles,
    );
  }
}
