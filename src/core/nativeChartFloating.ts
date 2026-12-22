import type {
  EditorImageFloatingLayout,
  EditorImageFloatingPosition,
} from "@/core/model.js";

const MAX_ANCHOR_EMU = 2147483647;
const MAX_RELATIVE_HEIGHT = 4294967295;

const HORIZONTAL_REFERENCES = ["page", "margin", "column"] as const;
const VERTICAL_REFERENCES = ["paragraph", "page", "margin"] as const;
const HORIZONTAL_ALIGNMENTS = new Set([
  "left",
  "center",
  "ctr",
  "right",
  "inside",
  "outside",
]);
const VERTICAL_ALIGNMENTS = new Set([
  "top",
  "center",
  "ctr",
  "bottom",
  "inside",
  "outside",
]);

function clampEmu(value: number | undefined, fallback = 0): number {
  if (value === undefined || !Number.isFinite(value)) return fallback;
  return Math.max(
    -MAX_ANCHOR_EMU,
    Math.min(MAX_ANCHOR_EMU, Math.round(value)),
  );
}

function clampDistanceEmu(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value <= 0) return 0;
  return Math.min(MAX_ANCHOR_EMU, Math.round(value));
}

function normalizePosition(
  position: EditorImageFloatingPosition | undefined,
  fallbackReference: string,
  allowedReferences: readonly string[],
  allowedAlignments: ReadonlySet<string>,
): EditorImageFloatingPosition {
  const relativeFrom =
    position?.relativeFrom && allowedReferences.includes(position.relativeFrom)
      ? position.relativeFrom
      : fallbackReference;
  const align =
    position?.align && allowedAlignments.has(position.align)
      ? position.align
      : undefined;
  if (align) return { relativeFrom, align };
  return {
    relativeFrom,
    offset: clampEmu(position?.offset),
  };
}

/**
 * Canonical authored-chart floating layout. Unsupported wrap presets and
 * reference spaces fall back to the safe rectangular/anchor subset so the
 * layout projection and DOCX export always describe the same placement and
 * reimport qualifies it as floating instead of silently becoming inline.
 */
export function normalizeAuthoredChartFloating(
  floating: EditorImageFloatingLayout | undefined,
): EditorImageFloatingLayout | undefined {
  if (!floating || floating.type !== "floating") return undefined;
  const behindDoc = floating.behindDoc === true;
  const wrap: NonNullable<EditorImageFloatingLayout["wrap"]> =
    behindDoc
      ? "none"
      : floating.wrap === "topAndBottom"
        ? "topAndBottom"
        : floating.wrap === "none"
          ? "none"
          : "square";
  const relativeHeight =
    floating.relativeHeight !== undefined &&
    Number.isFinite(floating.relativeHeight) &&
    floating.relativeHeight >= 0
      ? Math.min(MAX_RELATIVE_HEIGHT, Math.round(floating.relativeHeight))
      : 0;
  return {
    type: "floating",
    distT: clampDistanceEmu(floating.distT),
    distB: clampDistanceEmu(floating.distB),
    distL: clampDistanceEmu(floating.distL),
    distR: clampDistanceEmu(floating.distR),
    simplePos: false,
    relativeHeight,
    behindDoc,
    locked: floating.locked === true,
    layoutInCell: true,
    allowOverlap: floating.allowOverlap !== false,
    positionH: normalizePosition(
      floating.positionH,
      "column",
      HORIZONTAL_REFERENCES,
      HORIZONTAL_ALIGNMENTS,
    ),
    positionV: normalizePosition(
      floating.positionV,
      "paragraph",
      VERTICAL_REFERENCES,
      VERTICAL_ALIGNMENTS,
    ),
    wrap,
    ...(wrap === "square" && floating.wrapText === "bothSides"
      ? { wrapText: "bothSides" as const }
      : {}),
  };
}
