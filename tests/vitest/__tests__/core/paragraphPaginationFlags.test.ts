import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraphFromRuns,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import { setParagraphStyle } from "@/core/commands/block.js";
import { getParagraphs } from "@/core/model.js";
import { projectParagraphLayoutWithExclusions, getParagraphSegmentHeight, createParagraphSegmentLayout } from "@/layoutProjection/paragraphPagination.js";

function buildState(): ReturnType<typeof createEditorStateFromDocument> {
  const paragraph = createEditorParagraphFromRuns([{ text: "hello" }]);
  const state = createEditorStateFromDocument(createEditorDocument([paragraph]));
  // Put the caret inside the single paragraph.
  return {
    ...state,
    selection: {
      anchor: { paragraphId: paragraph.id, runId: paragraph.runs[0]!.id, offset: 1 },
      focus: { paragraphId: paragraph.id, runId: paragraph.runs[0]!.id, offset: 2 },
    },
  };
}

describe("paragraph pagination flags (para.keepLines / para.widowControl)", () => {
  it("sets and clears keep-lines-together", () => {
    const state = buildState();
    const next = setParagraphStyle(state, "keepLinesTogether", true);
    expect(getParagraphs(next)[0]!.style?.keepLinesTogether).toBe(true);
    const cleared = setParagraphStyle(next, "keepLinesTogether", null);
    expect(getParagraphs(cleared)[0]!.style?.keepLinesTogether).toBeUndefined();
  });

  it("can toggle widow control off with an explicit false (its default is on)", () => {
    const state = buildState();
    const off = setParagraphStyle(state, "widowControl", false);
    expect(getParagraphs(off)[0]!.style?.widowControl).toBe(false);
    const on = setParagraphStyle(off, "widowControl", true);
    expect(getParagraphs(on)[0]!.style?.widowControl).toBe(true);
  });
});

describe("vertical exclusion pagination", () => {
  it("honors chained full-width exclusions for text and empty paragraphs", () => {
    const state = buildState();
    const paragraph = getParagraphs(state)[0]!;
    const settings = {
      width: 600, height: 800,
      margins: { top: 40, bottom: 40, left: 40, right: 40, header: 0, footer: 0, gutter: 0 },
    };
    const exclusions = [
      { x: 0, y: 0, width: 400, height: 80, wrap: "topAndBottom" as const, sourceRunId: "a" },
      { x: 0, y: 70, width: 400, height: 60, wrap: "topAndBottom" as const, sourceRunId: "b" },
    ];
    for (const p of [paragraph, createEditorParagraphFromRuns([{ text: "" }])]) {
      const layout = projectParagraphLayoutWithExclusions(
        p, settings, 400, undefined, undefined, undefined,
        undefined, undefined, undefined, exclusions,
      );
      expect(layout.lines[0]!.top).toBe(130);
      const segment = createParagraphSegmentLayout(layout, 0, layout.lines.length);
      expect(segment.lines[0]!.top).toBe(130);
      expect(segment.lines[0]!.slots[0]!.top).toBe(130);
      expect(getParagraphSegmentHeight(p, segment.lines, true, true, undefined, false, false))
        .toBeGreaterThanOrEqual(130 + segment.lines[0]!.height);
    }
  });

  it("counts a shared vertical band once and preserves gaps within a segment", () => {
    const p = getParagraphs(buildState())[0]!;
    const layout = projectParagraphLayoutWithExclusions(p, undefined, 400);
    const first = { ...layout.lines[0]!, top: 20, height: 10 };
    const sameBand = { ...first };
    const next = { ...first, top: 60, height: 15 };
    expect(getParagraphSegmentHeight(p, [first, sameBand, next], true, true, undefined, false, false)).toBe(75);
    expect(getParagraphSegmentHeight(p, [first, sameBand, next], false, false, undefined, false, false)).toBe(55);
  });
});
