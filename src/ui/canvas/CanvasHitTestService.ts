import { hitTestCachedSmartArtNode } from "@/ooxml/word/smartArtCachedHitTest.js";
import { resolveSmartArtCachedScene } from "@/ooxml/word/nativeSmartArtSource.js";
import { listSourceSmartArtTextNodes } from "@/ooxml/word/nativeSmartArtTextEdit.js";
import { resolveSmartArtTextPreviewSource } from "@/core/commands/nativeSmartArtSourceText.js";
import {
  layoutNativeSmartArt,
  hitTestSmartArtNode,
} from "@/ooxml/word/nativeSmartArtLayout.js";
import {
  paragraphOffsetToPosition,
  paragraphOffsetToFieldPosition,
  type EditorEditingZone,
  type EditorPosition,
  type EditorState,
} from "@/core/model.js";
import { hitTestPlacedObjects } from "@/layoutProjection/objectScene.js";
import { VERTICAL_HIT_WEIGHT } from "@/core/layoutConstants.js";
import { rubyRangeAtOffset } from "@/core/document/rubyBoundaries.js";
import type { EditorParagraphNode } from "@/core/model.js";
import type {
  CanvasLayoutSnapshot,
  CanvasSnapshotInlineImage,
  CanvasSnapshotLine,
  CanvasSnapshotPage,
  CanvasSnapshotParagraph,
} from "./CanvasLayoutSnapshot.js";

export interface SurfaceHitImage {
  paragraphId: string;
  paragraphOffset: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Painted page occurrence, used to target repeated instances. */
  pageIndex: number;
  /** Table-cell occurrence (`tableId:row:cell`) for repeated cell content. */
  tableCellKey?: string;
  /**
   * True when the hit resolved to an anchored (floating) occurrence. Set for
   * chart hits only: inline charts keep click-to-select, anchored charts arm
   * the E4c3b move gesture.
   */
  floating?: boolean;
  /** Direct drawing hyperlink (`wp:docPr/a:hlinkClick`). */
  hyperlink?: string;
  /** Decorative flag (`adec:decorative`). */
  decorative?: boolean;
  /** Accessible name when informative. */
  accessibleName?: string;
}

export interface SurfaceHitTextBox {
  paragraphId: string;
  paragraphOffset: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  /** Painted page occurrence, used to target repeated instances. */
  pageIndex: number;
  /** Direct drawing hyperlink (`wp:docPr/a:hlinkClick`). */
  hyperlink?: string;
  /** Decorative flag (`adec:decorative`). */
  decorative?: boolean;
  /** Accessible name when informative. */
  accessibleName?: string;
}

export interface SurfaceHit {
  zone: EditorEditingZone;
  footnoteId?: string;
  paragraphId: string;
  paragraphOffset: number;
  position: EditorPosition;
  source: "canvas-layout";
  missReason?: string;
  resolvedFromParagraph: boolean;
  /** A real text-line hit, not nearest-paragraph/caret fallback. */
  insideTextLine?: boolean;
  tableCellAnchorPosition?: EditorPosition;
  caretViewport?: { left: number; top: number; height: number };
  chart?: SurfaceHitImage;
  smartArt?: SurfaceHitImage & { nodeId?: string };
  image?: SurfaceHitImage;
  textBox?: SurfaceHitTextBox;
}

export interface ResolveCanvasHitOptions {
  snapshot: CanvasLayoutSnapshot;
  state: EditorState;
  clientX: number;
  clientY: number;
  /**
   * Visual zoom factor (CSS `transform: scale(z)`). Screen-space pointer coords
   * are mapped into the snapshot's unscaled space by dividing the distance from
   * the surface origin by `z`. Defaults to 1 (no zoom).
   */
  zoomFactor?: number;
  /**
   * "Pierce" mode (Alt+click): select the floating object directly under the
   * cursor even when it is painted behind the text (behindDoc). When false,
   * behind-text objects are skipped so clicks fall through to the text on top.
   */
  pierce?: boolean;
}

