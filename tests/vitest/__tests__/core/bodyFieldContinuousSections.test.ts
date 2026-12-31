import { describe, expect, it } from "vitest";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentSections,
  type EditorDocument,
  type EditorFieldData,
  type EditorLayoutDocument,
  type EditorParagraphNode,
} from "@/core/model.js";
import { createDocumentFieldContext } from "@/core/document/fieldDocumentContext.js";
import { projectDocumentLayout } from "@/layoutProjection/documentLayout.js";
import { refreshBodyFieldCaches } from "@/layoutProjection/bodyFieldCacheRefresh.js";
import { evaluateFieldInstruction } from "@/core/document/fieldEvaluation.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

function fieldRun(
  id: string,
  field: EditorFieldData,
  text: string,
): EditorParagraphNode["runs"][number] {
  return { id, kind: "field", field, text };
}

function pageParagraph(id: string, text = "9") {
  const p = createEditorParagraph(text);
  p.id = id;
  p.runs[0] = {
    ...p.runs[0]!,
    id: `${id}-page`,
    kind: "field",
    field: { type: "PAGE" },
    text,
  };
  return p;
}

function continuousDocument(): {
  document: EditorDocument;
  p0: EditorParagraphNode;
  p1: EditorParagraphNode;
  p5: EditorParagraphNode;
  target: EditorParagraphNode;
} {
  const p0 = pageParagraph("p0", "9");
  const p1: EditorParagraphNode = {
    id: "p1",
    type: "paragraph",
    runs: [
      fieldRun("p1-page", { type: "PAGE" }, "9"),
      { id: "p1-gap", kind: "text", text: " " },
      fieldRun("p1-total", { type: "NUMPAGES" }, "9"),
      { id: "p1-gap2", kind: "text", text: " " },
      fieldRun("p1-ref", { type: "PAGEREF", bookmark: "Target" }, "9"),
      { id: "p1-gap3", kind: "text", text: " " },
      fieldRun("p1-text-ref", { type: "REF", bookmark: "Target" }, "stale"),
    ],
  };
  const middle = ["p2", "p3", "p4"].map((id) => {
    const p = createEditorParagraph("filler");
    p.id = id;
    return p;
  });
  const target = createEditorParagraph("Target");
  target.id = "target";
  const p5 = pageParagraph("p5", "9");
  const base = createEditorDocument([p0, p1, ...middle, target, p5]);
  const section = getDocumentSections(base)[0]!;
  const document: EditorDocument = {
    ...base,
    sections: [
      { ...section, id: "s0", blocks: [p0] },
      {
        ...section,
        id: "s1",
        breakType: "continuous",
        blocks: [p1, ...middle, target, p5],
      },
    ],
    bookmarks: {
      items: {
        target: {
          id: "target",
          name: "Target",
          start: { paragraphId: target.id, offset: 0 },
          end: { paragraphId: target.id, offset: 6 },
        },
      },
      order: ["target"],
    },
  };
  return { document, p0, p1, p5, target };
}

function paginate(document: EditorDocument): EditorLayoutDocument {
  return projectDocumentLayout(document, 120);
}

