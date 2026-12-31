import type { EditorTextWarp } from "@/core/model.js";

export interface TextWarpBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TextWarpPoint {
  x: number;
  y: number;
  /** Clockwise rotation in degrees, matching canvas/PDF conventions. */
  rotationDeg: number;
  /** Per-glyph opacity for fade presets; absent means fully opaque. */
  opacity?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function adjustmentScale(warp: EditorTextWarp): number {
  const raw = warp.adjustments?.adj1;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 1;
  return clamp(1 + raw / 100_000_000, 0.5, 1.5);
}

function rotationFromSlope(dyPerU: number, width: number): number {
  return (Math.atan2(dyPerU, Math.max(1, width)) * 180) / Math.PI;
}

/**
 * Maps a glyph's un-warped baseline point through the `a:prstTxWarp` preset.
 * Coordinates are in the same space as `box` (canvas/layout pixels). The
 * result is a translation plus rotation; fade presets also return an opacity.
 * Unknown presets preserve the original point so text remains readable.
 */
export function resolveTextWarpPoint(
  warp: EditorTextWarp | undefined,
  box: TextWarpBox,
  x: number,
  y: number,
): TextWarpPoint {
  if (!warp) return { x, y, rotationDeg: 0 };
  const preset = warp.preset;
  if (preset === "textNoShape" || preset === "textPlain") {
    return { x, y, rotationDeg: 0 };
  }
  const width = Math.max(1, box.width);
  const height = Math.max(1, box.height);
  const u = (x - box.left) / width;
  const amplitude = height * 0.18 * adjustmentScale(warp);
  const arch = (sign: number, factor = 1): TextWarpPoint => {
    const archHeight = amplitude * factor;
    const dy = -sign * archHeight * (1 - (2 * u - 1) ** 2);
    const slope = sign * archHeight * 4 * (2 * u - 1);
    return {
      x,
      y: y + dy,
      rotationDeg: rotationFromSlope(slope, width),
    };
  };
  const wave = (cycles: number, phase = 0): TextWarpPoint => {
    const waveAmp = amplitude * 0.55;
    const angle = 2 * Math.PI * cycles * u + phase;
    const dy = waveAmp * Math.sin(angle);
    const slope = waveAmp * 2 * Math.PI * cycles * Math.cos(angle);
    return { x, y: y + dy, rotationDeg: rotationFromSlope(slope, width) };
  };
  const triangle = (sign: number): TextWarpPoint => {
    const tri = 1 - Math.abs(2 * (((u % 1) + 1) % 1) - 1);
    const dy = sign * amplitude * tri;
    const slope = sign * amplitude * 2 * (u < 0.5 ? 1 : -1);
    return { x, y: y + dy, rotationDeg: rotationFromSlope(slope, width) };
  };
  const slant = (sign: number): TextWarpPoint => {
    const dy = sign * (u - 0.5) * height * 0.24 * adjustmentScale(warp);
    const rotation = (Math.atan2(sign * height * 0.24, width) * 180) / Math.PI;
    return { x, y: y + dy, rotationDeg: rotation };
  };
  const cascade = (sign: number): TextWarpPoint => {
    const step = (((u * 4) % 1) + 1) % 1;
    return {
      x,
      y: y + sign * amplitude * 0.9 * (step - 0.5),
      rotationDeg: 0,
    };
  };
  const inflate = (sign: number, shape = 1): TextWarpPoint => {
    const centerY = box.top + height / 2;
    const profile =
      shape === 2
        ? Math.sin(2 * Math.PI * u)
        : shape === 3
          ? Math.sin(4 * Math.PI * u)
          : 1 - (2 * u - 1) ** 2;
    const scale = 1 + sign * 0.12 * adjustmentScale(warp) * profile;
    return { x, y: centerY + (y - centerY) * scale, rotationDeg: 0 };
  };
  const fade = (opacity: number): TextWarpPoint => ({
    x,
    y,
    rotationDeg: 0,
    opacity: clamp(opacity, 0, 1),
  });

  switch (preset) {
    case "textArchUp":
    case "textArchUpPour":
    case "textCircle":
    case "textCirclePour":
    case "textRingInside":
    case "textRingOutside":
      return arch(1, preset.startsWith("textRing") ? 0.7 : 1);
    case "textArchDown":
    case "textArchDownPour":
    case "textButton":
    case "textButtonPour":
      return arch(-1, preset.endsWith("Pour") ? 0.7 : 1);
    case "textCurveUp":
    case "textCanUp":
      return arch(1, 0.65);
    case "textCurveDown":
    case "textCanDown":
      return arch(-1, 0.65);
    case "textWave1":
      return wave(1);
    case "textWave2":
    case "textDoubleWave1":
      return wave(2);
    case "textWave4":
      return wave(4);
    case "textTriangle":
    case "textChevron":
    case "textStop":
      return triangle(-1);
    case "textTriangleInverted":
    case "textChevronInverted":
      return triangle(1);
    case "textSlantUp":
      return slant(-1);
    case "textSlantDown":
      return slant(1);
    case "textCascadeUp":
      return cascade(-1);
    case "textCascadeDown":
      return cascade(1);
    case "textInflate":
    case "textInflateTop":
    case "textInflateBottom":
      return inflate(1);
    case "textDeflate":
    case "textDeflateTop":
    case "textDeflateBottom":
      return inflate(-1);
    case "textDeflateInflate":
      return inflate(1, 2);
    case "textDeflateInflateDeflate":
      return inflate(1, 3);
    case "textFadeRight":
      return fade(1 - u);
    case "textFadeLeft":
      return fade(u);
    case "textFadeUp":
      return fade((y - box.top) / height);
    case "textFadeDown":
      return fade(1 - (y - box.top) / height);
    default:
      return { x, y, rotationDeg: 0 };
  }
}
