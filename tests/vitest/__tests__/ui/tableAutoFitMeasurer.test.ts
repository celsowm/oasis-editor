import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
  createEditorTableCell,
} from "@/core/editorState.js";
import { createTableAutoFitMeasurer } from "@/ui/app/essentials/tableAutoFitMeasurer.js";

describe("createTableAutoFitMeasurer", () => {
  const state = createEditorStateFromDocument(
    createEditorDocument([createEditorParagraph("x")]),
  );
  const measurer = createTableAutoFitMeasurer(state);

  it("reports a positive available width in points", () => {
    expect(measurer.availableWidthPt).toBeGreaterThan(100);
  });

  it("measures min <= max and grows with content", () => {
    const cell = (text: string) =>
      createEditorTableCell([createEditorParagraph(text)]);
    const short = measurer.measureCell(cell("ab"));
    const long = measurer.measureCell(cell("lorem ipsum dolor sit amet"));
    expect(short.min).toBeLessThanOrEqual(short.max);
    expect(long.min).toBeLessThanOrEqual(long.max);
    expect(long.max).toBeGreaterThan(short.max);
    // Wrappable text has a much smaller minimum than its single-line width.
    expect(long.min).toBeLessThan(long.max);
  });
});
