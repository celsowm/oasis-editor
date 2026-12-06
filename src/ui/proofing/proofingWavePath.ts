/**
 * Shared wave geometry for proofing underlines. One implementation feeds both
 * the canvas painter (PF-05 core) and the SVG overlay (renderer wiring), so
 * the two layers can never draw different marks.
 *
 * Points are relative to the segment's left edge and its center line (y = 0).
 */

export interface ProofingWaveOptions {
  /** Wave half-height in px. Default 1. */
  amplitude?: number;
  /** Full wave length in px. Default 6. */
  wavelength?: number;
}

export const PROOFING_WAVE_DEFAULT_AMPLITUDE = 1;
export const PROOFING_WAVE_DEFAULT_WAVELENGTH = 6;

export interface ProofingWavePoint {
  x: number;
  y: number;
}

/**
 * Zig-zag points from (0, 0) to (width, 0), alternating ±amplitude every half
 * wavelength and always landing exactly on the right edge.
 */
export function proofingWavePoints(
  width: number,
  options: ProofingWaveOptions = {},
): ProofingWavePoint[] {
  const amplitude = Math.max(
    0.25,
    options.amplitude ?? PROOFING_WAVE_DEFAULT_AMPLITUDE,
  );
  const wavelength = Math.max(
    2,
    options.wavelength ?? PROOFING_WAVE_DEFAULT_WAVELENGTH,
  );
  const half = wavelength / 2;
  const points: ProofingWavePoint[] = [{ x: 0, y: 0 }];
  let up = true;
  for (let dx = 0; dx < width; dx += half) {
    const nextX = Math.min(dx + half, width);
    points.push({ x: nextX, y: up ? -amplitude : amplitude });
    up = !up;
  }
  points.push({ x: width, y: 0 });
  return points;
}

/**
 * SVG path for one wavy underline inside a viewBox of `width × (2*amplitude+1)`
 * with the center line at `amplitude + 0.5`. Coordinates rounded to 2 decimals.
 */
export function proofingWavePath(
  width: number,
  options: ProofingWaveOptions = {},
): string {
  const amplitude = Math.max(
    0.25,
    options.amplitude ?? PROOFING_WAVE_DEFAULT_AMPLITUDE,
  );
  const center = amplitude + 0.5;
  const round = (value: number): number => Math.round(value * 100) / 100;
  const points = proofingWavePoints(width, options);
  return points
    .map(
      (point, index) =>
        `${index === 0 ? "M" : "L"}${round(point.x)},${round(center + point.y)}`,
    )
    .join(" ");
}
