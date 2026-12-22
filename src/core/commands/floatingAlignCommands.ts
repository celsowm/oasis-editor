import type {
  EditorImageFloatingLayout,
  EditorParagraphNode,
  EditorState,
  EditorTextRun,
} from "@/core/model.js";
import { getParagraphs } from "@/core/model.js";
import { EMU_PER_PX } from "@/core/units.js";
import { normalizeSelection } from "@/core/selection.js";
import { cloneParagraph, cloneRun } from "@/core/document/clone.js";
import { cloneStateWithParagraphs } from "@/core/document/blockReplacement.js";
import { preserveSelectionByParagraphOffsets } from "@/core/selection/rangeEditing.js";
import {
  getSelectedFloatingObjectRun,
  patchSelectedFloatingRunLayout,
  readRunFloatingLayout,
} from "./floatingObjectRun.js";
import type { CapturedPlacement } from "./floatingReference.js";
import {
  applyMoveWithText,
  floatingToWrapPreset,
  isFloatingFixedPosition,
  wrapPresetToFloating,
  type WrapPreset,
} from "./floatingLayout.js";
import { getSelectedObjectRun } from "./selectedObjectRun.js";

/** The horizontal alignment presets WordCraft's `arrange.align` accepts. */
export type FloatingObjectAlign = "left" | "center" | "right";

/**
 * Authored charts advertise only rectangular/page wraps. Preserve any legacy
 * unsupported preset by falling back to a square rectangle instead of
 * exporting a contour mode that has no authored chart pagination support.
 */
function sanitizeChartFloating(
  floating: EditorImageFloatingLayout | undefined,
): EditorImageFloatingLayout | undefined {
  if (!floating) return floating;
  if (floating.wrap === "tight" || floating.wrap === "through") {
    return { ...floating, wrap: "square" };
  }
  if (floating.wrapText && floating.wrapText !== "bothSides") {
    const { wrapText: _removed, ...rest } = floating;
    return rest;
  }
  return floating;
}

function selectedNonChartFloatingObject(state: EditorState) {
  const selected = getSelectedFloatingObjectRun(state);
  return selected && selected.run.kind !== "nativeChart" ? selected : null;
}

/**
 * True when a floating-capable object (image, text box or authored chart) is
 * selected. Inline objects become floatable on align (Word pulls them
 * square-wrapped), so simply having one selected is enough.
 */
export function canAlignSelectedFloatingObject(state: EditorState): boolean {
  return getSelectedFloatingObjectRun(state) !== null;
}

/**
 * True when a floating-capable object is selected and can be nudged. Inline
 * objects are implicitly floated on nudge (square-wrapped relative to the
 * paragraph).
 */
export function canNudgeSelectedFloatingObject(state: EditorState): boolean {
  return getSelectedFloatingObjectRun(state) !== null;
}

/**
 * Word's "Nudge" (WordCraft `arrange.nudge`): moves the selected object by a
 * pixel delta, shifting the floating horizontal/vertical anchor offsets. Any
 * horizontal alignment is cleared so the offset is honoured. An inline object
 * is floated (square wrap) as part of the move. A no-op when no object is
 * selected.
 */
export function nudgeSelectedFloatingObject(
  state: EditorState,
  dxPx: number,
  dyPx: number,
): EditorState {
  return patchSelectedFloatingRunLayout(state, (floating, run) => {
    const next = patchNudge(floating, dxPx, dyPx);
    return run.kind === "nativeChart" ? sanitizeChartFloating(next) : next;
  });
}

/**
 * Word's "Position"/"Align" for a floating object: pins the selected object
 * horizontally to the left/center/right of the margin by setting the
 * horizontal anchor's alignment. An inline object is floated ("square" wrap)
 * as part of the alignment. A no-op when no object is selected.
 */
export function alignSelectedFloatingObject(
  state: EditorState,
  align: FloatingObjectAlign,
): EditorState {
  return patchSelectedFloatingRunLayout(state, (floating, run) => {
    const next = patchFloating(floating, align);
    return run.kind === "nativeChart" ? sanitizeChartFloating(next) : next;
  });
}

/**
 * Builds the next floating layout: promotes an inline object to a square-wrapped
 * floating object, anchors the horizontal position to the margin and sets the
 * requested alignment at a zero offset.
 */
function patchFloating(
  floating: EditorImageFloatingLayout | undefined,
  align: FloatingObjectAlign,
): EditorImageFloatingLayout {
  return {
    ...(floating ?? {
      type: "floating",
      allowOverlap: true,
      positionV: { relativeFrom: "paragraph", offset: 0 },
    }),
    type: "floating",
    wrap:
      floating?.wrap === "none" ? floating.wrap : (floating?.wrap ?? "square"),
    behindDoc: floating?.behindDoc,
    positionH: {
      relativeFrom: "margin",
      align,
      offset: 0,
    },
  };
}

