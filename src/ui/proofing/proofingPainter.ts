/**
 * PF-05 proofing mark painter.
 *
 * Draws the editor-only annotation layer: red wavy underlines for spelling
 * issues, blue for grammar. The painter is a pure function of annotation
 * segments — it never reads the document, never mutates layout, and its output
 * is excluded from PDF/print/export by construction (it only runs on the
 * editor's annotation pass).
 *
 * Coordinates are the snapshot's surface-anchored space minus the page/canvas
 * origin — the caller translates; this module only strokes wavy lines. The
 * wave stays inside the line box: `y` is clamped so `y + amplitude` never
 * exceeds `top + height`.
 */

import type { ProofingAnnotationSegment } from "./proofingGeometry.js";

export interface ProofingMarkColors {
  spelling: string;
  grammar: string;
}

/** Word-like defaults: red spelling, blue grammar. */
export const DEFAULT_PROOFING_MARK_COLORS: ProofingMarkColors = {
  spelling: "#d13438",
  grammar: "#2b6cb0",
};

/** Minimal structural slice of CanvasRenderingContext2D the painter needs. */
export interface ProofingPaintContext {
  strokeStyle: string | CanvasGradient | CanvasPattern;
  lineWidth: number;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  stroke(): void;
}

export interface PaintProofingAnnotationsOptions {
  colors?: Partial<ProofingMarkColors>;
  /** Wave half-height in px. Default 1. */
  amplitude?: number;
  /** Full wave length in px. Default 6. */
  wavelength?: number;
}

const DEFAULT_AMPLITUDE = 1;
const DEFAULT_WAVELENGTH = 6;

/**
 * Y position of the wavy line for a segment: just under the baseline, inside
 * the descent, never past the line box bottom.
 */
export function proofingMarkY(segment: ProofingAnnotationSegment): number {
  const inBoxLimit = segment.top + segment.height - DEFAULT_AMPLITUDE - 0.5;
  return Math.min(segment.baseline + segment.descent * 0.5, inBoxLimit);
}

/** Stroke one wavy underline across [x, x + width] at vertical center y. */
export function paintWavyLine(
  ctx: ProofingPaintContext,
  x: number,
  y: number,
  width: number,
  color: string,
  options: { amplitude: number; wavelength: number } = {
    amplitude: DEFAULT_AMPLITUDE,
    wavelength: DEFAULT_WAVELENGTH,
  },
): void {
  const { amplitude, wavelength } = options;
  const half = wavelength / 2;
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y);
  let up = true;
  for (let dx = 0; dx < width; dx += half) {
    const nextX = Math.min(x + dx + half, x + width);
    ctx.lineTo(nextX, y + (up ? -amplitude : amplitude));
    up = !up;
  }
  // Land exactly on the right edge at the center line.
  ctx.lineTo(x + width, y);
  ctx.stroke();
}

/**
 * Paint all annotation segments. Segments are drawn in order; callers paint
 * only visible pages and may pass segments pre-filtered by kind.
 */
export function paintProofingAnnotations(
  ctx: ProofingPaintContext,
  segments: readonly ProofingAnnotationSegment[],
  options: PaintProofingAnnotationsOptions = {},
): void {
  const colors = { ...DEFAULT_PROOFING_MARK_COLORS, ...options.colors };
  const amplitude = Math.max(0.25, options.amplitude ?? DEFAULT_AMPLITUDE);
  const wavelength = Math.max(2, options.wavelength ?? DEFAULT_WAVELENGTH);
  for (const segment of segments) {
    const color = segment.kind === "grammar" ? colors.grammar : colors.spelling;
    const y = proofingMarkY(segment);
    // Keep the wave inside the line box even for custom amplitudes.
    const clampedY = Math.min(
      y,
      segment.top + segment.height - amplitude - 0.5,
    );
    paintWavyLine(ctx, segment.left, clampedY, segment.width, color, {
      amplitude,
      wavelength,
    });
  }
}
