import type {
  EditorImageFloatingLayout,
  EditorLayoutPage,
  EditorPageSettings,
} from "@/core/model.js";
import { getPageBodyTop, getPageColumnRects } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { frameBounds } from "@/core/geometry/objectTransform.js";
import {
  getImageFloatingGeometry,
  getSignatureLineFloatingGeometry,
  getTextBoxFloatingGeometry,
  resolveFloatingObjectRect,
} from "./floatingObjects.js";
import type { FloatingExclusionRect } from "./floatingObjectTypes.js";

interface FixedPageFloatEntry {
  pageX: number;
  pageY: number;
  width: number;
  height: number;
  floating: EditorImageFloatingLayout;
  sourceRunId: string;
}

function isQualifiedFixedPageSquare(
  floating: EditorImageFloatingLayout | undefined,
): floating is EditorImageFloatingLayout {
  if (!floating || floating.behindDoc) return false;
  if (floating.wrap !== "square") return false;
  return (
    floating.positionH?.relativeFrom === "page" &&
    floating.positionV?.relativeFrom === "page"
  );
}

function hasQualifiedFragment(fragment: {
  image?: { floating?: EditorImageFloatingLayout; hidden?: boolean };
  textBox?: { floating?: EditorImageFloatingLayout; hidden?: boolean };
  signatureLine?: { floating?: EditorImageFloatingLayout };
}): boolean {
  if (
    fragment.image &&
    !fragment.image.hidden &&
    isQualifiedFixedPageSquare(fragment.image.floating)
  ) {
    return true;
  }
  if (
    fragment.textBox &&
    !fragment.textBox.hidden &&
    isQualifiedFixedPageSquare(fragment.textBox.floating)
  ) {
    return true;
  }
  return isQualifiedFixedPageSquare(fragment.signatureLine?.floating);
}

/** True when a column track carries a page-anchored square image/text-box float. */
export function hasCrossColumnFloatingCandidates(
  tracks: readonly EditorLayoutPage[],
): boolean {
  for (const track of tracks) {
    for (const block of track.blocks) {
      if (
        block.layout?.fragments.some((fragment) =>
          hasQualifiedFragment(fragment),
        )
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Seed every column track with page-anchored square image/text-box exclusions
 * from all columns of one physical page. Only one physical page is qualified;
 * paragraph-relative and column-relative floats stay on their own track.
 */
export function buildCrossColumnFloatingSeeds(
  tracks: readonly EditorLayoutPage[],
  settings: EditorPageSettings,
):
  | { seeds: Map<number, FloatingExclusionRect[]>; identities: string[] }
  | undefined {
  const rects = getPageColumnRects(settings);
  if (rects.length < 2 || tracks.length > rects.length) return undefined;
  const bodyTop = getPageBodyTop(settings);
  const entries: FixedPageFloatEntry[] = [];
  const identities = new Set<string>();
  for (const track of tracks) {
    for (const block of track.blocks) {
      for (const fragment of block.layout?.fragments ?? []) {
        const floating =
          fragment.image && !fragment.image.hidden
            ? fragment.image.floating
            : fragment.textBox && !fragment.textBox.hidden
              ? fragment.textBox.floating
              : fragment.signatureLine?.floating;
        if (!isQualifiedFixedPageSquare(floating)) continue;
        const identity = fragment.paragraphId + ":" + fragment.runId;
        if (identities.has(identity)) return undefined;
        identities.add(identity);
        const geometry =
          fragment.image && !fragment.image.hidden
            ? getImageFloatingGeometry(fragment.image)
            : fragment.textBox && !fragment.textBox.hidden
              ? getTextBoxFloatingGeometry(fragment.textBox)
              : fragment.signatureLine
                ? getSignatureLineFloatingGeometry(fragment.signatureLine)
                : undefined;
        if (!geometry) continue;
        const rect = resolveFloatingObjectRect({
          object: geometry,
          pageSettings: settings,
          contentLeft: 0,
          contentTop: bodyTop,
          contentWidth: rects[0]!.width,
          paragraphTop: bodyTop,
          lineTop: bodyTop,
          anchorLeft: 0,
          pageIndex: 0,
        });
        const rotation =
          fragment.image?.rotation ??
          fragment.textBox?.rotation ??
          fragment.signatureLine?.rotation ??
          0;
        const bounds = frameBounds({
          center: {
            x: rect.x + rect.width / 2,
            y: rect.y + rect.height / 2,
          },
          width: rect.width,
          height: rect.height,
          rotationDeg: rotation,
        });
        entries.push({
          pageX: bounds.left,
          pageY: bounds.top,
          width: bounds.width,
          height: bounds.height,
          floating,
          sourceRunId: fragment.runId,
        });
      }
    }
  }
  if (!identities.size) return undefined;
  const seeds = new Map<number, FloatingExclusionRect[]>();
  for (const [index, rect] of rects.entries()) {
    const exclusions: FloatingExclusionRect[] = [];
    for (const entry of entries) {
      const left = entry.pageX - rect.left;
      const top = entry.pageY - bodyTop;
      const distL = (entry.floating.distL ?? 0) / EMU_PER_PX;
      const distR = (entry.floating.distR ?? 0) / EMU_PER_PX;
      const distT = (entry.floating.distT ?? 0) / EMU_PER_PX;
      const distB = (entry.floating.distB ?? 0) / EMU_PER_PX;
      const x = left - distL;
      const y = top - distT;
      const width = entry.width + distL + distR;
      const height = entry.height + distT + distB;
      if (x >= rect.width || x + width <= 0) continue;
      exclusions.push({
        x,
        y,
        width,
        height,
        wrap: x <= 0 && x + width >= rect.width ? "topAndBottom" : "square",
        ...(entry.floating.wrapText && entry.floating.wrapText !== "bothSides"
          ? { wrapText: entry.floating.wrapText }
          : {}),
        sourceRunId: entry.sourceRunId,
      });
    }
    if (exclusions.length) seeds.set(index, exclusions);
  }
  return { seeds, identities: [...identities].sort() };
}
