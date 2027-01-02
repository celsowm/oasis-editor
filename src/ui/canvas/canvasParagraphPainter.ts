import { resolveSmartArtTextPreviewSource } from "@/core/commands/nativeSmartArtSourceText.js";
import { mirrorBidiChar } from "@/core/text/bidi.js";
import { getSelectedSmartArtNodeId } from "@/core/commands/nativeSmartArtSelection.js";
import type {
  EditorLayoutLine,
  EditorParagraphNode,
  EditorState,
} from "@/core/model.js";
import {
  resolveEffectiveTextStyleForParagraph,
  resolveParagraphList,
  resolveTextStyleForChar,
} from "@/core/model.js";
import { resolveEffectiveParagraphStyle } from "@/core/model.js";
import { DEFAULT_FONT_SIZE_PX, PX_PER_POINT } from "@/core/units.js";
import {
  TEXT_BASELINE_RATIO,
  resolveTextAlignmentBaselineOffset,
} from "@/core/layoutConstants.js";
import { isHiddenTextSuppressed } from "@/core/smallCaps.js";
import { createEditorLogger } from "@/utils/logger.js";
import { CANVAS_MUTED_MARK_COLOR } from "./canvasTheme.js";
import { resolveListPrefix } from "./listNumbering.js";
import {
  paintNativeSmartArt,
  tryPaintImportedSmartArt,
} from "./canvasNativeSmartArtPainter.js";
import { paintTextBox } from "./canvasTextBoxPainter.js";
import {
  paintAuthoredNativeChart,
  tryPaintNativeChart,
} from "./canvasNativeChartPainter.js";
import { resolveTextBoxRenderHeight } from "./textBoxRenderHeight.js";
import { resolveInlineObjectRect } from "./canvasInlineReaders.js";
import { resolveHorizontalRuleRect } from "@/layoutProjection/horizontalRule.js";
import { drawInlineSignatureLineFragment } from "./paragraph/canvasSignatureLine.js";
import type { CanvasBlockPainters } from "./canvasBlockPainters.js";
import { resolveMetricCompatibleFamily } from "@/export/pdf/fonts/officeFontAssets.js";
import {
  getAlignedListLabelInset,
  getListLabelInset,
  getListSuffixGapPx,
  mirrorParagraphForPage,
} from "@/core/geometry/indentation.js";
import {
  applyCanvasTextFeatureHints,
  resolveCanvasRunPaintStyle,
} from "./canvasFontResolution.js";
import { getCachedCanvasImage } from "./canvasImageCache.js";
import { resolveImageSrc } from "@/core/model.js";
import { drawMathExpression } from "@/ui/math/mathPainter.js";
import {
  placeRubyReading,
  placeStyledRubyReading,
} from "@/ui/textMeasurement/rubyPlacement.js";
import {
  fieldCodeHiddenOffsets,
  getFieldCodeOverlays,
} from "@/core/document/fieldCodeDisplay.js";
import {
  defaultDragPreviewStore,
  type DragPreviewStore,
} from "./dragPreview.js";

// Sub-module imports — each owns one rendering concern.
import {
  drawFragmentHighlight,
  drawFragmentShading,
  drawFragmentBorder,
} from "./paragraph/canvasRunBackground.js";
import {
  drawStyledText,
  drawFragmentReflection,
  resolveCanvasTextFill,
  getRenderedChar,
} from "./paragraph/canvasTextEffects.js";
import {
  drawTextDecoration,
  drawDecorationLine,
} from "./paragraph/canvasTextDecoration.js";
import { drawFragmentEmphasis } from "./paragraph/canvasEmphasis.js";
import {
  drawFloatingImagesForParagraph,
  drawImageFragment,
} from "./paragraph/canvasInlineImage.js";

// Tab-leader helpers (local — only used by drawTextFragment).
import {
  resolveTabLeader,
  drawTabLeader,
} from "./paragraph/canvasTabLeaders.js";

export {
  applyCanvasTextFeatureHints,
  resolveCanvasFontFamily,
  resolveCanvasTextRenderMetrics,
  resolveCanvasRunPaintStyle,
} from "./canvasFontResolution.js";
export { resolveFragmentPaintBounds } from "./paragraph/canvasRunBackground.js";
export { drawFloatingImagesForParagraph };

