import { resolveSmartArtTextPreviewSource } from "@/core/commands/nativeSmartArtSourceText.js";
import type {
  EditorDocument,
  EditorLayoutFragment,
  EditorLayoutLine,
  EditorParagraphNode,
  EditorTextStyle,
  EditorPageSettings,
} from "@/core/model.js";
import {
  resolveEffectiveParagraphStyle,
  resolveEffectiveTextStyleForParagraph,
  resolveTextStyleForChar,
} from "@/core/model.js";
import { resolveOpenTypeFeatureTags } from "@/core/textStyleMappings.js";
import {
  TEXT_BASELINE_RATIO,
  resolveTextAlignmentBaselineOffset,
} from "@/core/layoutConstants.js";
import { PdfFontRegistry } from "@/export/pdf/fonts/PdfFontRegistry.js";
import { isCjkCharacter } from "@/export/pdf/writer/cjkFonts.js";
import { measureCharacterWidth } from "@/ui/textMeasurement/characterWidth.js";
import {
  placeRubyReading,
  placeStyledRubyReading,
} from "@/ui/textMeasurement/rubyPlacement.js";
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
  getSignatureLineFloatingGeometry,
  resolveFloatingObjectRect,
} from "@/layoutProjection/floatingObjects.js";
import { resolveInlineSignatureLineRect } from "@/layoutProjection/signatureLine.js";
import { drawSignatureLineObject } from "./drawSignatureLine.js";
import { resolveHorizontalRuleRect } from "@/layoutProjection/horizontalRule.js";
import {
  resolveDecorationLineY,
  DOUBLE_STRIKE_OFFSET_PX,
} from "@/core/decorationGeometry.js";
import {
  isHiddenTextSuppressed,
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
  groupSlotChunksByBidiLevel,
  type TextChunkCtx,
} from "./fragment/pdfTextChunks.js";

export { drawFragmentHighlight, drawFragmentShading, drawFragmentBorder };
export { drawFragmentEmphasis };

export interface PdfFloatingImageParagraphContext {
  writer: OasisPdfWriter;
  pageIndex: number;
  document: EditorDocument;
  pageSettings: EditorPageSettings;
  contentLeft: number;
  contentTop: number;
  contentWidth: number;
  paragraphTop: number;
  cellBounds?: { left: number; right: number };
}

export async function drawFloatingImageFragmentForParagraph(options: {
  context: PdfFloatingImageParagraphContext;
  line: EditorLayoutLine;
  fragment: EditorLayoutLine["fragments"][number];
  layer: "behind" | "front";
}): Promise<void> {
  const { context, line, fragment } = options;
  const image = fragment.image;
  if (!image?.floating || image.hidden) return;
  const isBehind = Boolean(image.floating.behindDoc);
  if ((options.layer === "behind") !== isBehind) return;
  const slot = line.slots.find(
    (candidate) => candidate.offset === fragment.startOffset,
  );
  const rect = resolveFloatingObjectRect({
    object: getImageFloatingGeometry(image),
    pageSettings: context.pageSettings,
    contentLeft: context.contentLeft,
    contentTop: context.contentTop,
    contentWidth: context.contentWidth,
    paragraphTop: context.paragraphTop,
    lineTop: context.paragraphTop + line.top,
    anchorLeft: context.contentLeft + (slot?.left ?? 0),
    pageIndex: context.pageIndex,
    mirrorMargins: context.document.settings?.mirrorMargins,
    cellBounds: context.cellBounds,
  });
  await drawImageObject(
    context.writer,
    context.pageIndex,
    context.document,
    image,
    pxToPt(rect.x),
    pxToPt(rect.y),
    pxToPt(rect.width),
    pxToPt(rect.height),
  );
}

