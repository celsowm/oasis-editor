import type { EditorColorTransform } from "@/core/model.js";
import { parseHexColorToRgb255 } from "./color.js";

interface Hsl {
  h: number;
  s: number;
  l: number;
}

function rgbToHsl(r: number, g: number, b: number): Hsl {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: h * 60, s, l };
}

function hueToRgb(p: number, q: number, t: number): number {
  let x = t;
  if (x < 0) x += 1;
  if (x > 1) x -= 1;
  if (x < 1 / 6) return p + (q - p) * 6 * x;
  if (x < 1 / 2) return q;
  if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = Math.max(0, Math.min(1, s));
  const lum = Math.max(0, Math.min(1, l));
  if (sat === 0) return [lum, lum, lum];
  const q = lum < 0.5 ? lum * (1 + sat) : lum + sat - lum * sat;
  const p = 2 * lum - q;
  return [
    hueToRgb(p, q, hue + 1 / 3),
    hueToRgb(p, q, hue),
    hueToRgb(p, q, hue - 1 / 3),
  ];
}

const linear = (x: number): number =>
  x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
const srgb = (x: number): number =>
  x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055;
const clamp01 = (value: number): number =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
const valueOf = (transform: EditorColorTransform): number =>
  transform.value !== undefined && Number.isFinite(transform.value)
    ? transform.value
    : 0;

/** Applies w14/DrawingML color transforms in document order. */
export function applyEditorColorTransforms(
  color: string,
  transforms: readonly EditorColorTransform[] | undefined,
): string {
  const parsed = parseHexColorToRgb255(color);
  if (!parsed) return color;
  let r = parsed[0] / 255;
  let g = parsed[1] / 255;
  let b = parsed[2] / 255;
  for (const transform of transforms ?? []) {
    const value = valueOf(transform);
    switch (transform.type) {
      case "tint":
      case "shade": {
        const amount = clamp01(value);
        const channels = [r, g, b].map((channel) => {
          const lin = linear(clamp01(channel));
          return srgb(
            transform.type === "tint"
              ? lin * amount + (1 - amount)
              : lin * amount,
          );
        });
        [r, g, b] = channels as [number, number, number];
        break;
      }
      case "lumMod":
      case "lumOff":
      case "satMod":
      case "satOff":
      case "hueMod":
      case "hueOff":
      case "comp": {
        const hsl = rgbToHsl(r, g, b);
        if (transform.type === "lumMod") hsl.l *= value;
        else if (transform.type === "lumOff") hsl.l += value;
        else if (transform.type === "satMod") hsl.s *= value;
        else if (transform.type === "satOff") hsl.s += value;
        else if (transform.type === "hueMod") hsl.h *= value;
        else if (transform.type === "hueOff") hsl.h += value;
        else hsl.h += 180;
        [r, g, b] = hslToRgb(hsl.h, hsl.s, hsl.l);
        break;
      }
      case "inv":
        r = 1 - r;
        g = 1 - g;
        b = 1 - b;
        break;
      case "gray": {
        const gray = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = gray;
        g = gray;
        b = gray;
        break;
      }
      case "gamma":
        r = clamp01(r) ** (1 / 2.2);
        g = clamp01(g) ** (1 / 2.2);
        b = clamp01(b) ** (1 / 2.2);
        break;
      case "invGamma":
        r = clamp01(r) ** 2.2;
        g = clamp01(g) ** 2.2;
        b = clamp01(b) ** 2.2;
        break;
      case "red":
        r = value;
        break;
      case "redMod":
        r *= value;
        break;
      case "redOff":
        r += value;
        break;
      case "green":
        g = value;
        break;
      case "greenMod":
        g *= value;
        break;
      case "greenOff":
        g += value;
        break;
      case "blue":
        b = value;
        break;
      case "blueMod":
        b *= value;
        break;
      case "blueOff":
        b += value;
        break;
    }
  }
  const hex = (channel: number): string =>
    Math.round(clamp01(channel) * 255)
      .toString(16)
      .padStart(2, "0")
      .toUpperCase();
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}