// ---------------------------------------------------------------------------
// Logging (unchanged behaviour, scoped here so it only applies to paragraph)
// ---------------------------------------------------------------------------
const canvasTextLogger = createEditorLogger("canvas-text");
const loggedCanvasFontKeys = new Set<string>();
const MAX_CANVAS_FONT_LOGS = 40;

function logCanvasFontUse(options: {
  requestedFamily: string | null | undefined;
  metricFamily: string;
  cssFont: string;
  fontSize: number;
  bold: boolean;
  italic: boolean;
  sample: string;
}): void {
  if (loggedCanvasFontKeys.size >= MAX_CANVAS_FONT_LOGS) return;
  const key = [
    options.requestedFamily ?? "",
    options.metricFamily,
    options.fontSize,
    options.bold,
    options.italic,
  ].join("|");
  if (loggedCanvasFontKeys.has(key)) return;
  loggedCanvasFontKeys.add(key);
  const style = options.italic ? "italic " : "";
  const weight = options.bold ? "700" : "400";
  const fontCheck =
    typeof document !== "undefined" && document.fonts
      ? document.fonts.check(
          `${style}${weight} ${options.fontSize}px "${options.metricFamily}"`,
        )
      : "unavailable";
  canvasTextLogger.info("font:use", {
    ...options,
    fontCheck,
    documentFontsStatus:
      typeof document !== "undefined" && document.fonts
        ? document.fonts.status
        : "unavailable",
  });
}

// ---------------------------------------------------------------------------
// drawTextFragment — character-level text run, dispatches to text effects
// ---------------------------------------------------------------------------
function drawTextFragment(
  ctx: CanvasRenderingContext2D,
  line: EditorLayoutLine,
  fragment: EditorLayoutLine["fragments"][number],
  slotByOffset: Map<number, EditorLayoutLine["slots"][number]>,
  state: EditorState,
  styles: ReturnType<typeof resolveEffectiveTextStyleForParagraph>,
  originX: number,
  baselineY: number,
  hiddenOffsets?: ReadonlySet<number>,
): void {
  const scale =
    styles.characterScale && styles.characterScale > 0
      ? styles.characterScale / 100
      : 1;
  const hasManualCharacterSpacing =
    styles.characterSpacing !== undefined &&
    styles.characterSpacing !== null &&
    styles.characterSpacing !== 0;

  let segmentText = "";
  let segmentLeft: number | null = null;
  let segmentStyles = styles;

  const flushSegment = (): void => {
    if (!segmentText || segmentLeft === null) {
      segmentText = "";
      segmentLeft = null;
      return;
    }
    const previousFont = ctx.font;
    ctx.font = resolveCanvasRunPaintStyle(segmentStyles).font;
    drawStyledText(
      ctx,
      segmentText,
      originX + segmentLeft,
      baselineY,
      scale,
      segmentStyles,
    );
    ctx.font = previousFont;
    segmentText = "";
    segmentLeft = null;
  };

  for (const char of fragment.chars) {
    if (hiddenOffsets?.has(char.paragraphOffset)) {
      flushSegment();
      continue;
    }
    if (char.char === "\n") {
      flushSegment();
      continue;
    }
    const slot = slotByOffset.get(char.paragraphOffset);
    if (!slot) {
      flushSegment();
      continue;
    }
    if (char.char === "\t") {
      flushSegment();
      const nextSlot = slotByOffset.get(char.paragraphOffset + 1);
      const leader = resolveTabLeader(line, char.paragraphOffset);
      if (nextSlot && leader) {
        drawTabLeader(
          ctx,
          leader,
          originX + slot.left,
          originX + nextSlot.left,
          baselineY,
        );
      }
      if (state.showParagraphMarks) {
        ctx.save();
        ctx.fillStyle = CANVAS_MUTED_MARK_COLOR;
        ctx.fillText("→", originX + slot.left, baselineY);
        ctx.restore();
      }
      continue;
    }

    const charStyles = resolveTextStyleForChar(styles, char.char) ?? styles;
    const renderedChar = slot.mirrored
      ? mirrorBidiChar(char.char, 1)
      : getRenderedChar(char.char, charStyles);
    const glyphLeft = slot.left + (slot.glyphOffset ?? 0);
    if (styles.smallCaps) {
      flushSegment();
      const previousFont = ctx.font;
      ctx.font = resolveCanvasRunPaintStyle(charStyles, char.char).font;
      drawStyledText(
        ctx,
        renderedChar,
        originX + glyphLeft,
        baselineY,
        scale,
        charStyles,
      );
      ctx.font = previousFont;
      continue;
    }
    if (hasManualCharacterSpacing || line.positionedText) {
      flushSegment();
      const previousFont = ctx.font;
      ctx.font = resolveCanvasRunPaintStyle(charStyles, char.char).font;
      drawStyledText(
        ctx,
        renderedChar,
        originX + glyphLeft,
        baselineY,
        scale,
        charStyles,
      );
      ctx.font = previousFont;
      continue;
    }

    if (char.char === " ") {
      flushSegment();
      segmentLeft = slot.left;
      segmentText = renderedChar;
      segmentStyles = charStyles;
      flushSegment();
      continue;
    }

    if (segmentLeft === null) {
      segmentLeft = slot.left;
      segmentStyles = charStyles;
    } else if (segmentStyles !== charStyles) {
      flushSegment();
      segmentLeft = slot.left;
      segmentStyles = charStyles;
    }
    segmentText += renderedChar;
  }

  flushSegment();
}

