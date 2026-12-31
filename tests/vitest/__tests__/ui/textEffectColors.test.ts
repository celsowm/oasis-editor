import { describe, expect, it } from "vitest";
import { resolveCanvasTextFill, drawStyledText } from "@/ui/canvas/paragraph/canvasTextEffects.js";

describe("canvas text-effect colors", () => {
  it("renders solid textFill alpha as rgba", () => {
    const ctx = {} as CanvasRenderingContext2D;
    const fill = resolveCanvasTextFill(
      ctx,
      {
        textFill: { type: "solid", color: "#FF0000", alpha: 0.5 },
      } as never,
      {} as never,
      {} as never,
      0,
      0,
    );
    expect(fill).toBe("rgba(255,0,0,0.5)");
  });

  it("uses the outline fill color and alpha for glyph strokes", () => {
    const styles: Record<string, unknown> = {};
    const ctx = {
      fillStyle: "#000000",
      save: () => {},
      restore: () => {},
      fillText: () => {},
      strokeText: () => {},
      translate: () => {},
      scale: () => {},
      set strokeStyle(value: string) {
        styles.strokeStyle = value;
      },
      get strokeStyle() {
        return styles.strokeStyle as string;
      },
    } as unknown as CanvasRenderingContext2D;
    drawStyledText(ctx, "Hi", 0, 10, 1, {
      textOutline: {
        widthPt: 2,
        color: "#0000FF",
        fill: { type: "solid", color: "#00FF00", alpha: 0.25 },
      },
    });
    expect(styles.strokeStyle).toBe("rgba(0,255,0,0.25)");
  });
});
