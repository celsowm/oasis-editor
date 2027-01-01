import { describe, expect, it } from "vitest";
import {
  buildBibliographyInstruction,
  buildCitationInstruction,
  canInsertBibliography,
  canInsertCitation,
  canUpdateBibliography,
  insertBibliography,
  insertCitation,
  updateBibliography,
} from "@/core/commands/bibliographyFields.js";
import { addBibliographySource } from "@/core/commands/bibliographySources.js";
import {
  formatCitationField,
  parseBibliographyInstruction,
  parseCitationInstruction,
} from "@/core/document/bibliographyFormat.js";
import {
  findQualifiedBibliographyRegion,
  refreshBibliographyConvergently,
} from "@/core/document/bibliographyRefresh.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentSections,
  getParagraphText,
  paragraphOffsetToPosition,
  type EditorBibliographySources,
  type EditorParagraphNode,
  type EditorState,
  type EditorTextRun,
} from "@/core/model.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";

const sources: EditorBibliographySources = {
  style: "APA",
  order: ["Riv21", "Web19"],
  items: {
    Riv21: {
      id: "Riv21",
      docxTagHint: "Riv21",
      kind: "book",
      author: "Rivera, Alex; Chen, Mei L.",
      title: "Shared Spaces",
      year: "2021",
      city: "Portland",
      publisher: "Harbor Books",
    },
    Web19: {
      id: "Web19",
      docxTagHint: "Web19",
      kind: "website",
      author: "Okafor, Ada",
      title: "Dockyards of the north",
      year: "2019",
      url: "https://example.org/docks",
      accessed: "2024-May-17",
    },
  },
};

const ctrl = (
  id: string,
  kind: "begin" | "separate" | "end",
): EditorTextRun => ({
  id,
  kind: "fieldChar",
  text: "",
  fieldChar: { kind },
});
const instr = (id: string, raw: string): EditorTextRun => ({
  id,
  kind: "fieldInstruction",
  text: "",
  fieldInstruction: raw,
});
function citationParagraph(
  id: string,
  raw: string,
  result: string,
): EditorParagraphNode {
  const p = createEditorParagraph("");
  p.id = id;
  p.runs = [
    ctrl(`${id}-b`, "begin"),
    instr(`${id}-i`, raw),
    ctrl(`${id}-s`, "separate"),
    { id: `${id}-r`, kind: "text", text: result },
    ctrl(`${id}-e`, "end"),
  ];
  return p;
}
function stateWith(
  paragraphs: EditorParagraphNode[],
  registry: EditorBibliographySources = sources,
): EditorState {
  const document = createEditorDocument(paragraphs);
  return createEditorStateFromDocument({
    ...document,
    bibliographySources: registry,
  });
}
function caretAtEnd(
  state: EditorState,
  paragraph: EditorParagraphNode,
): EditorState {
  const position = paragraphOffsetToPosition(
    paragraph,
    getParagraphText(paragraph).length,
  );
  return { ...state, selection: { anchor: position, focus: position } };
}
function paragraphById(state: EditorState, id: string): EditorParagraphNode {
  const block = getDocumentSections(state.document)[0]!.blocks.find(
    (b) => b.id === id,
  );
  if (block?.type !== "paragraph") throw Error(`Missing paragraph ${id}`);
  return block;
}
function bodyParagraphs(state: EditorState): EditorParagraphNode[] {
  return getDocumentSections(state.document)[0]!
    .blocks as EditorParagraphNode[];
}

describe("citation and bibliography instruction builders", () => {
  it("builds canonical instructions and rejects invalid typed options", () => {
    const citation = buildCitationInstruction({
      tag: "Riv21",
      additionalTags: ["Web19"],
      locale: "pt-BR",
      prefix: 'see "this"',
      suffix: " p. 4",
      page: "45",
      volume: "2",
      suppressAuthor: true,
      suppressYear: true,
      suppressTitle: true,
    })!;
    expect(parseCitationInstruction(citation)).toEqual({
      type: "CITATION",
      tag: "Riv21",
      additionalTags: ["Web19"],
      locale: "pt-BR",
      prefix: 'see "this"',
      suffix: " p. 4",
      page: "45",
      volume: "2",
      suppressAuthor: true,
      suppressYear: true,
      suppressTitle: true,
    });
    expect(buildCitationInstruction({ tag: "Riv21" })).toBe(" CITATION Riv21 ");
    expect(buildCitationInstruction({ tag: "Shared Spaces" })).toBe(
      ' CITATION "Shared Spaces" ',
    );

    for (const invalid of [
      { tag: "" },
      { tag: "Riv21 " },
      { tag: "Riv\n21" },
      { tag: "Riv21", locale: "xx-YY" },
      { tag: "Riv21", page: "" },
      { tag: "Riv21", additionalTags: [""] },
    ]) {
      expect(buildCitationInstruction(invalid as never)).toBeUndefined();
    }

    const bibliography = buildBibliographyInstruction({
      locale: "pt-BR",
      tag: "Riv21",
    })!;
    expect(parseBibliographyInstruction(bibliography)).toEqual({
      locale: "pt-BR",
      tag: "Riv21",
    });
    expect(buildBibliographyInstruction()).toBe(" BIBLIOGRAPHY ");
    expect(buildBibliographyInstruction({ locale: "xx-YY" })).toBeUndefined();
    expect(buildBibliographyInstruction({ tag: " " })).toBeUndefined();
  });
});

