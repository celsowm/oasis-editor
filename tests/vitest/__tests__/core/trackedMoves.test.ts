import { describe, expect, it } from "vitest";
import type { EditorDocument, EditorParagraphNode } from "@/core/model.js";
import { projectTrackedRevisions } from "@/core/document/trackedRevisions.js";

function moveDocument(): EditorDocument {
  const pageSettings = {
    width: 816,
    height: 1056,
    orientation: "portrait" as const,
    margins: { top: 96, right: 96, bottom: 96, left: 96, header: 48, footer: 48, gutter: 0 },
  };
  const paragraph = (
    id: string,
    text: string,
    revision: NonNullable<EditorParagraphNode["runs"][number]["revision"]>,
    marker?: NonNullable<EditorParagraphNode["runs"][number]["revisionRangeMarker"]>,
  ): EditorParagraphNode => ({
    id,
    type: "paragraph",
    runs: [
      ...(marker ? [{ id: `${id}-marker`, kind: "text" as const, text: "", revisionRangeMarker: marker }] : []),
      { id: `${id}-run`, kind: "text" as const, text, revision },
    ],
  });
  return {
    id: "doc",
    sections: [
      {
        id: "s1",
        pageSettings,
        blocks: [
          paragraph(
            "to",
            "Destination",
            { id: "move1", type: "insert", move: "to", author: "Mover", date: 1 },
            { move: "to", edge: "start", id: "range1", name: "move1" },
          ),
          paragraph("middle", "Middle", undefined as never),
          paragraph(
            "from",
            "Source",
            { id: "move1", type: "delete", move: "from", author: "Mover", date: 1 },
            { move: "from", edge: "start", id: "range2", name: "move1" },
          ),
        ],
      },
    ],
  };
}

describe("tracked move pairs", () => {
  it("accepts move destinations, rejects move sources and keeps nested markers lossless", () => {
    const document = moveDocument();
    const final = projectTrackedRevisions(document, "final");
    expect(final.complete).toBe(true);
    expect(
      final.document.sections![0]!.blocks.flatMap((block) =>
        block.type === "paragraph" ? block.runs.map((run) => run.text) : [],
      ),
    ).toEqual(["Destination", "Middle"]);
    const original = projectTrackedRevisions(document, "original");
    expect(original.complete).toBe(true);
    expect(
      original.document.sections![0]!.blocks.flatMap((block) =>
        block.type === "paragraph" ? block.runs.map((run) => run.text) : [],
      ),
    ).toEqual(["Middle", "Source"]);
  });
});
