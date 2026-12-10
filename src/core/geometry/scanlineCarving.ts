/**
 * Scanline polygon carving shared by the wrap pipeline (OT-05).
 *
 * A rotated tight/through wrap contributes a page-space polygon. To flow text
 * around it we subtract the x-intervals the polygon covers inside each line's
 * vertical band. Sampling several scanlines and unioning the results is
 * conservative: text never overlaps the shape anywhere inside the band.
 *
 * Pure geometry, browser-free. `lineFlow` and any future PDF/measurement
 * pipeline must use these helpers rather than re-implementing interval math.
 */

/** A writable or covered horizontal interval. `right` is exclusive. */
export interface XInterval {
  readonly left: number;
  readonly right: number;
}

export interface ScanlinePoint {
  readonly x: number;
  readonly y: number;
}

/** Default number of scanlines sampled across a line band. */
export const POLYGON_SCANLINE_SAMPLES = 5;

export function intersectsVertically(
  aTop: number,
  aBottom: number,
  bTop: number,
  bBottom: number,
): boolean {
  return aTop < bBottom && aBottom > bTop;
}

/** Removes `[cutLeft, cutRight)` from every interval, preserving the rest. */
export function subtractInterval(
  segments: readonly XInterval[],
  cutLeft: number,
  cutRight: number,
  minWidth = 1,
): XInterval[] {
  const result: XInterval[] = [];

  for (const segment of segments) {
    if (cutRight <= segment.left || cutLeft >= segment.right) {
      result.push(segment);
      continue;
    }

    if (cutLeft > segment.left) {
      result.push({
        left: segment.left,
        right: Math.max(segment.left, cutLeft),
      });
    }

    if (cutRight < segment.right) {
      result.push({
        left: Math.min(segment.right, cutRight),
        right: segment.right,
      });
    }
  }

  return result.filter(
    (segment): boolean => segment.right - segment.left > minWidth,
  );
}

/** Sorts and coalesces overlapping/touching intervals. */
export function mergeIntervals(intervals: readonly XInterval[]): XInterval[] {
  if (intervals.length <= 1) return intervals.slice();
  const sorted = intervals
    .filter((interval): boolean => interval.right > interval.left)
    .slice()
    .sort((a, b): number => a.left - b.left);
  const merged: Array<{ left: number; right: number }> = [];
  for (const interval of sorted) {
    const last = merged[merged.length - 1];
    if (last && interval.left <= last.right) {
      last.right = Math.max(last.right, interval.right);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/** x-intervals covered by the polygon at a single horizontal scanline. */
export function coveredIntervalsAtScanline(
  polygon: readonly ScanlinePoint[],
  y: number,
): XInterval[] {
  const xs: number[] = [];
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i]!;
    const b = polygon[(i + 1) % polygon.length]!;
    const crosses = (a.y <= y && b.y > y) || (b.y <= y && a.y > y);
    if (!crosses) continue;
    const t = (y - a.y) / (b.y - a.y);
    xs.push(a.x + t * (b.x - a.x));
  }
  xs.sort((p, q): number => p - q);
  const intervals: XInterval[] = [];
  for (let k = 0; k + 1 < xs.length; k += 2) {
    intervals.push({ left: xs[k]!, right: xs[k + 1]! });
  }
  return intervals;
}

/**
 * Conservative union of x-intervals the polygon covers across `[top, bottom]`.
 * Invalid bands collapse to a single scanline.
 */
export function polygonCoveredIntervals(
  polygon: readonly ScanlinePoint[],
  top: number,
  bottom: number,
  samples = POLYGON_SCANLINE_SAMPLES,
): XInterval[] {
  if (!polygon || polygon.length < 3) return [];
  if (!Number.isFinite(top) || !Number.isFinite(bottom) || top > bottom) {
    return [];
  }
  const count = Number.isFinite(samples)
    ? Math.max(1, Math.floor(samples))
    : POLYGON_SCANLINE_SAMPLES;
  const collected: XInterval[] = [];
  for (let s = 0; s < count; s += 1) {
    const y =
      bottom === top || count === 1
        ? top
        : top + ((bottom - top) * s) / (count - 1);
    collected.push(...coveredIntervalsAtScanline(polygon, y));
  }
  return mergeIntervals(collected);
}