describe("CITATION authoring command", () => {
  it("inserts a rendered citation at the caret and updates other citations", () => {
    const p1 = createEditorParagraph("First ");
    const p2 = createEditorParagraph("Second ");
    const base = stateWith([p1, p2], { ...sources, style: "IEEE" });
    const at2 = caretAtEnd(base, p2);
    expect(canInsertCitation(at2)).toBe(true);
    const first = insertCitation(at2, { tag: "Web19" });
    expect(paragraphById(first, p2.id).runs.at(-2)?.text).toBe("[1]");
    const at1 = caretAtEnd(first, paragraphById(first, p1.id));
    const second = insertCitation(at1, { tag: "Riv21", page: "7" });
    expect(paragraphById(second, p1.id).runs.at(-2)?.text).toBe("[1, p. 7]");
    // The earlier insertion is renumbered by document citation order.
    expect(paragraphById(second, p2.id).runs.at(-2)?.text).toBe("[2]");
  });

  it("formats APA switches and fails closed on missing sources or invalid input", () => {
    const p = createEditorParagraph("See ");
    const state = caretAtEnd(stateWith([p]), p);
    const inserted = insertCitation(state, {
      tag: "Riv21",
      page: "45",
      volume: "2",
      prefix: "see ",
      suffix: " for details",
      locale: "en-US",
    });
    expect(paragraphById(inserted, p.id).runs.at(-2)?.text).toBe(
      "(see Rivera & Chen, 2021, 2:45 for details)",
    );
    const before = JSON.stringify(state);
    expect(insertCitation(state, { tag: "Missing" })).toBe(state);
    expect(insertCitation(state, { tag: "Riv21", locale: "xx-YY" })).toBe(
      state,
    );
    expect(JSON.stringify(state)).toBe(before);
    expect(canInsertCitation(stateWithoutSources())).toBe(false);
  });

  it("uses the registry style when formatting citations through the field engine", () => {
    expect(
      formatCitationField(
        { ...sources, style: "Vancouver" },
        parseCitationInstruction(" CITATION Riv21 \\p 4 ")!,
        new Map([["Riv21", 3]]),
      ),
    ).toBe("(3, p. 4)");
  });
});

function stateWithoutSources(): EditorState {
  return createEditorStateFromDocument(
    createEditorDocument([createEditorParagraph("Body")]),
  );
}

