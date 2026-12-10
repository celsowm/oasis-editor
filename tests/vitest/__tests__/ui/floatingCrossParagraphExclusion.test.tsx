/**
 * OT-05 bounded two-pass layout: a float anchored in a later paragraph can
 * paint above that paragraph (negative paragraph-relative offset). The
 * sequential pass has already composed the preceding paragraph by then, so
 * pass 1's upward exclusion triggers a second pass seeded with pass 1's
 * sealed per-page exclusions. Exactly two passes run; the result is
 * deterministic.
 */
import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorParagraphFromRuns,
} from "@/core/editorState.js";
import { EMU_PER_PX } from "@/core/units.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

function buildDocument() {
  const preceding = createEditorParagraph("Alpha ".repeat(60));
  const anchor = createEditorParagraphFromRuns([
    {
      text: "\uFFFC",
      image: {
        src: "asset:1",
        width: 200,
        height: 120,
        floating: {
          type: "floating",
          wrap: "square" as const,
          positionH: { relativeFrom: "column" as const, offset: 0 },
          // The float paints above its anchor paragraph, overlapping the
          // preceding paragraph's lines.
          positionV: {
            relativeFrom: "paragraph" as const,
            offset: -90 * EMU_PER_PX,
          },
        },
      },
    },
    { text: "anchor text ".repeat(20) },
  ]);
  return {
    preceding,
    anchor,
    document: createEditorDocument([preceding, anchor]),
  };
}

function paragraphLines(
  layout: ReturnType<typeof projectDocumentLayout>,
  paragraphId: string,
) {
  for (const page of layout.pages) {
    for (const block of page.blocks) {
      if (block.paragraphId === paragraphId && block.layout) {
        return block.layout.lines;
      }
    }
  }
  return [];
}

describe("cross-paragraph floating exclusion (bounded two-pass layout)", () => {
  it("wraps the preceding paragraph around a later-anchored float", () => {
    const { preceding, anchor, document } = buildDocument();
    const layout = projectDocumentLayout(document);

    const precedingLines = paragraphLines(layout, preceding.id);
    expect(precedingLines.length).toBeGreaterThan(0);
    // The float occupies the leftmost 200px of the column above its anchor;
    // every preceding line that overlaps it vertically must start at or
    // after its right edge instead of running underneath it.
    for (const line of precedingLines) {
      const firstLeft = line.slots[0]?.left ?? 0;
      expect(firstLeft).toBeGreaterThanOrEqual(198);
    }

    const anchorLines = paragraphLines(layout, anchor.id);
    expect(anchorLines.length).toBeGreaterThan(0);
    expect(anchorLines[0]!.slots[0]?.left ?? 0).toBeGreaterThanOrEqual(198);
  });

  it("is deterministic across repeated projections", () => {
    const { document } = buildDocument();
    const summarize = (layout: ReturnType<typeof projectDocumentLayout>) =>
      layout.pages.map((page) =>
        page.blocks.map((block) =>
          (block.layout?.lines ?? []).map((line) => [
            Math.round(line.top * 100),
            Math.round((line.slots[0]?.left ?? 0) * 100),
            line.slots.length,
          ]),
        ),
      );
    const first = summarize(projectDocumentLayout(document));
    const second = summarize(projectDocumentLayout(document));
    expect(second).toEqual(first);
  });

  it("leaves documents without upward floats on the single-pass result", () => {
    const preceding = createEditorParagraph("Alpha ".repeat(60));
    const anchor = createEditorParagraphFromRuns([
      {
        text: "\uFFFC",
        image: {
          src: "asset:1",
          width: 200,
          height: 120,
          floating: {
            type: "floating",
            wrap: "square" as const,
            positionH: { relativeFrom: "column" as const, offset: 0 },
            positionV: {
              relativeFrom: "paragraph" as const,
              offset: 0,
            },
          },
        },
      },
      { text: "anchor text ".repeat(20) },
    ]);
    const layout = projectDocumentLayout(
      createEditorDocument([preceding, anchor]),
    );
    const precedingLines = paragraphLines(layout, preceding.id);
    // No upward exclusion: the preceding paragraph keeps full-width lines.
    expect(precedingLines[0]?.slots[0]?.left ?? -1).toBeLessThan(10);
  });
});