function scoreRectDistance(
  left: number,
  top: number,
  width: number,
  height: number,
  clientX: number,
  clientY: number,
): number {
  const right = left + width;
  const bottom = top + height;
  const verticalDelta =
    clientY < top ? top - clientY : clientY > bottom ? clientY - bottom : 0;
  const horizontalDelta =
    clientX < left ? left - clientX : clientX > right ? clientX - right : 0;
  return verticalDelta * VERTICAL_HIT_WEIGHT + horizontalDelta;
}

function resolveZoneFromPage(
  page: CanvasSnapshotPage,
  clientY: number,
): EditorEditingZone {
  const localY = clientY - page.top;
  if (localY < page.bodyTop) return "header";
  if (
    page.footnoteSeparatorTop !== undefined &&
    localY >= page.footnoteSeparatorTop &&
    localY < (page.footerTop ?? page.height)
  ) {
    return "footnote";
  }
  if (localY >= page.bodyBottom) return "footer";
  return "main";
}

function resolveNearestPage(
  pages: CanvasSnapshotPage[],
  clientX: number,
  clientY: number,
): CanvasSnapshotPage | null {
  if (pages.length === 0) return null;
  let bestPage = pages[0]!;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const page of pages) {
    const score = scoreRectDistance(
      page.left,
      page.top,
      page.width,
      page.height,
      clientX,
      clientY,
    );
    if (score < bestScore) {
      bestScore = score;
      bestPage = page;
    }
  }
  return bestPage;
}

function resolveClosestOffsetInLine(
  line: CanvasSnapshotLine,
  clientX: number,
  clientY: number,
  paragraph: EditorParagraphNode,
): {
  offset: number;
  score: number;
  slotLeft?: number;
  slotTop?: number;
  slotHeight?: number;
} {
  if (line.slots.length === 0) {
    return { offset: line.startOffset, score: Number.POSITIVE_INFINITY };
  }
  let bestOffset = line.slots[0]!.offset;
  let bestScore = Number.POSITIVE_INFINITY;
  let bestSlotLeft = line.slots[0]!.left;
  let bestSlotTop = line.slots[0]!.top;
  let bestSlotHeight = line.slots[0]!.height;
  for (const slot of line.slots) {
    if (rubyRangeAtOffset(paragraph, slot.offset)) continue;
    const verticalDelta =
      clientY < slot.top
        ? slot.top - clientY
        : clientY > slot.top + slot.height
          ? clientY - (slot.top + slot.height)
          : 0;
    const horizontalDelta = Math.abs(clientX - slot.left);
    const score = slot.caretWidth
      ? Math.abs(clientY - slot.top) +
        Math.max(
          0,
          slot.left - clientX,
          clientX - slot.left - slot.caretWidth,
        ) *
          VERTICAL_HIT_WEIGHT
      : verticalDelta * VERTICAL_HIT_WEIGHT + horizontalDelta;
    if (score < bestScore) {
      bestScore = score;
      bestOffset = slot.offset;
      bestSlotLeft = slot.left;
      bestSlotTop = slot.top;
      bestSlotHeight = slot.height;
    }
  }
  return {
    offset: bestOffset,
    score: bestScore,
    slotLeft: bestSlotLeft,
    slotTop: bestSlotTop,
    slotHeight: bestSlotHeight,
  };
}

function resolveClosestOffsetInParagraph(
  paragraph: CanvasSnapshotParagraph,
  clientX: number,
  clientY: number,
): number {
  let bestOffset = paragraph.startOffset;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const line of paragraph.lines) {
    const { offset, score } = resolveClosestOffsetInLine(
      line,
      clientX,
      clientY,
      paragraph.paragraph,
    );
    if (score < bestScore) {
      bestScore = score;
      bestOffset = offset;
    }
  }
  return Math.max(
    paragraph.startOffset,
    Math.min(bestOffset, paragraph.endOffset),
  );
}