describe("BIBLIOGRAPHY field refresh and authoring", () => {
  it("inserts marker paragraphs with formatted entries and updates on demand", () => {
    const body = createEditorParagraph("Body");
    const state = stateWith([body]);
    const atEnd = caretAtEnd(state, body);
    expect(canInsertBibliography(atEnd)).toBe(true);
    const inserted = insertBibliography(atEnd, { locale: "en-US" });
    expect(inserted).not.toBe(atEnd);
    const blocks = bodyParagraphs(inserted);
    expect(blocks).toHaveLength(5);
    expect(blocks[0]!.id).toBe(body.id);
    const region = findQualifiedBibliographyRegion(blocks)!;
    expect(region.settings).toEqual({ locale: "en-US" });
    const entries = blocks.slice(region.start + 1, region.end);
    expect(entries.map(getParagraphText)).toEqual([
      "Okafor, A. (2019). Dockyards of the north. https://example.org/docks",
      "Rivera, A., & Chen, M. L. (2021). Shared Spaces. Portland: Harbor Books.",
    ]);
    expect(entries.every((p) => p.style?.styleId === "Bibliography")).toBe(
      true,
    );
    expect(canUpdateBibliography(inserted)).toBe(true);
    expect(refreshBibliographyConvergently(inserted)).toMatchObject({
      state: inserted,
      status: "unchanged",
    });
    expect(updateBibliography(inserted)).toBe(inserted);

    const added = addBibliographySource(inserted, {
      id: "Case20",
      docxTagHint: "Case20",
      kind: "case",
      author: "Lopez, Mia",
      title: "Harbor ruling",
      year: "2020",
    });
    const updated = updateBibliography(added);
    expect(updated).not.toBe(added);
    const updatedBlocks = bodyParagraphs(updated);
    const updatedRegion = findQualifiedBibliographyRegion(updatedBlocks)!;
    expect(
      updatedBlocks
        .slice(updatedRegion.start + 1, updatedRegion.end)
        .map(getParagraphText),
    ).toHaveLength(3);
    expect(updatedBlocks[0]!.id).toBe(body.id);
  });

  it("lists only cited sources unless the field names a tag", () => {
    const body = citationParagraph(
      "body",
      " CITATION Web19 ",
      "(Okafor, 2019)",
    );
    const state = caretAtEnd(stateWith([body]), body);
    const inserted = insertBibliography(state);
    const blocks = bodyParagraphs(inserted);
    const region = findQualifiedBibliographyRegion(blocks)!;
    expect(
      blocks.slice(region.start + 1, region.end).map(getParagraphText),
    ).toEqual([
      "Okafor, A. (2019). Dockyards of the north. https://example.org/docks",
    ]);

    const p2 = createEditorParagraph("Body");
    const tagged = insertBibliography(caretAtEnd(stateWith([p2]), p2), {
      tag: "Riv21",
    });
    const taggedBlocks = bodyParagraphs(tagged);
    const taggedRegion = findQualifiedBibliographyRegion(taggedBlocks)!;
    expect(
      taggedBlocks
        .slice(taggedRegion.start + 1, taggedRegion.end)
        .map(getParagraphText),
    ).toEqual([
      "Rivera, A., & Chen, M. L. (2021). Shared Spaces. Portland: Harbor Books.",
    ]);
  });

  it("fails closed for unresolved sources, locks, anchors and exhausted passes", () => {
    const body = createEditorParagraph("Body");
    const state = caretAtEnd(stateWith([body]), body);
    expect(insertBibliography(state, { tag: "Missing" })).toBe(state);
    const unknown = caretAtEnd(
      stateWith([createEditorParagraph("Body")], {
        ...sources,
        style: "UnknownStyle",
      }),
      createEditorParagraph("Body"),
    );
    expect(insertBibliography(unknown)).toBe(unknown);

    const begin = createEditorParagraph("");
    begin.runs = [
      ctrl("bb", "begin"),
      instr("bi", " BIBLIOGRAPHY "),
      ctrl("bs", "separate"),
    ];
    const staleEntry = createEditorParagraph("Stale entry");
    staleEntry.style = { styleId: "Bibliography" };
    const end = createEditorParagraph("");
    end.runs = [ctrl("be", "end")];
    const stale = stateWith([body, begin, staleEntry, end]);
    expect(refreshBibliographyConvergently(stale, undefined, 1)).toMatchObject({
      state: stale,
      status: "nonconvergent",
      updatedEntries: 0,
    });
    const converged = refreshBibliographyConvergently(stale);
    expect(converged.status).toBe("updated");
    expect(refreshBibliographyConvergently(converged.state).status).toBe(
      "unchanged",
    );

    const inserted = insertBibliography(state);
    const blocks = bodyParagraphs(inserted);
    const region = findQualifiedBibliographyRegion(blocks)!;
    const lockedBlocks = blocks.map((p, i) =>
      i === region.start
        ? {
            ...p,
            runs: p.runs.map((r, j) =>
              j === 0 && r.kind === "fieldChar"
                ? { ...r, fieldChar: { ...r.fieldChar, fieldLock: true } }
                : r,
            ),
          }
        : p,
    );
    const locked: EditorState = {
      ...inserted,
      document: {
        ...inserted.document,
        sections: getDocumentSections(inserted.document).map((s, i) =>
          i === 0 ? { ...s, blocks: lockedBlocks } : s,
        ),
      },
    };
    expect(canUpdateBibliography(locked)).toBe(false);
    expect(updateBibliography(locked)).toBe(locked);

    // A selection inside a replaced cache entry refuses regeneration.
    const entry = blocks[region.start + 1]!;
    const inEntry = caretAtEnd(inserted, entry);
    expect(updateBibliography(inEntry)).toBe(inEntry);

    // A bookmark spanning the region refuses regeneration.
    const anchored: EditorState = {
      ...inserted,
      document: {
        ...inserted.document,
        bookmarks: {
          order: ["b"],
          items: {
            b: {
              id: "b",
              name: "B",
              start: { paragraphId: blocks[region.start]!.id, offset: 0 },
              end: { paragraphId: entry.id, offset: 0 },
            },
          },
        },
      },
    };
    expect(updateBibliography(anchored)).toBe(anchored);
  });

  it("preserves citation and bibliography results through DOCX reimport", async () => {
    const body = citationParagraph(
      "body",
      " CITATION Riv21 ",
      "(Rivera & Chen, 2021)",
    );
    const state = caretAtEnd(stateWith([body]), body);
    const inserted = insertBibliography(state);
    const exported = await exportEditorDocumentToDocx(inserted.document);
    const reopened = createEditorStateFromDocument(
      await importDocxToEditorDocument(exported),
    );
    const texts = bodyParagraphs(reopened).map(getParagraphText);
    expect(texts).toContain("(Rivera & Chen, 2021)");
    expect(texts).toContain(
      "Rivera, A., & Chen, M. L. (2021). Shared Spaces. Portland: Harbor Books.",
    );
    const reopenedSources = reopened.document.bibliographySources!;
    expect(reopenedSources.order).toEqual(["Riv21", "Web19"]);
  });
});
