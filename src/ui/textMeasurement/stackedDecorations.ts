import type { EditorTextStyle } from "@/core/model.js";
import {
  DOUBLE_STRIKE_OFFSET_PX,
  DOUBLE_UNDERLINE_OFFSET_PX,
} from "@/core/decorationGeometry.js";
import {
  isDoubleUnderlineStyle,
  isWavyUnderlineStyle,
  underlineStyleDashArray,
  underlineStyleLineWidthPx,
  WAVY_UNDERLINE_AMPLITUDE_PX,
  WAVY_UNDERLINE_WAVELENGTH_PX,
} from "@/core/textStyleMappings.js";

export interface StackedDecoration {
  points: Array<{ x: number; y: number }>;
  color: string;
  width: number;
  dash?: number[];
}

/** Shared geometry for vertical canvas and PDF text decoration. */
export function stackedTextDecorations(
  style: EditorTextStyle,
  centerX: number,
  top: number,
  height: number,
): StackedDecoration[] {
  const result: StackedDecoration[] = [];
  const size = style.fontSize ?? 16;
  const color = style.color ?? "#000000";
  const add = (
    x: number,
    stroke: string,
    width: number,
    dash?: number[],
    wave = false,
  ): void => {
    const points = [{ x, y: top }];
    if (wave)
      for (let y = 1; y < height; y += 1)
        points.push({
          x:
            x +
            Math.sin((y / WAVY_UNDERLINE_WAVELENGTH_PX) * Math.PI) *
              WAVY_UNDERLINE_AMPLITUDE_PX,
          y: top + y,
        });
    points.push({ x, y: top + height });
    result.push({ points, color: stroke, width, dash });
  };
  if (style.underline) {
    const x = centerX + size * 0.55;
    const stroke = style.underlineColor ?? color;
    const width = underlineStyleLineWidthPx(style.underlineStyle);
    if (isDoubleUnderlineStyle(style.underlineStyle)) {
      add(x - DOUBLE_UNDERLINE_OFFSET_PX, stroke, width);
      add(x + DOUBLE_UNDERLINE_OFFSET_PX, stroke, width);
    } else
      add(
        x,
        stroke,
        width,
        underlineStyleDashArray(style.underlineStyle) ?? undefined,
        isWavyUnderlineStyle(style.underlineStyle),
      );
  }
  if (style.strike) add(centerX, color, 1);
  if (style.doubleStrike) {
    add(centerX - DOUBLE_STRIKE_OFFSET_PX, color, 1);
    add(centerX + DOUBLE_STRIKE_OFFSET_PX, color, 1);
  }
  return result;
}