describe("body field refresh with continuous sections", () => {
  it("updates PAGE, NUMPAGES and PAGEREF when numbering continues without restart", async () => {
    const { document, p1, p5 } = continuousDocument();
    const state = createEditorStateFromDocument(document);
    const result = refreshBodyFieldCaches(state, paginate);
    expect(result.status).toBe("updated");
    expect(result.layout.pages.length).toBe(2);
    expect(result.updatedFields).toBe(5);
    const runs = [
      ...getDocumentSections(result.state.document).flatMap((s) =>
        s.blocks.filter(
          (b): b is EditorParagraphNode => b.type === "paragraph",
        ),
      ),
    ].flatMap((p) =>
      p.runs.filter((r) => r.kind === "field").map((r) => r.text),
    );
    expect(runs).toEqual(["1", "1", "2", "2", "stale", "2"]);
    // Undefined numbering stays physically continuous across the shared page.
    expect(result.layout.pages.map((page) => page.index)).toEqual([0, 1]);
    expect(refreshBodyFieldCaches(result.state, paginate).status).toBe(
      "unchanged",
    );
  });

  it("derives shared-page numbering from the first section's start", () => {
    const { document, p0, p1 } = continuousDocument();
    const section0 = getDocumentSections(document)[0]!;
    const numbered: EditorDocument = {
      ...document,
      sections: [
        { ...section0, pageNumbering: { start: 5 } },
        ...getDocumentSections(document).slice(1),
      ],
    };
    const layout = paginate(numbered);
    const context = createDocumentFieldContext(numbered, layout);
    const p0Page = context.wholeParagraphPage(p0.id)!;
    const p1Page = context.wholeParagraphPage(p1.id)!;
    expect(context.forPage(p0Page)).toMatchObject({
      pageNumber: 5,
      totalPages: 2,
    });
    expect(context.forPage(p1Page)).toMatchObject({
      pageNumber: 5,
      totalPages: 2,
    });
    expect(context.bookmarkPage("Target")).toBe(6);
    expect(
      evaluateFieldInstruction("PAGE", context.forPage(p1Page), "9").text,
    ).toBe("5");
  });

  it("applies continuous-section restarts and non-decimal labels from the first following page", () => {
    const { document, p1 } = continuousDocument();
    const sections = getDocumentSections(document);
    const restarting: EditorDocument = {
      ...document,
      sections: [
        sections[0]!,
        { ...sections[1]!, pageNumbering: { start: 5 } },
      ],
    };
    const restartState = createEditorStateFromDocument(restarting);
    const restartResult = refreshBodyFieldCaches(restartState, paginate);
    expect(restartResult.status).toBe("updated");
    const restartFields = getDocumentSections(restartResult.state.document)
      .flatMap((s) => s.blocks)
      .filter((b): b is EditorParagraphNode => b.type === "paragraph")
      .flatMap((p) => p.runs.filter((r) => r.kind === "field").map((r) => r.text));
    // WordCraft 0.18.1: the shared opening page keeps section 0 numbering;
    // section 1 restarts at 5 on its first full page.
    expect(restartFields).toEqual(["1", "1", "2", "5", "stale", "5"]);

    const roman: EditorDocument = {
      ...document,
      sections: [
        { ...sections[0]!, pageNumbering: { start: 1, format: "upperRoman" } },
        sections[1]!,
      ],
    };
    const romanState = createEditorStateFromDocument(roman);
    const romanResult = refreshBodyFieldCaches(romanState, paginate);
    expect(romanResult.status).toBe("updated");
    const romanFields = getDocumentSections(romanResult.state.document)
      .flatMap((s) => s.blocks)
      .filter((b): b is EditorParagraphNode => b.type === "paragraph")
      .flatMap((p) => p.runs.filter((r) => r.kind === "field").map((r) => r.text));
    expect(romanFields).toEqual(["I", "I", "2", "2", "stale", "2"]);
  });

  it("round-trips refreshed caches and the continuous section through DOCX", async () => {
    const { document } = continuousDocument();
    const result = refreshBodyFieldCaches(
      createEditorStateFromDocument(document),
      paginate,
    );
    expect(result.status).toBe("updated");
    const reopened = await importDocxToEditorDocument(
      await exportEditorDocumentToDocx(result.state.document),
    );
    const sections = getDocumentSections(reopened);
    expect(sections.map((s) => s.breakType)).toEqual([undefined, "continuous"]);
    const fields = sections.flatMap((s) =>
      s.blocks
        .filter((b): b is EditorParagraphNode => b.type === "paragraph")
        .flatMap((p) => p.runs)
        .filter((r) => r.kind === "field")
        .map((r) => r.kind === "field" && r.text),
    );
    expect(fields).toEqual(["1", "1", "2", "2", "stale", "2"]);
  });
});
