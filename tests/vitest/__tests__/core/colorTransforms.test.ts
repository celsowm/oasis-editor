import { describe, expect, it } from "vitest";
import { applyEditorColorTransforms } from "@/core/colorTransforms.js";

describe("DrawingML/w14 color transforms", () => {
  it("applies tint/shade, luminance, saturation, hue and channel transforms", () => {
    expect(applyEditorColorTransforms("#000000", [{ type: "tint", value: 0 }])).toBe(
      "#FFFFFF",
    );
    expect(applyEditorColorTransforms("#000000", [{ type: "tint", value: 1 }])).toBe(
      "#000000",
    );
    expect(applyEditorColorTransforms("#FFFFFF", [{ type: "shade", value: 0.5 }])).not.toBe(
      "#FFFFFF",
    );
    expect(
      applyEditorColorTransforms("#FF0000", [{ type: "lumMod", value: 0.5 }]),
    ).toBe("#800000");
    expect(
      applyEditorColorTransforms("#FF0000", [
        { type: "lumMod", value: 0.5 },
        { type: "lumOff", value: 0.5 },
      ]),
    ).toBe("#FF8080");
    expect(applyEditorColorTransforms("#FF0000", [{ type: "inv" }])).toBe(
      "#00FFFF",
    );
    expect(applyEditorColorTransforms("#FF0000", [{ type: "gray" }])).toBe(
      "#363636",
    );
    expect(
      applyEditorColorTransforms("#000000", [
        { type: "red", value: 1 },
        { type: "greenOff", value: 0.5 },
      ]),
    ).toBe("#FF8000");
    expect(
      applyEditorColorTransforms("#00FF00", [{ type: "comp" }]),
    ).toBe("#FF00FF");
  });
});
