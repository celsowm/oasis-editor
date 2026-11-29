import { describe, expect, it } from "vitest";
import type {
  EditorComment,
  EditorComments,
  EditorParagraphNode,
  EditorTableNode,
} from "@/core/model.js";
import { getCommentBlocksText } from "@/core/commentBodies.js";
import { cloneComments } from "@/core/cloneState.js";

function paragraph(id: string, text: string): EditorParagraphNode {
  return {
    id,
    type: "paragraph",
    runs: [{ id: `${id}-run`, kind: "text", text }],
  } as EditorParagraphNode;
}

describe("rich comment body compatibility", () => {
  it("projects paragraph and table blocks to the existing text field", () => {
    const table = {
      id: "table-1",
      type: "table",
      rows: [
        {
          id: "row-1",
          cells: [{ id: "cell-1", blocks: [paragraph("p-3", "cell")] }],
        },
      ],
    } as EditorTableNode;
    expect(
      getCommentBlocksText([
        paragraph("p-1", "first"),
        paragraph("p-2", "second"),
        table,
      ]),
    ).toBe("first\nsecond\ncell");
  });

  it("deep-clones rich bodies without losing privacy metadata", () => {
    const comment: EditorComment = {
      id: "c-1",
      author: "Word Author",
      authorId: "local-user-7",
      text: "body",
      blocks: [paragraph("p-1", "body")],
      start: { paragraphId: "doc-p", offset: 2 },
    };
    const registry: EditorComments = { items: { "c-1": comment }, order: ["c-1"] };

    const cloned = cloneComments(registry)!;
    expect(cloned).not.toBe(registry);
    expect(cloned.items["c-1"]!.authorId).toBe("local-user-7");
    expect(cloned.items["c-1"]!.blocks).not.toBe(comment.blocks);
    expect(cloned.items["c-1"]!.start).not.toBe(comment.start);
  });
});