// ---------------------------------------------------------------------------
// drawParagraph — main export: iterates lines/fragments and dispatches
// ---------------------------------------------------------------------------
export function drawParagraph(
  ctx: CanvasRenderingContext2D,
  paragraph: EditorParagraphNode,
  lines: EditorLayoutLine[],
  state: EditorState,
  originX: number,
  originY: number,
  onUpdate: () => void,
  painters: CanvasBlockPainters,
  pageIndex = 0,
  /** Editor-scoped preview store (Engine 3.0); absent = shared store. */
  dragPreviewStore?: DragPreviewStore,
): void {
  const previewStore: DragPreviewStore =
    dragPreviewStore ?? defaultDragPreviewStore();
  const overlays = state.showFieldCodes ? getFieldCodeOverlays(paragraph) : [];
  const hiddenOffsets = fieldCodeHiddenOffsets(overlays);
  for (const line of lines) {
    const slotByOffset = new Map<number, (typeof line.slots)[number]>();
    for (const slot of line.slots) {
      slotByOffset.set(slot.offset, slot);
    }
    const baselineY = originY + line.top + line.height * TEXT_BASELINE_RATIO;
    if (line.lineNumber) {
      // Section line numbering (`w:lnNumType`): right-aligned in the margin.
      ctx.save();
      ctx.font = "12px Calibri, sans-serif";
      ctx.fillStyle = "#000000";
      ctx.textAlign = "right";
      ctx.fillText(
        String(line.lineNumber.value),
        originX - line.lineNumber.distance,
        baselineY,
      );
      ctx.restore();
    }
    if (line.barTabPositionsPx?.length) {
      ctx.save();
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = 1;
      ctx.setLineDash([]);
      for (const x of line.barTabPositionsPx) {
        ctx.beginPath();
        ctx.moveTo(originX + x, originY + line.top);
        ctx.lineTo(originX + x, originY + line.top + line.height);
        ctx.stroke();
      }
      ctx.restore();
    }
    const paragraphStyle = resolveEffectiveParagraphStyle(
      paragraph.style,
      state.document.styles,
    );
    const textAlignment = paragraphStyle.textAlignment;

    const listPrefix =
      line.index === 0 &&
      line.startOffset === 0 &&
      !paragraph.continuesFromPreviousSegment
        ? resolveListPrefix(paragraph, state.document)
        : "";
    if (listPrefix) {
      const prefixStyles = resolveEffectiveTextStyleForParagraph(
        paragraph.runs[0]?.styles,
        paragraph.style?.styleId,
        state.document.styles,
      );
      const effectiveList = resolveParagraphList(
        paragraph,
        state.document.styles,
      );
      const isBullet = effectiveList?.kind === "bullet";
      const bulletFontFamily = isBullet ? effectiveList?.bulletFont : undefined;
      const labelStyle = effectiveList?.labelStyle;
      const { font: prefixFont, fillStyle: prefixFillStyle } =
        resolveCanvasRunPaintStyle({
          ...prefixStyles,
          ...(labelStyle ?? {}),
          ...(!labelStyle?.fontFamily && bulletFontFamily
            ? { fontFamily: bulletFontFamily }
            : {}),
        });
      ctx.save();
      ctx.font = prefixFont;
      ctx.fillStyle = prefixFillStyle;
      const first = line.slots[0];
      const gap = ctx.measureText(`${listPrefix} `).width;
      const labelInset = getListLabelInset(
        mirrorParagraphForPage(paragraph, state.document.styles, pageIndex),
        state.document.styles,
      );
      const labelWidth = ctx.measureText(listPrefix).width;
      const suffixGap = getListSuffixGapPx(
        paragraph,
        ctx.measureText(" ").width,
      );
      const alignedLeft = getAlignedListLabelInset(
        paragraph,
        state.document.styles,
        first?.left ?? labelInset + labelWidth,
        labelWidth,
        suffixGap,
      );
      const left =
        first !== undefined && labelInset + labelWidth > first.left
          ? Math.max(0, first.left - gap)
          : alignedLeft;
      const picture = isBullet ? effectiveList.bulletPicture : undefined;
      const pictureSrc = picture
        ? resolveImageSrc(state.document, picture.src)
        : undefined;
      if (picture && pictureSrc) {
        const image = getCachedCanvasImage(pictureSrc, () => {});
        if (image.complete && image.naturalWidth > 0) {
          const width = picture.widthPx ?? 16;
          const height = picture.heightPx ?? width;
          ctx.drawImage(
            image,
            originX + left,
            baselineY - height,
            width,
            height,
          );
        }
      } else {
        ctx.fillText(listPrefix, originX + left, baselineY);
      }
      ctx.restore();
    }

    for (const fragment of line.fragments) {
      const styles = resolveEffectiveTextStyleForParagraph(
        fragment.styles,
        paragraph.style?.styleId,
        state.document.styles,
      );
      if (isHiddenTextSuppressed(styles, state.showHiddenText)) continue;

      const fontSize = styles.fontSize ?? DEFAULT_FONT_SIZE_PX;
      const metricFamily = resolveMetricCompatibleFamily(
        styles.fontFamily ?? "Calibri",
      );
      const { font, renderMetrics } = resolveCanvasRunPaintStyle(styles);
      ctx.save();
      ctx.font = font;
      applyCanvasTextFeatureHints(ctx, styles, fontSize);
      logCanvasFontUse({
        requestedFamily: styles.fontFamily,
        metricFamily,
        cssFont: ctx.font,
        fontSize: renderMetrics.fontSize,
        bold: Boolean(styles.bold),
        italic: Boolean(styles.italic),
        sample: fragment.text.slice(0, 80),
      });
      ctx.fillStyle = resolveCanvasTextFill(
        ctx,
        styles,
        line,
        fragment,
        originX,
        originY,
      );

      if (styles.shading || styles.shadingPattern) {
        drawFragmentShading(
          ctx,
          line,
          fragment,
          originX,
          originY,
          styles.shading ?? "",
          styles.shadingPattern,
        );
      }
      if (styles.highlight) {
        drawFragmentHighlight(
          ctx,
          line,
          fragment,
          originX,
          originY,
          styles.highlight,
        );
      }
      if (styles.textBorder) {
        drawFragmentBorder(
          ctx,
          line,
          fragment,
          originX,
          originY,
          styles.textBorder,
        );
      }

      if (fragment.horizontalRule) {
        const slot = slotByOffset.get(fragment.startOffset);
        if (slot) {
          const rule = fragment.horizontalRule;
          const rect = resolveHorizontalRuleRect({
            rule,
            line,
            slotLeft: slot.left,
            originX,
            originY,
          });
          ctx.save();
          if (rule.opacity !== undefined) ctx.globalAlpha *= rule.opacity;
          if (rule.color) {
            ctx.fillStyle = rule.color;
            ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
          }
          if (rule.strokeColor) {
            ctx.strokeStyle = rule.strokeColor;
            ctx.lineWidth = Math.max(
              1,
              (rule.strokeWidth ?? 0.75) * PX_PER_POINT,
            );
            ctx.strokeRect(rect.left, rect.top, rect.width, rect.height);
          }
          ctx.restore();
        }
      } else if (fragment.signatureLine && !fragment.signatureLine.floating) {
        drawInlineSignatureLineFragment({
          ctx,
          line,
          fragment,
          state,
          originX,
          originY,
          onUpdate,
        });
      } else if (fragment.opaque) {
        if (fragment.floatingChart) continue;
        const slot = slotByOffset.get(fragment.startOffset);
        if (slot) {
          const object = fragment.opaque;
          const rect = resolveInlineObjectRect({
            originLeft: originX,
            originTop: originY,
            lineTop: line.top,
            lineHeight: line.height,
            slotLeft: slot.left,
            objectWidth: object.width,
            objectHeight: object.height,
          });
          const preview =
            object.objectKind === "chart"
              ? previewStore.for(fragment.paragraphId, fragment.startOffset)
              : null;
          if (preview?.frame) {
            const { width, height } = preview.frame;
            rect.left += (rect.width - width) / 2 + preview.dx;
            rect.top += (rect.height - height) / 2 + preview.dy;
            rect.width = width;
            rect.height = height;
          }
          if (
            !tryPaintNativeChart(
              ctx,
              state,
              object,
              rect,
              fragment.paragraphId,
            ) &&
            !tryPaintImportedSmartArt(
              ctx,
              resolveSmartArtTextPreviewSource(
                state.document,
                fragment.paragraphId,
                object,
              ),
              object,
              rect.left,
              rect.top,
              state.document.design?.themeData,
              state.smartArtNodeSelection?.runId === fragment.runId
                ? getSelectedSmartArtNodeId(state)
                : undefined,
            )
          ) {
            ctx.save();
            ctx.fillStyle = "#f1f5f9";
            ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
            ctx.strokeStyle = "#64748b";
            ctx.lineWidth = 1;
            ctx.strokeRect(rect.left, rect.top, rect.width, rect.height);
            if (rect.width > 36 && rect.height > 20) {
              ctx.beginPath();
              ctx.rect(rect.left, rect.top, rect.width, rect.height);
              ctx.clip();
              ctx.fillStyle = "#334155";
              ctx.font = "12px sans-serif";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText(
                "Preserved " + object.objectKind,
                rect.left + rect.width / 2,
                rect.top + rect.height / 2,
                Math.max(1, rect.width - 8),
              );
            }
            ctx.restore();
          }
        }
      } else if (fragment.nativeSmartArt) {
        const slot = slotByOffset.get(fragment.startOffset);
        if (slot) {
          const diagram = fragment.nativeSmartArt;
          const nodeId =
            state.smartArtNodeSelection?.runId === fragment.runId
              ? getSelectedSmartArtNodeId(state)
              : undefined;
          const rect = resolveInlineObjectRect({
            originLeft: originX,
            originTop: originY,
            lineTop: line.top,
            lineHeight: line.height,
            slotLeft: slot.left,
            objectWidth: diagram.width,
            objectHeight: diagram.height,
          });
          const preview = previewStore.for(
            fragment.paragraphId,
            fragment.startOffset,
          );
          if (preview?.frame) {
            const { width, height } = preview.frame;
            paintNativeSmartArt(
              ctx,
              { ...diagram, width, height },
              rect.left + (rect.width - width) / 2 + preview.dx,
              rect.top + (rect.height - height) / 2 + preview.dy,
              nodeId,
            );
          } else {
            paintNativeSmartArt(ctx, diagram, rect.left, rect.top, nodeId);
          }
        }
      } else if (fragment.nativeChart) {
        if (fragment.floatingChart) continue;
        const slot = slotByOffset.get(fragment.startOffset);
        if (slot) {
          const chart = fragment.nativeChart;
          const rect = resolveInlineObjectRect({
            originLeft: originX,
            originTop: originY,
            lineTop: line.top,
            lineHeight: line.height,
            slotLeft: slot.left,
            objectWidth: chart.width,
            objectHeight: chart.height,
          });
          // A resize/move gesture previews the chart live (same contract as
          // the opaque chart path above); canonical size commits on release.
          const authoredPreview = previewStore.for(
            fragment.paragraphId,
            fragment.startOffset,
          );
          if (authoredPreview?.frame) {
            const { width, height } = authoredPreview.frame;
            rect.left += (rect.width - width) / 2 + authoredPreview.dx;
            rect.top += (rect.height - height) / 2 + authoredPreview.dy;
            rect.width = width;
            rect.height = height;
          }
          if (
            !paintAuthoredNativeChart(
              ctx,
              chart,
              rect,
              state.document.design?.themeData,
            )
          ) {
            ctx.save();
            ctx.fillStyle = "#f1f5f9";
            ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
            ctx.strokeStyle = "#64748b";
            ctx.lineWidth = 1;
            ctx.strokeRect(rect.left, rect.top, rect.width, rect.height);
            ctx.restore();
          }
        }
      } else if (fragment.math) {
        const slot = slotByOffset.get(fragment.startOffset);
        if (slot) {
          drawMathExpression(
            ctx,
            fragment.math,
            originX + slot.left,
            baselineY + renderMetrics.baselineOffset,
            fontSize,
            styles.color ?? "#000000",
            {
              mathSettings: state.document.settings?.math,
              lineHeight: line.height,
              maxWidth: line.availableWidth,
            },
          );
        }
      } else if (fragment.image && !fragment.image.floating) {
        const slot = slotByOffset.get(fragment.startOffset);
        if (slot && !fragment.image.hidden) {
          const src = resolveImageSrc(state.document, fragment.image.src);
          const img = getCachedCanvasImage(src, onUpdate);
          if (img.complete && img.naturalWidth > 0) {
            const rect = resolveInlineObjectRect({
              originLeft: originX,
              originTop: originY,
              lineTop: line.top,
              lineHeight: line.height,
              slotLeft: slot.left,
              objectWidth: fragment.image.width,
              objectHeight: fragment.image.height,
            });
            // Engine 3.0: inline objects preview like floating ones — the
            // frame size replaces the slot size around the shifted center
            // (dx/dy are the space-invariant center delta), so the painted
            // object, snapshot patch and overlay all follow one geometry.
            const preview = previewStore.for(
              fragment.paragraphId,
              fragment.startOffset,
            );
            if (preview?.frame) {
              drawImageFragment(
                ctx,
                img,
                {
                  ...fragment.image,
                  width: preview.frame.width,
                  height: preview.frame.height,
                  rotation: preview.rotation ?? fragment.image.rotation,
                },
                rect.left +
                  rect.width / 2 +
                  preview.dx -
                  preview.frame.width / 2,
                rect.top +
                  rect.height / 2 +
                  preview.dy -
                  preview.frame.height / 2,
              );
            } else if (preview) {
              drawImageFragment(
                ctx,
                img,
                preview.rotation === undefined
                  ? fragment.image
                  : { ...fragment.image, rotation: preview.rotation },
                rect.left + preview.dx,
                rect.top + preview.dy,
              );
            } else {
              drawImageFragment(ctx, img, fragment.image, rect.left, rect.top);
            }
          }
        }
      } else if (fragment.textBox && !fragment.textBox.floating) {
        const slot = slotByOffset.get(fragment.startOffset);
        if (slot && !fragment.textBox.hidden) {
          const textBox = fragment.textBox;
          const height = resolveTextBoxRenderHeight(textBox, state, pageIndex);
          const rect = resolveInlineObjectRect({
            originLeft: originX,
            originTop: originY,
            lineTop: line.top,
            lineHeight: line.height,
            slotLeft: slot.left,
            objectWidth: textBox.width,
            objectHeight: height,
          });
          const preview = previewStore.for(
            fragment.paragraphId,
            fragment.startOffset,
          );
          paintTextBox(
            ctx,
            preview?.rotation === undefined
              ? textBox
              : { ...textBox, rotation: preview.rotation },
            state,
            preview?.frame
              ? rect.left +
                  rect.width / 2 +
                  preview.dx -
                  preview.frame.width / 2
              : rect.left + (preview?.dx ?? 0),
            preview?.frame
              ? rect.top +
                  rect.height / 2 +
                  preview.dy -
                  preview.frame.height / 2
              : rect.top + (preview?.dy ?? 0),
            preview?.frame ? preview.frame.width : rect.width,
            preview?.frame ? preview.frame.height : rect.height,
            pageIndex,
            onUpdate,
            painters,
          );
        }
      } else {
        const baseRuns = fragment.ruby?.baseRuns;
        let baseOffset = 0;
        for (const span of baseRuns ?? [
          { text: fragment.text, styles: fragment.styles },
        ]) {
          const start = baseOffset;
          baseOffset += span.text.length;
          const part = baseRuns
            ? {
                ...fragment,
                chars: fragment.chars.filter(
                  (char) =>
                    char.runOffset >= start && char.runOffset < baseOffset,
                ),
              }
            : fragment;
          const partStyles = baseRuns
            ? resolveEffectiveTextStyleForParagraph(
                span.styles,
                paragraph.style?.styleId,
                state.document.styles,
              )
            : styles;
          ctx.save();
          ctx.font = resolveCanvasRunPaintStyle(partStyles).font;
          ctx.fillStyle = resolveCanvasTextFill(
            ctx,
            partStyles,
            line,
            part,
            originX,
            originY,
          );
          drawTextFragment(
            ctx,
            line,
            part,
            slotByOffset,
            state,
            partStyles,
            originX,
            baselineY +
              renderMetrics.baselineOffset +
              resolveTextAlignmentBaselineOffset(
                textAlignment,
                fontSize,
                line.height,
              ),
            hiddenOffsets,
          );
          ctx.restore();
        }
        if (fragment.ruby) {
          const start = slotByOffset.get(fragment.startOffset);
          const end = slotByOffset.get(fragment.endOffset);
          if (start && end) {
            const ruby = fragment.ruby;
            const readingStyle = {
              ...styles,
              ...ruby.styles,
              fontSize: ruby.size * PX_PER_POINT,
            };
            const readingPaint = resolveCanvasRunPaintStyle(readingStyle);
            ctx.save();
            ctx.font = readingPaint.font;
            ctx.fillStyle = readingStyle.color ?? "#000000";
            const pieces = ruby.readingRuns
              ? placeStyledRubyReading(
                  ruby.readingRuns,
                  end.left - start.left,
                  ruby.align,
                  (text, spanStyle) => {
                    ctx.font = resolveCanvasRunPaintStyle({
                      ...resolveEffectiveTextStyleForParagraph(
                        spanStyle,
                        paragraph.style?.styleId,
                        state.document.styles,
                      ),
                      fontSize: ruby.size * PX_PER_POINT,
                    }).font;
                    return ctx.measureText(text).width;
                  },
                )
              : placeRubyReading(
                  ruby.ruby,
                  end.left - start.left,
                  ruby.align,
                  (text) => ctx.measureText(text).width,
                ).map((piece) => ({ ...piece, styles: undefined }));
            for (const piece of pieces) {
              const pieceStyle = ruby.readingRuns
                ? {
                    ...resolveEffectiveTextStyleForParagraph(
                      piece.styles,
                      paragraph.style?.styleId,
                      state.document.styles,
                    ),
                    fontSize: ruby.size * PX_PER_POINT,
                  }
                : readingStyle;
              if (ruby.readingRuns) {
                ctx.font = resolveCanvasRunPaintStyle(pieceStyle).font;
                ctx.fillStyle = pieceStyle.color ?? "#000000";
              }
              const pieceX = originX + start.left + piece.x;
              const pieceBaseline =
                baselineY +
                renderMetrics.baselineOffset -
                ruby.raise * PX_PER_POINT;
              ctx.fillText(piece.text, pieceX, pieceBaseline);
              const pieceEnd = pieceX + ctx.measureText(piece.text).width;
              if (pieceStyle.underline)
                drawDecorationLine(
                  ctx,
                  pieceX,
                  pieceEnd,
                  pieceBaseline + 1,
                  "underline",
                  pieceStyle.underlineStyle ?? undefined,
                  pieceStyle.underlineColor ?? undefined,
                );
              if (pieceStyle.strike)
                drawDecorationLine(
                  ctx,
                  pieceX,
                  pieceEnd,
                  pieceBaseline - ruby.size * PX_PER_POINT * 0.3,
                  "strike",
                );
              if (pieceStyle.doubleStrike)
                drawDecorationLine(
                  ctx,
                  pieceX,
                  pieceEnd,
                  pieceBaseline - ruby.size * PX_PER_POINT * 0.3,
                  "doubleStrike",
                );
            }
            ctx.restore();
          }
        }
        if (styles.reflection) {
          drawFragmentReflection(
            ctx,
            fragment,
            slotByOffset,
            styles,
            originX,
            baselineY +
              renderMetrics.baselineOffset +
              resolveTextAlignmentBaselineOffset(
                textAlignment,
                fontSize,
                line.height,
              ),
            styles.reflection,
          );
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
              state.document.styles,
            )
          : styles;
        ctx.save();
        if (fragment.ruby?.baseRuns)
          ctx.fillStyle = partStyles.color ?? "#000000";
        if (partStyles.underline) {
          drawTextDecoration(
            ctx,
            line,
            part,
            originX,
            originY,
            "underline",
            partStyles.underlineStyle ?? undefined,
            partStyles.underlineColor ?? undefined,
          );
        }
        if (partStyles.strike) {
          drawTextDecoration(ctx, line, part, originX, originY, "strike");
        }
        if (partStyles.doubleStrike) {
          drawTextDecoration(ctx, line, part, originX, originY, "doubleStrike");
        }
        ctx.restore();
      }
      if (styles.emphasisMark) {
        drawFragmentEmphasis(
          ctx,
          line,
          fragment,
          slotByOffset,
          originX,
          originY,
          styles.emphasisMark,
          styles.color ?? "#000000",
        );
      }
      ctx.restore();
    }

    if (overlays.length) {
      ctx.save();
      ctx.font = `italic ${DEFAULT_FONT_SIZE_PX}px sans-serif`;
      ctx.fillStyle = "#1a73e8";
      for (const overlay of overlays) {
        const slot = slotByOffset.get(overlay.start);
        if (!slot) continue;
        ctx.fillText(overlay.text, originX + slot.left, baselineY);
      }
      ctx.restore();
    }

    // Automatic hyphenation: render-only trailing hyphen.
    if (line.trailingHyphen) {
      const lastFragment = [...line.fragments]
        .reverse()
        .find((f): boolean | "" => f.text && !f.image && !f.textBox);
      const endSlot =
        slotByOffset.get(line.endOffset) ?? line.slots[line.slots.length - 1];
      if (lastFragment && endSlot) {
        const styles = resolveEffectiveTextStyleForParagraph(
          lastFragment.styles,
          paragraph.style?.styleId,
          state.document.styles,
        );
        if (!isHiddenTextSuppressed(styles, state.showHiddenText)) {
          const { font, fillStyle, renderMetrics, scale } =
            resolveCanvasRunPaintStyle(styles);
          ctx.save();
          ctx.font = font;
          ctx.fillStyle = fillStyle;
          drawStyledText(
            ctx,
            "-",
            originX + endSlot.left,
            baselineY + renderMetrics.baselineOffset,
            scale,
            styles,
          );
          ctx.restore();
        }
      }
    }

    const isLastLine = line.index === lines.length - 1;
    if (state.showParagraphMarks && isLastLine) {
      const lastSlot = line.slots[line.slots.length - 1];
      const markSlot =
        line.slots.find((slot): boolean => slot.offset === line.endOffset) ??
        lastSlot;
      if (markSlot) {
        ctx.save();
        ctx.font = "400 13px Calibri";
        ctx.fillStyle = CANVAS_MUTED_MARK_COLOR;
        const y = originY + line.top + line.height * TEXT_BASELINE_RATIO;
        ctx.fillText("¶", originX + markSlot.left + 2, y);
        ctx.restore();
      }
    }
  }
}