function resolveParagraphHit(
  paragraphs: CanvasSnapshotParagraph[],
  clientX: number,
  clientY: number,
): {
  paragraph: CanvasSnapshotParagraph;
  offset: number;
  caretViewport?: { left: number; top: number; height: number };
} | null {
  if (paragraphs.length === 0) return null;

  let bestLineHit: {
    paragraph: CanvasSnapshotParagraph;
    offset: number;
    score: number;
    caretViewport?: { left: number; top: number; height: number };
  } | null = null;

  for (const paragraph of paragraphs) {
    for (const line of paragraph.lines) {
      const lineTop = line.top - 2;
      const lineBottom = line.top + line.height + 2;
      if (clientY < lineTop || clientY > lineBottom) continue;
      const { offset, score, slotLeft, slotTop, slotHeight } =
        resolveClosestOffsetInLine(line, clientX, clientY, paragraph.paragraph);
      if (!bestLineHit || score < bestLineHit.score) {
        bestLineHit = {
          paragraph,
          offset,
          score,
          caretViewport:
            slotLeft !== undefined &&
            slotTop !== undefined &&
            slotHeight !== undefined
              ? { left: slotLeft, top: slotTop, height: slotHeight }
              : undefined,
        };
      }
    }
  }

  if (bestLineHit) {
    return {
      paragraph: bestLineHit.paragraph,
      offset: bestLineHit.offset,
      caretViewport: bestLineHit.caretViewport,
    };
  }

  let nearestParagraph: CanvasSnapshotParagraph | null = null;
  let nearestScore = Number.POSITIVE_INFINITY;
  for (const paragraph of paragraphs) {
    const score = scoreRectDistance(
      paragraph.left,
      paragraph.top,
      Math.max(1, paragraph.width),
      Math.max(1, paragraph.height),
      clientX,
      clientY,
    );
    if (score < nearestScore) {
      nearestScore = score;
      nearestParagraph = paragraph;
    }
  }
  if (!nearestParagraph) {
    return null;
  }
  return {
    paragraph: nearestParagraph,
    offset: resolveClosestOffsetInParagraph(nearestParagraph, clientX, clientY),
    caretViewport: {
      left: nearestParagraph.left,
      top: nearestParagraph.top,
      height: Math.max(16, Math.min(32, nearestParagraph.height || 24)),
    },
  };
}

function resolveUnsupportedReasonAtPoint(
  snapshot: CanvasLayoutSnapshot,
  pageIndex: number,
  zone: EditorEditingZone,
  clientX: number,
  clientY: number,
): string | null {
  const region = snapshot.unsupportedRegions.find(
    (candidate): boolean =>
      candidate.pageIndex === pageIndex &&
      candidate.zone === zone &&
      clientX >= candidate.left &&
      clientX <= candidate.left + candidate.width &&
      clientY >= candidate.top &&
      clientY <= candidate.top + candidate.height,
  );
  return region?.reason ?? null;
}

import { pageToLocal } from "@/core/geometry/objectTransform.js";

function isPointInsideRect(
  clientX: number,
  clientY: number,
  rect: {
    left: number;
    top: number;
    width: number;
    height: number;
    rotation?: number;
  },
): boolean {
  const rotation = rect.rotation;
  if (
    rotation === undefined ||
    !Number.isFinite(rotation) ||
    rotation % 360 === 0
  ) {
    return (
      clientX >= rect.left &&
      clientX <= rect.left + rect.width &&
      clientY >= rect.top &&
      clientY <= rect.top + rect.height
    );
  }
  // Rotated frames must be hit in local space; the painted AABB is larger than
  // the shape and would steal clicks from the text beside the corners (OT-02).
  const local = pageToLocal(
    {
      center: {
        x: rect.left + rect.width / 2,
        y: rect.top + rect.height / 2,
      },
      width: rect.width,
      height: rect.height,
      rotationDeg: rotation,
    },
    { x: clientX, y: clientY },
  );
  return (
    Math.abs(local.x) <= rect.width / 2 && Math.abs(local.y) <= rect.height / 2
  );
}