/**
 * Builds the next floating layout for a nudge: floats an inline object
 * (square wrap), clears any horizontal alignment so the offset applies, and
 * shifts the horizontal/vertical offsets by the pixel delta (converted to
 * EMU). Missing position anchors default to column/paragraph.
 */
function patchNudge(
  floating: EditorImageFloatingLayout | undefined,
  dxPx: number,
  dyPx: number,
): EditorImageFloatingLayout {
  const base: EditorImageFloatingLayout = {
    ...(floating ?? {
      type: "floating",
      allowOverlap: true,
      positionH: { relativeFrom: "column", offset: 0 },
      positionV: { relativeFrom: "paragraph", offset: 0 },
    }),
    type: "floating",
  };

  const h = base.positionH ?? {};
  const v = base.positionV ?? {};
  return {
    ...base,
    wrap: base.wrap === "none" ? base.wrap : (base.wrap ?? "square"),
    positionH: {
      ...h,
      offset: (h.offset ?? 0) + Math.round(dxPx * EMU_PER_PX),
      align: undefined,
    },
    positionV: {
      ...v,
      offset: (v.offset ?? 0) + Math.round(dyPx * EMU_PER_PX),
    },
  };
}

/**
 * True when a floating-capable object is selected and can be pinned to the
 * page / moved with text.
 */
export function canSetSelectedFloatingFixedPosition(
  state: EditorState,
): boolean {
  return getSelectedFloatingObjectRun(state) !== null;
}

/** True when the selected floating object is pinned to the page. */
export function isSelectedFloatingFixedPosition(state: EditorState): boolean {
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return false;
  return isFloatingFixedPosition(readRunFloatingLayout(selected.run));
}

/**
 * Word's "Move with text" / "Fix position on page": sets whether the selected
 * object moves with the text (anchored to the paragraph) or is pinned to the
 * page. Only applies to floating objects; a no-op when none is selected.
 */
export function setSelectedFloatingFixedPosition(
  state: EditorState,
  fixed: boolean,
  placement?: CapturedPlacement,
): EditorState {
  // Capture placement before patching so the new reference preserves geometry.
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return state;
  return patchSelectedFloatingRunLayout(state, (floating, run) => {
    if (!floating) return floating;
    const next = applyMoveWithText(floating, fixed, placement);
    return run.kind === "nativeChart" ? sanitizeChartFloating(next) : next;
  });
}

/**
 * True when a floating-capable object is selected and its text wrapping can
 * be changed.
 */
export function canSetSelectedFloatingWrap(state: EditorState): boolean {
  return getSelectedFloatingObjectRun(state) !== null;
}

/** The current wrap preset of the selected floating object, or `null`. */
export function getSelectedFloatingWrapPreset(
  state: EditorState,
): WrapPreset | null {
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return null;
  return floatingToWrapPreset(readRunFloatingLayout(selected.run));
}

/**
 * Word's "Wrap Text" (WordCraft `arrange.wrap`): sets the text-wrapping preset
 * of the selected object (inline/square/tight/through/topAndBottom/behind/
 * front). Authored charts reject tight/through because contour wrapping has
 * no authored chart pagination support. A no-op when no object is selected.
 */
export function setSelectedFloatingWrapPreset(
  state: EditorState,
  preset: WrapPreset,
): EditorState {
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return state;
  if (
    selected.run.kind === "nativeChart" &&
    (preset === "tight" || preset === "through")
  ) {
    return state;
  }
  return patchSelectedFloatingRunLayout(state, (floating, run) => {
    const next = wrapPresetToFloating(floating, preset);
    return run.kind === "nativeChart" ? sanitizeChartFloating(next) : next;
  });
}

/**
 * True when a non-chart floating object (image or text box) is selected and
 * can be given an exact rotation. Authored native charts have rotation 0.
 */
export function canSetSelectedFloatingRotation(state: EditorState): boolean {
  return selectedNonChartFloatingObject(state) !== null;
}

/** Normalize an angle to the [0, 360) range; `0` collapses to `undefined`. */
function normalizeRotationDegrees(rotation: number): number | undefined {
  if (!Number.isFinite(rotation)) return undefined;
  const normalized = ((Math.round(rotation) % 360) + 360) % 360;
  return normalized === 0 ? undefined : normalized;
}

/**
 * WordCraft's `arrange.rotation`: sets the exact angle (degrees, clockwise) of
 * the selected image or text box, normalised to 0–360. A no-op when no
 * non-chart floating object is selected.
 */
