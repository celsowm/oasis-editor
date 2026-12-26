import { describe, expect, it, vi } from "vitest";
import { createDefaultSmartArtData } from "@/core/commands/nativeSmartArt.js";
import { SMARTART_PALETTES } from "@/ooxml/word/smartArtPalette.js";
import type { SmartArtPalette } from "@/ooxml/word/smartArtTypes.js";
import { serializeNativeSmartArtParts } from "@/export/docx/nativeSmartArtXml.js";
import { parseSmartArtData } from "@/ooxml/word/smartArtModel.js";
import { paintNativeSmartArt } from "@/ui/canvas/canvasNativeSmartArtPainter.js";
import { drawNativeSmartArtToPdf } from "@/export/pdf/draw/drawNativeSmartArt.js";
import { layoutSmartArtGeometry } from "@/ooxml/word/smartArtSceneGeometry.js";

function luminance(hex: string) {
  return [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0);
}

describe("authored SmartArt palettes", () => {
  it.each(Object.keys(SMARTART_PALETTES) as SmartArtPalette[])(
    "uses %s in Canvas, PDF and both native color definitions and cache",
    (palette) => {
      const base = createDefaultSmartArtData();
      const data = { ...base, model: { ...base.model, palette } };
      const paint = SMARTART_PALETTES[palette];
      expect(
        (luminance(paint.text) + 0.05) / (luminance(paint.fill) + 0.05),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        layoutSmartArtGeometry(data.model, data.width, data.height),
      ).toEqual(layoutSmartArtGeometry(base.model, base.width, base.height));
      const sets = vi.fn();
      const ctx = new Proxy({} as CanvasRenderingContext2D, {
        get: () => () => undefined,
        set: (_target, key, value) => {
          sets(key, value);
          return true;
        },
      });
      paintNativeSmartArt(ctx, data, 0, 0);
      expect(sets).toHaveBeenCalledWith("fillStyle", paint.fill);
      expect(sets).toHaveBeenCalledWith("strokeStyle", paint.stroke);
      expect(sets).toHaveBeenCalledWith("fillStyle", paint.text);
      const writer = {
        saveGraphicsState: vi.fn(),
        restoreGraphicsState: vi.fn(),
        clipRect: vi.fn(),
        drawLine: vi.fn(),
        drawPath: vi.fn(),
        drawText: vi.fn(),
      };
      const fonts = { resolveFontFace: () => ({ writerResourceName: "F1" }) };
      drawNativeSmartArtToPdf(writer as never, fonts as never, 0, data, 0, 0);
      expect(writer.drawPath).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ fill: paint.fill, stroke: paint.stroke }),
      );
      expect(writer.drawLine).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ stroke: paint.stroke }),
      );
      expect(writer.drawText).toHaveBeenCalledWith(
        0,
        expect.objectContaining({ color: paint.text }),
      );
      const parts = serializeNativeSmartArtParts(data.model, 1, data);
      const model = parseSmartArtData(parts[0]!.xml);
      expect(model?.palette ?? "blue").toBe(palette);
      for (const ix of [3, 4])
        for (const color of Object.values(paint)) {
          expect(parts[ix]!.xml).toContain(
            `val="${color.slice(1).toUpperCase()}"`,
          );
        }
      if (palette === "blue")
        expect(parts).toEqual(
          serializeNativeSmartArtParts(base.model, 1, base),
        );
    },
  );
});