function resolveTextBoxAtPoint(
  snapshot: CanvasLayoutSnapshot,
  pageIndex: number,
  zone: EditorEditingZone,
  clientX: number,
  clientY: number,
  pierce: boolean,
):
  | CanvasLayoutSnapshot["floatingTextBoxes"][number]
  | CanvasLayoutSnapshot["inlineTextBoxes"][number]
  | null {
  for (let i = snapshot.floatingTextBoxes.length - 1; i >= 0; i -= 1) {
    const box = snapshot.floatingTextBoxes[i]!;

    if (box.pageIndex !== pageIndex || box.zone !== zone) {
      continue;
    }

    // Behind-text boxes let clicks fall through to the text painted on top,
    // unless the user is piercing (Alt+click) to grab the object directly.
    if (box.behindDoc && !pierce) {
      continue;
    }

    if (isPointInsideRect(clientX, clientY, box)) {
      return box;
    }
  }

  for (const box of snapshot.inlineTextBoxes ?? []) {
    if (box.pageIndex !== pageIndex || box.zone !== zone) continue;
    if (isPointInsideRect(clientX, clientY, box)) return box;
  }

  return null;
}

function resolveImageAtPoint(
  snapshot: CanvasLayoutSnapshot,
  pageIndex: number,
  zone: EditorEditingZone,
  clientX: number,
  clientY: number,
  pierce: boolean,
): CanvasSnapshotInlineImage | null {
  // Front floating images sit above the text, so they win clicks (top-most
  // first). Behind-text images are normally skipped so clicks fall through to
  // the text painted on top — unless piercing (Alt+click) to grab them.
  for (let i = snapshot.floatingImages.length - 1; i >= 0; i -= 1) {
    const image = snapshot.floatingImages[i]!;
    if (image.pageIndex !== pageIndex || image.zone !== zone) {
      continue;
    }
    if (image.behindDoc && !pierce) {
      continue;
    }
    if (isPointInsideRect(clientX, clientY, image)) {
      return image;
    }
  }
  for (const image of snapshot.inlineImages) {
    if (image.pageIndex !== pageIndex || image.zone !== zone) {
      continue;
    }
    if (isPointInsideRect(clientX, clientY, image)) {
      return image;
    }
  }
  return null;
}

