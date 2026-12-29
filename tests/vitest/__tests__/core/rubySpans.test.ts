import { describe, expect, it } from "vitest";
import { updateRubyReadingRuns } from "@/core/document/rubySpans.js";

describe("ruby reading spans", () => {
  it("preserves styles around a replacement without splitting supplementary characters", () => {
    const spans = [
      { text: "A😀", styles: { bold: true } },
      { text: "B𠮷", styles: { italic: true } },
    ];
    const updated = updateRubyReadingRuns(spans, "A😃B𠮷");
    expect(updated.map((span) => span.text).join("")).toBe("A😃B𠮷");
    expect(updated.find((span) => span.text === "😃")?.styles?.bold).toBe(true);
    expect(updated.find((span) => span.text === "B𠮷")?.styles?.italic).toBe(
      true,
    );
  });

  it("retains the styles of an unchanged suffix when text is deleted", () => {
    const updated = updateRubyReadingRuns(
      [
        { text: "abc", styles: { bold: true } },
        { text: "def", styles: { italic: true } },
      ],
      "aef",
    );
    expect(updated).toEqual([
      { text: "a", styles: { bold: true } },
      { text: "ef", styles: { italic: true } },
    ]);
  });
});
