import { describe, expect, it } from "vitest";
import {
  placeRubyReading,
  placeStyledRubyReading,
} from "@/ui/textMeasurement/rubyPlacement.js";

describe("ruby reading placement", () => {
  it("distributes whole grapheme clusters without splitting emoji or marks", () => {
    const pieces = placeRubyReading(
      "か\u3099🇯🇵👍🏽👩‍👩‍👧‍👦",
      100,
      "distributeLetter",
      () => 10,
    );
    expect(pieces.map((piece) => piece.text)).toEqual([
      "か\u3099",
      "🇯🇵",
      "👍🏽",
      "👩‍👩‍👧‍👦",
    ]);
    expect(pieces.map((piece) => piece.x)).toEqual([0, 30, 60, 90]);
  });

  it("measures each styled reading span and keeps combined characters together", () => {
    const pieces = placeStyledRubyReading(
      [
        { text: "か\u3099", styles: { bold: true } },
        { text: "じ", styles: { italic: true } },
      ],
      40,
      "center",
      (_text, style) => (style?.bold ? 10 : 20),
    );
    expect(pieces).toEqual([
      { text: "か\u3099", x: 5, styles: { bold: true } },
      { text: "じ", x: 15, styles: { italic: true } },
    ]);
  });
});