export async function drawFloatingSignatureLineFragmentForParagraph(options: {
  context: PdfFloatingImageParagraphContext;
  line: EditorLayoutLine;
  fragment: EditorLayoutFragment;
  layer: "behind" | "front";
}): Promise<void> {
  const { context, line, fragment } = options;
  const data = fragment.signatureLine;
  if (!data?.floating) return;
  const isBehind = Boolean(data.floating.behindDoc);
  if ((options.layer === "behind") !== isBehind) return;
  const slot = line.slots.find(
    (candidate) => candidate.offset === fragment.startOffset,
  );
  const rect = resolveFloatingObjectRect({
    object: getSignatureLineFloatingGeometry(data),
    pageSettings: context.pageSettings,
    contentLeft: context.contentLeft,
    contentTop: context.contentTop,
    contentWidth: context.contentWidth,
    paragraphTop: context.paragraphTop,
    lineTop: context.paragraphTop + line.top,
    anchorLeft: context.contentLeft + (slot?.left ?? 0),
    pageIndex: context.pageIndex,
    mirrorMargins: context.document.settings?.mirrorMargins,
    cellBounds: context.cellBounds,
  });
  await drawSignatureLineObject(
    context.writer,
    context.pageIndex,
    context.document,
    data,
    { left: rect.x, top: rect.y, width: rect.width, height: rect.height },
  );
}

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
  cellBounds?: { left: number; right: number };
}): Promise<void> {
  const context: PdfFloatingImageParagraphContext = {
    writer: options.writer,
    pageIndex: options.pageIndex,
    document: options.document,
    pageSettings: options.pageSettings,
    contentLeft: options.contentLeft,
    contentTop: options.contentTop,
    contentWidth: options.contentWidth,
    paragraphTop: options.paragraphTop,
    cellBounds: options.cellBounds,
  };
  for (const line of options.lines) {
    for (const fragment of line.fragments) {
      await drawFloatingImageFragmentForParagraph({
        context,
        line,
        fragment,
        layer: options.layer,
      });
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
  styles: Required<EditorTextStyle>,
  line: EditorLayoutLine,
  fragment: EditorLayoutFragment,
  paragraphAlign: string,
): void {
  const hasBidiLevels = chars.some(({ bidiLevel }) => bidiLevel !== undefined);
  const chunks = hasBidiLevels
    ? groupSlotChunksByBidiLevel(chars)
    : line.positionedText || chars.some(({ char }) => isCjkCharacter(char))
      ? chars.map((char) => [char])
      : paragraphAlign === "justify"
        ? groupSlotChunksByWhitespace(chars)
        : groupSlotChunksByOffsetGaps(chars);
  const sameScriptPaint = (
    left: EditorTextStyle,
    right: EditorTextStyle,
  ): boolean =>
    left.fontFamily === right.fontFamily &&
    left.fontSize === right.fontSize &&
    Boolean(left.bold) === Boolean(right.bold) &&
    Boolean(left.italic) === Boolean(right.italic);
  for (const chunk of chunks) {
    let segment: typeof chunk = [];
    let segmentReduced = false;
    let segmentStyles: Required<EditorTextStyle> = styles;
    const flush = (): void => {
      if (segment.length === 0) return;
      const text = segment
        .map((char): string =>
          resolveRenderedTextChar(char.char, segmentStyles),
        )
        .join("");
      if (text.length > 0) {
        const baseFontSizePt = textStyleToFontSizePt(segmentStyles);
        const fontSizePt = segmentReduced
          ? baseFontSizePt * 0.8
          : baseFontSizePt;
        const face = chunkCtx.fontRegistry.resolveFontFace({
          fontFamily: segmentStyles.fontFamily,
          bold: segmentStyles.bold,
          italic: segmentStyles.italic,
        });
        const rtl = (segment[0]!.bidiLevel ?? 0) % 2 === 1;
        const left = rtl
          ? Math.min(...segment.map((char) => char.left))
          : segment[0]!.left;
        emitTextChunk(
          {
            ...chunkCtx,
            fontSizePt,
            styles: {
              ...chunkCtx.styles,
              ...segmentStyles,
            },
            baseTextOptions: {
              ...chunkCtx.baseTextOptions,
              fontSize: fontSizePt,
              bold: segmentStyles.bold,
              italic: segmentStyles.italic,
              fontResourceName: face.writerResourceName,
              eastAsianLanguage:
                segmentStyles.language?.eastAsia ??
                segmentStyles.language?.value ??
                undefined,
              characterSpacing: segmentStyles.characterSpacing ?? 0,
              horizontalScale: segmentStyles.characterScale ?? 100,
              fontFeatures: resolveOpenTypeFeatureTags(
                segmentStyles,
                baseFontSizePt,
              ),
              ...(rtl ? { rtl: true } : {}),
            },
          },
          originX + left,
          text,
        );
      }
      segment = [];
    };
    for (const char of chunk) {
      const charStyles = resolveTextStyleForChar(styles, char.char) ?? styles;
      const reduced = Boolean(
        charStyles.smallCaps && isLowercaseSmallCapsChar(char.char),
      );
      if (
        segment.length > 0 &&
        (reduced !== segmentReduced ||
          !sameScriptPaint(segmentStyles, charStyles))
      ) {
        flush();
      }
      segmentReduced = reduced;
      segmentStyles = charStyles;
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
  if (fragment.horizontalRule) {
    const slot =
      line.slots.find((c): boolean => c.offset === fragment.startOffset) ??
      line.slots.find((c): boolean => c.offset >= fragment.startOffset);
    if (!slot) return;
    const rule = fragment.horizontalRule;
    const rect = resolveHorizontalRuleRect({
      rule,
      line,
      slotLeft: slot.left,
      originX,
      originY,
    });
    const translucent = rule.opacity !== undefined && rule.opacity < 1;
    if (translucent) writer.saveGraphicsState(pageIndex);
    if (translucent) writer.setOpacity(pageIndex, rule.opacity!);
    writer.drawRect(pageIndex, {
      x: pxToPt(rect.left),
      y: pxToPt(rect.top),
      width: pxToPt(rect.width),
      height: pxToPt(rect.height),
      ...(rule.color ? { fill: rule.color } : {}),
      ...(rule.strokeColor
        ? {
            stroke: rule.strokeColor,
            lineWidth: rule.strokeWidth ?? 0.75,
          }
        : {}),
    });
    if (translucent) writer.restoreGraphicsState(pageIndex);
    return;
  }
  if (fragment.signatureLine) {
    if (fragment.signatureLine.floating) return;
    const slot =
      line.slots.find((c): boolean => c.offset === fragment.startOffset) ??
      line.slots.find((c): boolean => c.offset >= fragment.startOffset);
    if (!slot) return;
    const data = fragment.signatureLine;
    await drawSignatureLineObject(
      writer,
      pageIndex,
      document,
      data,
      resolveInlineSignatureLineRect({
        line,
        slotLeft: slot.left,
        originX,
        originY,
        width: data.width,
        height: data.height,
      }),
    );
    return;
  }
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
    if (fragment.image.floating || fragment.image.hidden) return;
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
    if (fragment.textBox.floating || fragment.textBox.hidden) return;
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
      mathSettings: document.settings?.math,
      lineHeight: line.height,
      maxWidth: line.availableWidth,
    });
    return;
  }

  const styles = resolveEffectiveTextStyleForParagraph(
    fragment.styles,
    paragraph.style?.styleId,
    document.styles,
  );
  if (isHiddenTextSuppressed(styles)) return;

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
    eastAsianLanguage:
      styles.language?.eastAsia ?? styles.language?.value ?? undefined,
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
    fontRegistry,
    pageIndex,
    baselineY,
    fontSizePt,
    mainColor,
    gradientShadingName,
    styles,
    baseTextOptions,
  };

  if (fragment.ruby?.baseRuns) {
    let offset = 0;
    for (const span of fragment.ruby.baseRuns) {
      const start = fragment.startOffset + offset;
      offset += span.text.length;
      const end = fragment.startOffset + offset;
      const partChars = chars.filter(
        (char) => char.offset >= start && char.offset < end,
      );
      if (!partChars.length) continue;
      const partStyles = resolveEffectiveTextStyleForParagraph(
        span.styles,
        paragraph.style?.styleId,
        document.styles,
      );
      const partFontSize = textStyleToFontSizePt(partStyles);
      const partFace = fontRegistry.resolveFontFace({
        fontFamily: partStyles.fontFamily,
        bold: partStyles.bold,
        italic: partStyles.italic,
      });
      emitFragmentGlyphs(
        {
          ...chunkCtx,
          fontSizePt: partFontSize,
          mainColor: partStyles.color ?? "#000000",
          styles: partStyles,
          baseTextOptions: {
            ...baseTextOptions,
            fontSize: partFontSize,
            bold: partStyles.bold,
            italic: partStyles.italic,
            fontResourceName: partFace.writerResourceName,
            eastAsianLanguage:
              partStyles.language?.eastAsia ??
              partStyles.language?.value ??
              undefined,
            characterSpacing: partStyles.characterSpacing ?? 0,
            horizontalScale: partStyles.characterScale ?? 100,
            fontFeatures: resolveOpenTypeFeatureTags(partStyles, partFontSize),
          },
        },
        partChars,
        originX,
        partStyles,
        line,
        { ...fragment, endOffset: end },
        paragraphAlign,
      );
    }
  } else {
    emitFragmentGlyphs(
      chunkCtx,
      chars,
      originX,
      styles,
      line,
      fragment,
      paragraphAlign,
    );
  }

  if (fragment.ruby) {
    const start = line.slots.find(
      (slot) => slot.offset === fragment.startOffset,
    );
    const end = line.slots.find((slot) => slot.offset === fragment.endOffset);
    if (start && end) {
      const ruby = fragment.ruby;
      const readingStyle = {
        ...styles,
        ...ruby.styles,
        fontSize: ruby.size * PX_PER_POINT,
      };
      const face = fontRegistry.resolveFontFace({
        fontFamily: readingStyle.fontFamily,
        bold: readingStyle.bold,
        italic: readingStyle.italic,
      });
      const measure = (text: string): number =>
        Array.from(text).reduce(
          (sum, char) =>
            sum +
            measureCharacterWidth(char, readingStyle, ruby.size * PX_PER_POINT),
          0,
        );
      const pieces = ruby.readingRuns
        ? placeStyledRubyReading(
            ruby.readingRuns,
            end.left - start.left,
            ruby.align,
            (text, spanStyle) => {
              const style = {
                ...resolveEffectiveTextStyleForParagraph(
                  spanStyle,
                  paragraph.style?.styleId,
                  document.styles,
                ),
                fontSize: ruby.size * PX_PER_POINT,
              };
              return Array.from(text).reduce(
                (sum, char) =>
                  sum +
                  measureCharacterWidth(char, style, ruby.size * PX_PER_POINT),
                0,
              );
            },
          )
        : placeRubyReading(
            ruby.ruby,
            end.left - start.left,
            ruby.align,
            measure,
          ).map((piece) => ({ ...piece, styles: undefined }));
      for (const piece of pieces) {
        const pieceStyle = ruby.readingRuns
          ? {
              ...resolveEffectiveTextStyleForParagraph(
                piece.styles,
                paragraph.style?.styleId,
                document.styles,
              ),
              fontSize: ruby.size * PX_PER_POINT,
            }
          : readingStyle;
        const pieceFace = ruby.readingRuns
          ? fontRegistry.resolveFontFace({
              fontFamily: pieceStyle.fontFamily,
              bold: pieceStyle.bold,
              italic: pieceStyle.italic,
            })
          : face;
        let left = piece.x;
        for (const char of Array.from(piece.text)) {
          writer.drawText(pageIndex, {
            x: pxToPt(originX + start.left + left),
            y: pxToPt(baselineY - ruby.raise * PX_PER_POINT),
            text: char,
            fontSize: ruby.size,
            fontResourceName: pieceFace.writerResourceName,
            bold: pieceStyle.bold,
            italic: pieceStyle.italic,
            color: pieceStyle.color ?? "#000000",
            eastAsianLanguage:
              ruby.lang ?? pieceStyle.language?.eastAsia ?? undefined,
          });
          left += measureCharacterWidth(
            char,
            pieceStyle,
            ruby.size * PX_PER_POINT,
          );
        }
        const x1 = originX + start.left + piece.x;
        const x2 = originX + start.left + left;
        const readingBaseline = baselineY - ruby.raise * PX_PER_POINT;
        const stroke = pieceStyle.color ?? "#000000";
        if (pieceStyle.underline)
          drawUnderlineWithStyle(
            writer,
            pageIndex,
            x1,
            x2,
            readingBaseline + 1,
            pieceStyle.underlineColor ?? stroke,
            pieceStyle.underlineStyle,
          );
        const strikeY = readingBaseline - ruby.size * PX_PER_POINT * 0.3;
        if (pieceStyle.strike || pieceStyle.doubleStrike) {
          const offsets = pieceStyle.doubleStrike
            ? [-DOUBLE_STRIKE_OFFSET_PX, DOUBLE_STRIKE_OFFSET_PX]
            : [0];
          for (const offset of offsets)
            writer.drawLine(pageIndex, {
              x1: pxToPt(x1),
              x2: pxToPt(x2),
              y1: pxToPt(strikeY + offset),
              y2: pxToPt(strikeY + offset),
              stroke,
              lineWidth: pxToPt(1),
            });
        }
      }
    }
  }

  let decorationOffset = 0;
  for (const span of fragment.ruby?.baseRuns ?? [
    { text: fragment.text, styles: fragment.styles },
  ]) {
    const start = decorationOffset;
    decorationOffset += span.text.length;
    const part = fragment.ruby?.baseRuns
      ? {
          ...fragment,
          chars: fragment.chars.filter(
            (char) =>
              char.runOffset >= start && char.runOffset < decorationOffset,
          ),
        }
      : fragment;
    const partStyles = fragment.ruby?.baseRuns
      ? resolveEffectiveTextStyleForParagraph(
          span.styles,
          paragraph.style?.styleId,
          document.styles,
        )
      : styles;
    if (partStyles.underline) {
      drawFragmentDecoration(
        writer,
        pageIndex,
        line,
        part,
        originX,
        originY,
        partStyles,
        "underline",
      );
    }
    if (partStyles.strike) {
      drawFragmentDecoration(
        writer,
        pageIndex,
        line,
        part,
        originX,
        originY,
        partStyles,
        "strike",
      );
    }
    if (partStyles.doubleStrike) {
      drawFragmentDecoration(
        writer,
        pageIndex,
        line,
        part,
        originX,
        originY,
        partStyles,
        "doubleStrike",
      );
    }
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
