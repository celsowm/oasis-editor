import type { EditorTextWarp } from "@/core/model.js";

export const MAX_TEXT_WARP_ADJUSTMENTS = 8;
export const MAX_TEXT_WARP_ADJUSTMENT_VALUE = 100_000_000;

export const WARP_PRESETS: readonly string[] = [
  "textNoShape",
  "textPlain",
  "textStop",
  "textTriangle",
  "textTriangleInverted",
  "textChevron",
  "textChevronInverted",
  "textRingInside",
  "textRingOutside",
  "textArchUp",
  "textArchDown",
  "textCircle",
  "textButton",
  "textArchUpPour",
  "textArchDownPour",
  "textCirclePour",
  "textButtonPour",
  "textCurveUp",
  "textCurveDown",
  "textCanUp",
  "textCanDown",
  "textWave1",
  "textWave2",
  "textDoubleWave1",
  "textWave4",
  "textInflate",
  "textDeflate",
  "textInflateBottom",
  "textDeflateBottom",
  "textInflateTop",
  "textDeflateTop",
  "textDeflateInflate",
  "textDeflateInflateDeflate",
  "textFadeRight",
  "textFadeLeft",
  "textFadeUp",
  "textFadeDown",
  "textSlantUp",
  "textSlantDown",
  "textCascadeUp",
  "textCascadeDown",
];

export function isValidTextWarpPreset(preset: string): boolean {
  return WARP_PRESETS.includes(preset);
}

export function isValidTextWarpAdjustmentName(name: string): boolean {
  if (!name.length || name.length > 16) return false;
  for (let i = 0; i < name.length; i += 1) {
    const code = name.charCodeAt(i);
    const isAlnum =
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122);
    if (!isAlnum) return false;
  }
  return true;
}

export function clampTextWarpAdjustmentValue(value: number): number {
  return Math.max(
    -MAX_TEXT_WARP_ADJUSTMENT_VALUE,
    Math.min(MAX_TEXT_WARP_ADJUSTMENT_VALUE, Math.trunc(value)),
  );
}

/** Sanitizes a model text warp for export; returns undefined for unknown presets. */
export function sanitizeTextWarp(
  warp: EditorTextWarp | undefined,
): EditorTextWarp | undefined {
  if (!warp || !isValidTextWarpPreset(warp.preset)) return undefined;
  const adjustments: Record<string, number> = {};
  let count = 0;
  for (const [name, raw] of Object.entries(warp.adjustments ?? {})) {
    if (!isValidTextWarpAdjustmentName(name)) continue;
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    if (count >= MAX_TEXT_WARP_ADJUSTMENTS) break;
    adjustments[name] = clampTextWarpAdjustmentValue(raw);
    count += 1;
  }
  return count > 0
    ? { preset: warp.preset, adjustments }
    : { preset: warp.preset };
}