export function setSelectedFloatingRotation(
  state: EditorState,
  degrees: number,
): EditorState {
  const selected = getSelectedObjectRun(
    state,
    (run): boolean => run.kind === "image" || run.kind === "textBox",
  );
  if (!selected) return state;

  const nextRotation = normalizeRotationDegrees(degrees);
  const { paragraphIndex, run: targetRun } = selected;
  const paragraphs = getParagraphs(state);
  const nextParagraphs = paragraphs.map(
    (candidate, candidateIndex): EditorParagraphNode => {
      if (candidateIndex !== paragraphIndex) return cloneParagraph(candidate);
      return {
        ...cloneParagraph(candidate),
        runs: candidate.runs.map((run): EditorTextRun => {
          if (run.id !== targetRun.id) return cloneRun(run);
          if (run.kind === "image") {
            return { ...run, image: { ...run.image, rotation: nextRotation } };
          }
          if (run.kind === "textBox") {
            return {
              ...run,
              textBox: { ...run.textBox, rotation: nextRotation },
            };
          }
          return cloneRun(run);
        }),
      };
    },
  );

  return cloneStateWithParagraphs(
    state,
    nextParagraphs,
    preserveSelectionByParagraphOffsets(
      nextParagraphs,
      normalizeSelection(state),
    ),
  );
}

/** The position presets WordCraft's `arrange.position` accepts. */
export type FloatingPositionPreset =
  | "topLeft"
  | "topCenter"
  | "topRight"
  | "middleLeft"
  | "middleCenter"
  | "middleRight"
  | "bottomLeft"
  | "bottomCenter"
  | "bottomRight";

/** The horizontal component alignment for a position preset. */
type PositionHAlign = "left" | "center" | "right";
/** The vertical component alignment for a position preset. */
type PositionVAlign = "top" | "ctr" | "bottom";

/** Splits a position preset into its horizontal and vertical alignments. */
function positionPresetAligns(preset: FloatingPositionPreset): {
  h: PositionHAlign;
  v: PositionVAlign;
} {
  const h: PositionHAlign = preset.endsWith("Left")
    ? "left"
    : preset.endsWith("Right")
      ? "right"
      : "center";
  const v: PositionVAlign = preset.startsWith("top")
    ? "top"
    : preset.startsWith("bottom")
      ? "bottom"
      : "ctr";
  return { h, v };
}

/**
 * True when a floating-capable object is selected and can be moved to one of
 * the preset page positions.
 */
export function canSetSelectedFloatingPositionPreset(
  state: EditorState,
): boolean {
  return getSelectedFloatingObjectRun(state) !== null;
}

/**
 * WordCraft's `arrange.position`: moves the selected object to one of the nine
 * preset positions (topLeft…bottomRight) of the page margin area, promoting an
 * inline object to a square-wrapped floating object. Sets both anchors
 * relative to the margin with the preset's alignment and zero offset. A no-op
 * when no object is selected.
 */
export function setSelectedFloatingPositionPreset(
  state: EditorState,
  preset: FloatingPositionPreset,
): EditorState {
  const { h, v } = positionPresetAligns(preset);
  const positionH = { relativeFrom: "margin", align: h, offset: 0 };
  const positionV = { relativeFrom: "margin", align: v, offset: 0 };

  return patchSelectedFloatingRunLayout(state, (floating, run) => {
    const base = floating ?? { type: "floating", allowOverlap: true };
    const next: EditorImageFloatingLayout = {
      ...base,
      type: "floating",
      wrap: base.wrap === "none" ? base.wrap : (base.wrap ?? "square"),
      behindDoc: base.behindDoc,
      positionH,
      positionV,
    };
    return run.kind === "nativeChart" ? sanitizeChartFloating(next) : next;
  });
}

/** The side(s) a Square/Tight/Through floating object's text may flow on,
 * matching WordCraft's `arrange.wrapText` and OOXML `@wrapText`. */
export type FloatingWrapSide = "bothSides" | "left" | "right" | "largest";

/** True when a floating-capable object is selected. */
export function canSetSelectedFloatingWrapText(state: EditorState): boolean {
  return getSelectedFloatingObjectRun(state) !== null;
}

/** The current wrap side of the selected floating object (defaults to
 * `bothSides`), or `null` when none selected. */
export function getSelectedFloatingWrapText(
  state: EditorState,
): FloatingWrapSide | null {
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return null;
  return readRunFloatingLayout(selected.run)?.wrapText ?? "bothSides";
}

/**
 * WordCraft's `arrange.wrapText`: sets which side(s) of the selected Square,
 * Tight or Through wrapped object text flows on (`bothSides` clears it).
 * Authored charts only support both sides. A no-op when no object is selected.
 */
export function setSelectedFloatingWrapText(
  state: EditorState,
  side: FloatingWrapSide,
): EditorState {
  const selected = getSelectedFloatingObjectRun(state);
  if (!selected) return state;
  if (selected.run.kind === "nativeChart" && side !== "bothSides") return state;
  return patchSelectedFloatingRunLayout(state, (floating) => {
    if (!floating) return floating;
    if (side === "bothSides") {
      const { wrapText: _removed, ...rest } = floating;
      return rest;
    }
    return { ...floating, wrapText: side };
  });
}