export function resolveCanvasSurfaceHitAtPoint(
  options: ResolveCanvasHitOptions,
): SurfaceHit | null {
  const { snapshot, state } = options;
  const pierce = options.pierce ?? false;
  // Map the screen-space pointer into the snapshot's "screen-anchored local"
  // space: distance from the surface origin shrinks by the zoom factor. At z=1
  // this is the identity. See the coordinate contract in CanvasLayoutSnapshot.ts.
  const zoomFactor =
    options.zoomFactor && options.zoomFactor > 0 ? options.zoomFactor : 1;
  const surfaceRect = snapshot.surfaceRect;
  const clientX =
    surfaceRect.left + (options.clientX - surfaceRect.left) / zoomFactor;
  const clientY =
    surfaceRect.top + (options.clientY - surfaceRect.top) / zoomFactor;
  const page = resolveNearestPage(snapshot.pages, clientX, clientY);
  if (!page) {
    return null;
  }

  const zone = resolveZoneFromPage(page, clientY);
  const resolveChartHit = (
    chart: ReturnType<typeof hitTestPlacedObjects>,
  ): SurfaceHit | null => {
    if (chart) {
      const segment = snapshot.paragraphsById
        .get(chart.paragraphId)
        ?.find((p) => {
          const cell = p.tableCell;
          const tableCellKey = cell
            ? `${cell.tableId}:${cell.rowIndex}:${cell.cellIndex}`
            : undefined;
          return (
            p.pageIndex === chart.pageIndex &&
            p.zone === chart.zone &&
            p.columnIndex === chart.columnIndex &&
            (chart.tableCellKey === undefined ||
              tableCellKey === chart.tableCellKey) &&
            chart.startOffset >= p.startOffset &&
            chart.endOffset <= p.endOffset
          );
        });
      if (segment) {
        let nodeId: string | undefined;
        if (chart.kind === "smartArt") {
          let offset = 0;
          for (const run of segment.paragraph.runs) {
            if (offset === chart.startOffset && run.kind === "nativeSmartArt") {
              try {
                const scene = layoutNativeSmartArt(
                  run.nativeSmartArt.model,
                  chart.bounds.width,
                  chart.bounds.height,
                );
                nodeId = hitTestSmartArtNode(scene, {
                  x: clientX - chart.bounds.left,
                  y: clientY - chart.bounds.top,
                })?.id;
              } catch {
                /* Unsupported model: select the containing object only. */
              }
              break;
            }
            if (
              offset === chart.startOffset &&
              run.kind === "opaque" &&
              run.opaque.objectKind === "diagram"
            ) {
              // Match the exact painted occurrence, even when table fitting
              // reduced source dimensions. Selection command rechecks locks,
              // source edit eligibility and occurrence identity after the hit.
              if (
                !state.trackChangesEnabled &&
                !state.document.settings?.documentProtection?.enforcement
              ) {
                const originalSource = state.document.sourcePackage;
                const source = resolveSmartArtTextPreviewSource(
                  state.document,
                  segment.paragraph.id,
                  run.opaque,
                );
                const scene = resolveSmartArtCachedScene(
                  source,
                  {
                    ...run.opaque,
                    width: chart.bounds.width,
                    height: chart.bounds.height,
                  },
                  state.document.design?.themeData,
                );
                if (scene) {
                  const candidates = new Set(
                    scene.shapes.filter((s) => s.text).map((s) => s.logicalId),
                  );
                  const id = hitTestCachedSmartArtNode(
                    scene,
                    {
                      x: clientX - chart.bounds.left,
                      y: clientY - chart.bounds.top,
                    },
                    candidates,
                  );
                  if (
                    id &&
                    listSourceSmartArtTextNodes(
                      originalSource,
                      run.opaque,
                    ).some((n) => n.id === id)
                  )
                    nodeId = id;
                }
              }
              break;
            }
            offset += run.text.length;
          }
        }
        const position = paragraphOffsetToPosition(
          segment.paragraph,
          chart.startOffset,
        );
        return {
          zone: segment.zone,
          paragraphId: chart.paragraphId,
          paragraphOffset: chart.startOffset,
          position,
          source: "canvas-layout",
          resolvedFromParagraph: true,
          tableCellAnchorPosition: segment.tableCell?.anchorPosition,
          caretViewport: {
            left: chart.bounds.left,
            top: chart.bounds.top,
            height: chart.bounds.height,
          },
          [chart.kind === "smartArt" ? "smartArt" : "chart"]: {
            paragraphId: chart.paragraphId,
            paragraphOffset: chart.startOffset,
            startOffset: chart.startOffset,
            endOffset: chart.endOffset,
            floating: chart.floating,
            ...chart.bounds,
            pageIndex: chart.pageIndex,
            ...(chart.tableCellKey ? { tableCellKey: chart.tableCellKey } : {}),
            ...(nodeId ? { nodeId } : {}),
          },
        };
      }
    }

    return null;
  };

  // Page-level front charts paint above body text and drawing blocks.
  // Alt+click can pierce behind-text charts; ordinary clicks cannot.
  // A page-relative chart can extend into the margins, but its selection
  // still belongs to the source body paragraph.
  if (
    (state.activeZone ?? "main") === "main" &&
    snapshot.floatingCharts?.length
  ) {
    const floatingChartHit = resolveChartHit(
      hitTestPlacedObjects(
        snapshot.floatingCharts.filter(
          (object) => object.pageIndex === page.index,
        ),
        { x: clientX, y: clientY },
        { includeBehindText: pierce },
      ),
    );
    if (floatingChartHit) return floatingChartHit;
  }
  let textBoxHit = resolveTextBoxAtPoint(
    snapshot,
    page.index,
    zone,
    clientX,
    clientY,
    pierce,
  );
  const imageHit = resolveImageAtPoint(
    snapshot,
    page.index,
    zone,
    clientX,
    clientY,
    pierce,
  );
  if (
    textBoxHit &&
    imageHit &&
    ((imageHit as { stackOrder?: number }).stackOrder ??
      Number.NEGATIVE_INFINITY) >
      ((textBoxHit as { stackOrder?: number }).stackOrder ??
        Number.NEGATIVE_INFINITY)
  ) {
    textBoxHit = null;
  }
  if (textBoxHit) {
    const paragraphSegments =
      snapshot.paragraphsById.get(textBoxHit.paragraphId) ?? [];

    const paragraphSegment =
      paragraphSegments.find(
        (segment): boolean =>
          segment.pageIndex === page.index &&
          segment.zone === zone &&
          textBoxHit.startOffset >= segment.startOffset &&
          textBoxHit.startOffset <= segment.endOffset,
      ) ?? paragraphSegments[0];

    if (paragraphSegment) {
      const paragraphOffset = Math.max(
        paragraphSegment.startOffset,
        Math.min(textBoxHit.startOffset, paragraphSegment.endOffset),
      );

      const position = paragraphOffsetToPosition(
        paragraphSegment.paragraph,
        paragraphOffset,
      );

      return {
        zone,
        footnoteId: paragraphSegment.footnoteId,
        paragraphId: textBoxHit.paragraphId,
        paragraphOffset,
        position,
        source: "canvas-layout",
        resolvedFromParagraph: true,
        tableCellAnchorPosition: paragraphSegment.tableCell?.anchorPosition,
        caretViewport: {
          left: textBoxHit.left,
          top: textBoxHit.top,
          height: textBoxHit.height,
        },
        textBox: {
          paragraphId: textBoxHit.paragraphId,
          paragraphOffset,
          startOffset: textBoxHit.startOffset,
          endOffset: textBoxHit.endOffset,
          left: textBoxHit.left,
          top: textBoxHit.top,
          width: textBoxHit.width,
          height: textBoxHit.height,
          pageIndex: page.index,
          ...(textBoxHit.hyperlink ? { hyperlink: textBoxHit.hyperlink } : {}),
          ...(textBoxHit.decorative ? { decorative: true } : {}),
          ...(textBoxHit.accessibleName
            ? { accessibleName: textBoxHit.accessibleName }
            : {}),
        },
      };
    }
  }

  if (imageHit) {
    const paragraphSegments =
      snapshot.paragraphsById.get(imageHit.paragraphId) ?? [];
    const paragraphSegment =
      paragraphSegments.find(
        (segment): boolean =>
          segment.pageIndex === page.index &&
          segment.zone === zone &&
          imageHit.startOffset >= segment.startOffset &&
          imageHit.startOffset <= segment.endOffset,
      ) ?? paragraphSegments[0];
    if (paragraphSegment) {
      const paragraphOffset = Math.max(
        paragraphSegment.startOffset,
        Math.min(imageHit.startOffset, paragraphSegment.endOffset),
      );
      const position = paragraphOffsetToPosition(
        paragraphSegment.paragraph,
        paragraphOffset,
      );
      return {
        zone,
        footnoteId: paragraphSegment.footnoteId,
        paragraphId: imageHit.paragraphId,
        paragraphOffset,
        position,
        source: "canvas-layout",
        resolvedFromParagraph: true,
        tableCellAnchorPosition: paragraphSegment.tableCell?.anchorPosition,
        caretViewport: {
          left: imageHit.left,
          top: imageHit.top,
          height: imageHit.height,
        },
        image: {
          paragraphId: imageHit.paragraphId,
          paragraphOffset,
          startOffset: imageHit.startOffset,
          endOffset: imageHit.endOffset,
          left: imageHit.left,
          top: imageHit.top,
          width: imageHit.width,
          height: imageHit.height,
          pageIndex: page.index,
          ...(imageHit.hyperlink ? { hyperlink: imageHit.hyperlink } : {}),
          ...(imageHit.decorative ? { decorative: true } : {}),
          ...(imageHit.accessibleName
            ? { accessibleName: imageHit.accessibleName }
            : {}),
        },
      };
    }
  }

  if (snapshot.inlineCharts?.length) {
    const inlineChartHit = resolveChartHit(
      hitTestPlacedObjects(
        snapshot.inlineCharts.filter(
          (object) => object.pageIndex === page.index && object.zone === zone,
        ),
        { x: clientX, y: clientY },
      ),
    );
    if (inlineChartHit) return inlineChartHit;
  }

  if (snapshot.inlineSmartArts?.length) {
    const diagramHit = resolveChartHit(
      hitTestPlacedObjects(
        snapshot.inlineSmartArts.filter(
          (object) => object.pageIndex === page.index && object.zone === zone,
        ),
        { x: clientX, y: clientY },
      ),
    );
    if (diagramHit) return diagramHit;
  }

  const zoneParagraphs = snapshot.paragraphs.filter(
    (paragraph): boolean =>
      paragraph.pageIndex === page.index && paragraph.zone === zone,
  );
  const paragraphHit = resolveParagraphHit(zoneParagraphs, clientX, clientY);
  if (!paragraphHit) {
    const focusParagraph = state.selection.focus.paragraphId;
    const focusOffset = state.selection.focus.offset;
    const unsupportedReason = resolveUnsupportedReasonAtPoint(
      snapshot,
      page.index,
      zone,
      clientX,
      clientY,
    );
    return {
      zone,
      paragraphId: focusParagraph,
      paragraphOffset: focusOffset,
      position: { ...state.selection.focus },
      source: "canvas-layout",
      resolvedFromParagraph: false,
      missReason: unsupportedReason ?? "zone-without-paragraph",
    };
  }

  const paragraph = paragraphHit.paragraph;
  const offset = Math.max(
    0,
    Math.min(paragraphHit.offset, paragraph.textLength),
  );
  // The shared slot represents both logical sides. Only infer a side from
  // a real, locally ordered line with visible neighbors on both sides;
  // wrapped/RTL/edge/fallback geometry stays ambiguous.
  const slot = paragraphHit.caretViewport;
  let affinity: EditorPosition["fieldBoundaryAffinity"];
  if (slot && clientX !== slot.left) {
    const lines = paragraph.lines.filter(
      (line) =>
        clientY >= line.top &&
        clientY <= line.top + line.height &&
        line.slots.some(
          (s) =>
            s.offset === offset && s.left === slot.left && s.top === slot.top,
        ),
    );
    if (lines.length === 1) {
      const slots = lines[0]!.slots;
      const matching = slots.filter((s) => s.offset === offset);
      const left = slots.find((s) => s.offset === offset - 1);
      const right = slots.find((s) => s.offset === offset + 1);
      if (
        matching.length === 1 &&
        left &&
        right &&
        left.left < slot.left &&
        slot.left < right.left
      ) {
        affinity = clientX < slot.left ? "before-markers" : "after-markers";
      }
    }
  }
  const position = paragraphOffsetToFieldPosition(
    paragraph.paragraph,
    offset,
    affinity,
  );
  return {
    zone,
    footnoteId: paragraph.footnoteId,
    paragraphId: paragraph.paragraphId,
    paragraphOffset: offset,
    position,
    source: "canvas-layout",
    resolvedFromParagraph: true,
    tableCellAnchorPosition: paragraph.tableCell?.anchorPosition,
    caretViewport: paragraphHit.caretViewport,
    insideTextLine: paragraph.lines.some((line) => {
      if (
        clientY < line.top ||
        clientY > line.top + line.height ||
        line.slots.length < 2
      )
        return false;
      const xs = line.slots.map((s) => s.left);
      return clientX >= Math.min(...xs) && clientX <= Math.max(...xs);
    }),
  };
}
