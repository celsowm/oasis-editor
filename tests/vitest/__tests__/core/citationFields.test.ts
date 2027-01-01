import { describe, expect, it } from "vitest";
import {
  compileFieldInstruction,
  evaluateFieldInstruction,
} from "@/core/document/fieldEvaluation.js";
import {
  formatBibliography,
  formatCitationField,
  parseBibliographyInstruction,
  parseCitationInstruction,
} from "@/core/document/bibliographyFormat.js";
import {
  createEditorDocument,
  createEditorParagraph,
  createEditorStateFromDocument,
} from "@/core/editorState.js";
import {
  getDocumentSections,
  type EditorBibliographySources,
  type EditorParagraphNode,
  type EditorSdtBlockWrapper,
  type EditorState,
  type EditorTextRun,
} from "@/core/model.js";
import { refreshBodyFieldCaches } from "@/layoutProjection/bodyFieldCacheRefresh.js";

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
function fieldParagraph(
  id: string,
  raw: string,
  result = "old",
  wrappers?: EditorSdtBlockWrapper[],
): EditorParagraphNode {
  const p = createEditorParagraph("");
  p.id = id;
  const runs: EditorTextRun[] = [
    ctrl(`${id}-b`, "begin"),
    instr(`${id}-i`, raw),
    ctrl(`${id}-s`, "separate"),
    { id: `${id}-r`, kind: "text", text: result },
    ctrl(`${id}-e`, "end"),
  ];
  if (wrappers) {
    p.runs = runs.map((run) => ({ ...run, sdtWrappers: wrappers }));
  } else p.runs = runs;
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

function paragraph(state: EditorState, index = 0): EditorParagraphNode {
  return getDocumentSections(state.document)[0]!.blocks[
    index
  ] as EditorParagraphNode;
}

describe("CITATION field grammar and evaluation", () => {
  it("parses supported switches and fails closed on unsupported syntax", () => {
    expect(
      parseCitationInstruction(
        ' CITATION Riv21 \\l 1033 \\f "see " \\s " for details" \\p 45 \\v 2 \\n \\y \\t \\m Web19 ',
      ),
    ).toEqual({
      type: "CITATION",
      tag: "Riv21",
      additionalTags: ["Web19"],
      locale: "en-US",
      prefix: "see ",
      suffix: " for details",
      page: "45",
      volume: "2",
      suppressAuthor: true,
      suppressYear: true,
      suppressTitle: true,
    });
    expect(parseCitationInstruction(" CITATION Riv21 ")).toEqual({
      type: "CITATION",
      tag: "Riv21",
      additionalTags: [],
    });
    for (const raw of [
      " CITATION ",
      " CITATION Riv21 \\q ",
      " CITATION Riv21 \\n \\n ",
      " CITATION Riv21 \\l 9999 ",
      " CITATION Riv21 \\p 4 5 ",
      ' CITATION Riv21 \\p "line\nbreak" ',
      " BIBLIOGRAPHY Riv21 ",
    ]) {
      expect(parseCitationInstruction(raw)).toBeUndefined();
    }
  });

  it("formats author-date and numeric citations with switches", () => {
    expect(
      formatCitationField(
        sources,
        parseCitationInstruction(" CITATION Riv21 ")!!,
      ),
    ).toBe("(Rivera & Chen, 2021)");
    expect(
      formatCitationField(
        sources,
        parseCitationInstruction(
          ' CITATION Riv21 \\p 45 \\v 2 \\f "see " \\s " for details" ',
        )!!,
      ),
    ).toBe("(see Rivera & Chen, 2021, 2:45 for details)");
    expect(
      formatCitationField(
        sources,
        parseCitationInstruction(" CITATION Riv21 \\n ")!!,
      ),
    ).toBe("(2021)");
    expect(
      formatCitationField(
        sources,
        parseCitationInstruction(" CITATION Riv21 \\y ")!!,
      ),
    ).toBe("(Rivera & Chen)");
    expect(
      formatCitationField(
        sources,
        parseCitationInstruction(" CITATION Riv21 \\m Web19 ")!!,
      ),
    ).toBe("(Rivera & Chen, 2021; Okafor, 2019)");
    expect(
      formatCitationField(
        sources,
        parseCitationInstruction(" CITATION Riv21 \\l 1033 ")!!,
      ),
    ).toBe("(Rivera & Chen, 2021)");
    expect(
      formatCitationField(
        { ...sources, style: "MLA" },
        parseCitationInstruction(" CITATION Riv21 \\p 45 ")!!,
      ),
    ).toBe("(Rivera and Chen 45)");
    expect(
      formatCitationField(
        { ...sources, style: "Chicago" },
        parseCitationInstruction(" CITATION Riv21 \\p 45 ")!!,
      ),
    ).toBe("(Rivera and Chen 2021, 45)");
    expect(
      formatCitationField(
        { ...sources, style: "IEEE" },
        parseCitationInstruction(" CITATION Web19 ")!!,
        new Map([
          ["Riv21", 1],
          ["Web19", 2],
        ]),
      ),
    ).toBe("[2]");
    expect(
      formatCitationField(
        { ...sources, style: "IEEE" },
        parseCitationInstruction(" CITATION Riv21 \\m Web19 \\p 45 ")!!,
        new Map([
          ["Riv21", 1],
          ["Web19", 2],
        ]),
      ),
    ).toBe("[1, 2, p. 45]");
    expect(
      formatCitationField(
        { ...sources, style: "Vancouver" },
        parseCitationInstruction(" CITATION Riv21 ")!!,
        new Map([["Riv21", 1]]),
      ),
    ).toBe("(1)");
  });

  it("preserves cached results for unknown styles and missing sources", () => {
    expect(
      formatCitationField(
        { ...sources, style: "UnknownStyle" },
        parseCitationInstruction(" CITATION Riv21 ")!!,
      ),
    ).toBeUndefined();
    expect(
      formatCitationField(
        sources,
        parseCitationInstruction(" CITATION Missing ")!!,
      ),
    ).toBeUndefined();
  });

  it("evaluates through the scalar field engine with dependencies and formatting", () => {
    expect(compileFieldInstruction(" CITATION Riv21 \\l 1033 ")).toMatchObject({
      type: "CITATION",
      tag: "Riv21",
      locale: "en-US",
    });
    const context = { bibliographySources: sources };
    expect(
      evaluateFieldInstruction(" CITATION Riv21 \\l 1033 ", context, "(old)"),
    ).toEqual({
      status: "resolved",
      text: "(Rivera & Chen, 2021)",
      dependencies: [{ kind: "bibliography-source", tag: "Riv21" }],
    });
    expect(
      evaluateFieldInstruction(" CITATION Riv21 \\* Upper ", context, "(old)"),
    ).toMatchObject({ status: "resolved", text: "(RIVERA & CHEN, 2021)" });
    expect(
      evaluateFieldInstruction(" CITATION Missing ", context, "(old)"),
    ).toMatchObject({
      status: "preserved",
      reason: "unresolved",
      text: "(old)",
    });
    expect(
      evaluateFieldInstruction(" CITATION Riv21 ", {}, "(old)"),
    ).toMatchObject({
      status: "preserved",
      reason: "unresolved",
      text: "(old)",
    });
  });

  it("refreshes citation fields and refreshes fields inside citation content controls", () => {
    const citationWrapper: EditorSdtBlockWrapper = {
      groupId: "sdt-citation",
      sdtPr: { subtype: { kind: "citation" } },
    };
    const otherWrapper: EditorSdtBlockWrapper = {
      groupId: "sdt-other",
      sdtPr: { subtype: { kind: "richText" } },
    };
    const initial = stateWith([
      fieldParagraph("p1", " CITATION Riv21 \\l 1033 "),
      fieldParagraph("p2", " CITATION Riv21 \\p 9 ", "stale", [
        citationWrapper,
      ]),
      fieldParagraph("p3", " CITATION Riv21 ", "stale", [otherWrapper]),
      fieldParagraph("p4", " CITATION Web19 \\n ", "(Okafor, 2019)"),
    ]);
    const result = refreshBodyFieldCaches(initial);
    expect(result.status).toBe("updated");
    expect(paragraph(result.state, 0).runs[3]!.text).toBe(
      "(Rivera & Chen, 2021)",
    );
    expect(paragraph(result.state, 1).runs[3]!.text).toBe(
      "(Rivera & Chen, 2021, p. 9)",
    );
    expect(paragraph(result.state, 1).runs[3]!.sdtWrappers).toEqual([
      citationWrapper,
    ]);
    // A field inside an unrelated content control is not rewritten.
    expect(paragraph(result.state, 2).runs[3]!.text).toBe("stale");
    expect(paragraph(result.state, 3).runs[3]!.text).toBe("(2019)");
    expect(refreshBodyFieldCaches(result.state).status).toBe("unchanged");
  });

  it("numbers numeric citation styles by document citation order", () => {
    const registry = { ...sources, style: "IEEE" };
    const initial = stateWith(
      [
        fieldParagraph("p1", " CITATION Web19 ", "[0]"),
        fieldParagraph("p2", " CITATION Riv21 ", "[0]"),
        fieldParagraph("p3", " CITATION Web19 ", "[0]"),
      ],
      registry,
    );
    const result = refreshBodyFieldCaches(initial);
    expect(result.status).toBe("updated");
    expect([
      paragraph(result.state, 0).runs[3]!.text,
      paragraph(result.state, 1).runs[3]!.text,
      paragraph(result.state, 2).runs[3]!.text,
    ]).toEqual(["[1]", "[2]", "[1]"]);
  });
});

describe("BIBLIOGRAPHY field formatting", () => {
  it("parses supported switches and fails closed on unknown switches", () => {
    expect(
      parseBibliographyInstruction(" BIBLIOGRAPHY \\l 1033 \\m Riv21 "),
    ).toEqual({ locale: "en-US", tag: "Riv21" });
    expect(parseBibliographyInstruction(" BIBLIOGRAPHY ")).toEqual({});
    expect(
      parseBibliographyInstruction(" BIBLIOGRAPHY \\f 1033 "),
    ).toBeUndefined();
    expect(
      parseBibliographyInstruction(" BIBLIOGRAPHY \\l 9999 "),
    ).toBeUndefined();
  });

  it("formats entries in common styles and filters by citation or tag", () => {
    expect(formatBibliography(sources)).toMatchObject({
      style: "apa",
      entries: [
        { tag: "Web19", text: expect.stringContaining("Okafor, A.") },
        {
          tag: "Riv21",
          text: expect.stringContaining("Rivera, A., & Chen, M. L."),
        },
      ],
    });
    const apa = formatBibliography(sources)!;
    expect(apa.entries[0]!.text).toBe(
      "Okafor, A. (2019). Dockyards of the north. https://example.org/docks",
    );
    expect(apa.entries[1]!.text).toBe(
      "Rivera, A., & Chen, M. L. (2021). Shared Spaces. Portland: Harbor Books.",
    );

    const mla = formatBibliography({ ...sources, style: "MLA" })!;
    expect(mla.entries[1]!.text).toBe(
      "Rivera, Alex, and Mei L. Chen. Shared Spaces. Portland: Harbor Books, 2021.",
    );
    const harvard = formatBibliography({ ...sources, style: "Harvard" })!;
    expect(harvard.entries[1]!.text).toBe(
      "Rivera, A. and Chen, M. L. (2021). Shared Spaces. Portland: Harbor Books.",
    );
    const ieee = formatBibliography({ ...sources, style: "IEEE" })!;
    expect(ieee.entries[0]!.text).toBe(
      "[1] A. Rivera and M. L. Chen, Shared Spaces. Portland: Harbor Books, 2021.",
    );
    expect(ieee.entries[1]!.text).toContain(
      '[2] A. Okafor, "Dockyards of the north," 2019.',
    );
    expect(ieee.entries[1]!.text).toContain(
      "[Online]. Available: https://example.org/docks.",
    );
    const vancouver = formatBibliography({ ...sources, style: "Vancouver" })!;
    expect(vancouver.entries[0]!.text).toBe(
      "1. Rivera A, Chen ML. Shared Spaces. Portland: Harbor Books; 2021.",
    );

    const cited = formatBibliography(sources, { citedTags: ["Web19"] })!;
    expect(cited.entries).toEqual([
      {
        id: "Web19",
        tag: "Web19",
        text: "Okafor, A. (2019). Dockyards of the north. https://example.org/docks",
      },
    ]);
    expect(formatBibliography(sources, { tag: "Riv21" })!.entries).toHaveLength(
      1,
    );
    expect(formatBibliography(sources, { tag: "Missing" })).toBeUndefined();
    expect(
      formatBibliography({ ...sources, style: "UnknownStyle" }),
    ).toBeUndefined();
  });
});
