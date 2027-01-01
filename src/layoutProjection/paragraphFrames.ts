import {
  getPageBodyTop,
  getPageColumnRects,
  getPageContentWidth,
  resolveParagraphSpacingBefore,
  type EditorBlockNode,
  type EditorLayoutBlock,
  type EditorParagraphNode,
} from "@/core/model.js";
import { readParagraphFrame } from "@/ooxml/word/paragraphFrame.js";
import { measureParagraphMaxContentWidthPx } from "@/ui/textMeasurement.js";
import { resolveAlignedOffset } from "./floatingObjects.js";
import type { PaginationTrack, TrackLayoutParams } from "./paginationTrack.js";
import {
  getEffectiveParagraphStyle,
  getProjectedParagraphBlockHeight,
  projectParagraphLayoutWithExclusions,
} from "./paragraphPagination.js";

/** Consecutive paragraphs with the same frame share one position and exclusion. */
export function paginateParagraphFrame(
  track: PaginationTrack,
  params: TrackLayoutParams,
  blocks: EditorBlockNode[],
  index: number,
  xml: string,
): number {
  const frame = readParagraphFrame(xml);
  if (!frame) return 0;
  const { pageSettings, styles, contentWidth } = params;
  const paragraphs: EditorParagraphNode[] = [];
  for (let i = index; i < blocks.length; i++) {
    const block = blocks[i]!;
    if (block.type !== "paragraph") break;
    const style = getEffectiveParagraphStyle(block, styles);
    if (style.framePrXml !== xml || (i !== index && style.pageBreakBefore))
      break;
    paragraphs.push(block);
  }
  const width =
    frame.width ||
    Math.min(
      contentWidth,
      paragraphs.reduce(
        (max, paragraph) =>
          Math.max(max, measureParagraphMaxContentWidthPx(paragraph, styles)),
        1,
      ),
    );
  const pageIndex = Math.floor(
    track.pageIndex / (pageSettings.columns?.count ?? 1),
  );
  const margins = pageSettings.margins;
  const mirrored =
    params.projectionContext?.mirrorMargins && pageIndex % 2 === 1;
  const marginLeft = mirrored ? margins.right : margins.left + margins.gutter;
  const columns = getPageColumnRects(
    mirrored
      ? {
          ...pageSettings,
          margins: {
            ...margins,
            left: marginLeft,
            right: margins.left + margins.gutter,
            gutter: 0,
          },
        }
      : pageSettings,
  );
  const column = columns[track.pageIndex % columns.length]!;
  const contentTop = getPageBodyTop(pageSettings);
  const hBase =
    frame.horizontalAnchor === "page"
      ? 0
      : frame.horizontalAnchor === "margin"
        ? marginLeft
        : column.left;
  const hWidth =
    frame.horizontalAnchor === "page"
      ? pageSettings.width
      : frame.horizontalAnchor === "margin"
        ? getPageContentWidth(pageSettings)
        : contentWidth;
  const x =
    hBase -
    column.left +
    (resolveAlignedOffset(frame.xAlign, hWidth, width, pageIndex) ?? frame.x);
  const projected: EditorLayoutBlock[] = [];
  let naturalHeight = 0;
  for (const [i, paragraph] of paragraphs.entries()) {
    const style = getEffectiveParagraphStyle(paragraph, styles);
    const layout = projectParagraphLayoutWithExclusions(
      paragraph,
      pageSettings,
      width,
      params.measurer,
      pageIndex,
      params.totalPages,
      styles,
      params.defaultTabStop,
      undefined,
      [],
      params.projectionContext,
    );
    const height = getProjectedParagraphBlockHeight(paragraph, layout, styles);
    projected.push({
      blockId: paragraph.id,
      sourceBlockId: paragraph.id,
      blockType: "paragraph",
      globalIndex: index + i,
      paragraphId: paragraph.id,
      estimatedHeight: 0,
      appliedSpacingBefore: resolveParagraphSpacingBefore(style),
      sourceBlock: paragraph,
      layout,
      paragraphFrame: { x, y: naturalHeight, width, height, clip: false },
    });
    naturalHeight += height;
  }
  const exact = frame.heightRule === "exact" && frame.height > 0;
  const height = exact
    ? frame.height
    : frame.heightRule === "atLeast"
      ? Math.max(frame.height, naturalHeight)
      : naturalHeight;
  const vBase =
    frame.verticalAnchor === "page"
      ? -contentTop
      : frame.verticalAnchor === "margin"
        ? 0
        : track.height;
  const vHeight =
    frame.verticalAnchor === "page"
      ? pageSettings.height
      : track.currentMaxHeight - Math.max(0, vBase);
  const alignedY = resolveAlignedOffset(
    frame.yAlign,
    vHeight,
    height,
    pageIndex,
  );
  const floating = alignedY !== null || frame.y !== 0;
  if (
    !floating &&
    track.height > 0 &&
    track.height + height > track.currentMaxHeight
  )
    track.flush();
  const y = floating ? vBase + (alignedY ?? frame.y) : track.height;
  for (const block of projected) {
    const rect = block.paragraphFrame!;
    if (exact) {
      rect.clip = true;
      rect.height = Math.max(0, Math.min(rect.height, height - rect.y));
    }
    rect.y += y;
    track.blocks.push(block);
  }
  if (!floating) {
    projected.at(-1)!.estimatedHeight = height;
    track.height += height;
  } else if (frame.wrap !== "none") {
    const exclusion = {
      x: x - frame.horizontalSpace,
      y: y - frame.verticalSpace,
      width: width + 2 * frame.horizontalSpace,
      height: height + 2 * frame.verticalSpace,
      wrap: frame.wrap === "notBeside" ? "topAndBottom" : "square",
      sourceRunId: "frame:" + paragraphs[0]!.id,
    } as const;
    if (exclusion.y < track.height) track.hasUpwardExclusion = true;
    track.floatingExclusions.push(exclusion);
  }
  return paragraphs.length;
}
