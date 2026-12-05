import { describe, expect, it } from "vitest";
import { buildProofingSnapshot } from "@/core/proofing/index.js";
import { createEditorDocument } from "@/core/editorState.js";
import {
  DEFAULT_EDITOR_PAGE_SETTINGS,
  type EditorBlockNode,
  type EditorDocument,
  type EditorNamedStyle,
  type EditorParagraphNode,
  type EditorSection,
  type EditorTextRun,
  type EditorTextStyle,
} from "@/core/model.js";

function run(id: string, text: string, styles?: EditorTextStyle): EditorTextRun {
  return { id, kind: "text", text, ...(styles ? { styles } : {}) };
}

function para(
  id: string,
  runs: EditorTextRun[],
  extra?: Partial<EditorParagraphNode>,
): EditorParagraphNode {
  return { id, type: "paragraph", runs, ...extra };
}

function table(id: string, cellParagraphs: EditorParagraphNode[]): EditorBlockNode {
  return {
    id,
    type: "table",
    rows: [
      {
        id: `${id}-row`,
        cells: [{ id: `${id}-cell`, blocks: cellParagraphs }],
      },
    ],
  };
}

function section(id: string, blocks: EditorBlockNode[], extra?: Partial<EditorSection>): EditorSection {
  return {
    id,
    blocks,
    pageSettings: DEFAULT_EDITOR_PAGE_SETTINGS,
    ...extra,
  };
}

function docWith(
  sections: EditorSection[],
  options: {
    id?: string;
    styles?: Record<string, EditorNamedStyle>;
    footnotes?: EditorDocument["footnotes"];
    endnotes?: EditorDocument["endnotes"];
  } = {},
): EditorDocument {
  const document = createEditorDocument([], undefined, sections, options.styles);
  return {
    ...document,
    id: options.id ?? "doc-1",
    ...(options.footnotes ? { footnotes: options.footnotes } : {}),
    ...(options.endnotes ? { endnotes: options.endnotes } : {}),
  };
}

describe("buildProofingSnapshot", () => {
  it("walks headers, body (incl. tables), footers, notes per section in document order", () => {
    const document = docWith(
      [
        section("s1", [para("b1", [run("r1", "corpo")]), table("t1", [para("cell1", [run("rc", "célula")])])], {
          header: [para("h1", [run("rh", "cabeçalho")])],
          firstPageHeader: [para("fh1", [run("rfh", "primeiro")])],
          evenPageHeader: [para("eh1", [run("reh", "par")])],
          footer: [para("f1", [run("rf", "rodapé")])],
          firstPageFooter: [para("ff1", [run("rff", "rodapé primeiro")])],
          evenPageFooter: [para("ef1", [run("ref", "rodapé par")])],
        }),
        section("s2", [para("b2", [run("r2", "seção dois")])]),
      ],
      {
        footnotes: { items: { fn1: { id: "fn1", blocks: [para("note1", [run("rn", "nota")])] } } },
        endnotes: { items: { en1: { id: "en1", blocks: [para("end1", [run("re", "fim")])] } } },
      },
    );

    const snapshot = buildProofingSnapshot(document, { fallbackLanguage: "pt-BR" });
    expect(snapshot.map((entry) => entry.key)).toEqual([
      "h1", "fh1", "eh1", "b1", "cell1", "f1", "ff1", "ef1", "b2", "note1", "end1",
    ]);
    expect(snapshot.map((entry) => entry.zone)).toEqual([
      "header", "header", "header", "main", "main", "footer", "footer", "footer", "main", "footnote", "endnote",
    ]);
    expect(snapshot.map((entry) => entry.sectionIndex)).toEqual([
      0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0,
    ]);
    expect(snapshot.every((entry) => entry.projection.fallbackLanguage === "pt-BR")).toBe(true);
  });

  it("resolves effective language and noProof through named styles, with explicit false overriding", () => {
    const styles: Record<string, EditorNamedStyle> = {
      NoProofPT: {
        id: "NoProofPT",
        name: "Sem verificação PT",
        type: "paragraph",
        textStyle: { language: { value: "pt-BR" }, noProof: true },
      },
      CharEN: {
        id: "CharEN",
        name: "Character EN",
        type: "character",
        textStyle: { language: { value: "en-US" } },
      },
    };
    const document = docWith(
      [
        section("s1", [
          // Inherited from the paragraph named style.
          para("p1", [run("r1", "Olá")], { style: { styleId: "NoProofPT" } }),
          // Explicit run-level false overrides the inherited noProof=true.
          para("p2", [run("r2", "Hello", { noProof: false, language: { value: "en-US" } })], {
            style: { styleId: "NoProofPT" },
          }),
          // Character style language applies when the paragraph style has none.
          para("p3", [run("r3", "world", { styleId: "CharEN" })]),
          // Direct run language wins over everything.
          para("p4", [run("r4", "mundo", { language: { value: "es-ES" } })], {
            style: { styleId: "NoProofPT" },
          }),
        ]),
      ],
      { styles },
    );

    const snapshot = buildProofingSnapshot(document, { fallbackLanguage: "pt-BR" });
    const byKey = new Map(snapshot.map((entry) => [entry.key, entry]));

    expect(byKey.get("p1")?.projection.runs[0]).toMatchObject({
      text: "Olá", language: "pt-BR", noProof: true, hidden: false, kind: "text",
    });
    expect(byKey.get("p2")?.projection.runs[0]).toMatchObject({
      text: "Hello", language: "en-US", noProof: false,
    });
    expect(byKey.get("p3")?.projection.runs[0]).toMatchObject({
      language: "en-US", noProof: false,
    });
    expect(byKey.get("p4")?.projection.runs[0]).toMatchObject({
      // Direct run language beats the named style; noProof is still inherited.
      language: "es-ES", noProof: true,
    });
  });

  it("treats hidden/webHidden/specVanish as hidden", () => {
    const document = docWith([
      section("s1", [
        para("p1", [run("r1", "a", { hidden: true })]),
        para("p2", [run("r2", "b", { webHidden: true })]),
        para("p3", [run("r3", "c", { specVanish: true })]),
        para("p4", [run("r4", "d")]),
      ]),
    ]);
    const snapshot = buildProofingSnapshot(document, { fallbackLanguage: "pt-BR" });
    const hidden = snapshot.map((entry) => Boolean(entry.projection.runs[0]?.hidden));
    expect(hidden).toEqual([true, true, true, false]);
  });

  it("detects list participation directly and via paragraph style", () => {
    const styles: Record<string, EditorNamedStyle> = {
      ListStyle: {
        id: "ListStyle",
        name: "List",
        type: "paragraph",
        paragraphStyle: { list: { kind: "bullet", level: 0 } },
      },
    };
    const document = docWith(
      [
        section("s1", [
          para("p1", [run("r1", "item")], { list: { kind: "ordered", level: 0 } }),
          para("p2", [run("r2", "estilo")], { style: { styleId: "ListStyle" } }),
          para("p3", [run("r3", "texto")]),
        ]),
      ],
      { styles },
    );
    const snapshot = buildProofingSnapshot(document, { fallbackLanguage: "pt-BR" });
    expect(snapshot.map((entry) => entry.listItem)).toEqual([true, true, false]);
  });

  it("defaults the fallback language to null when not provided", () => {
    const document = docWith([section("s1", [para("p1", [run("r1", "texto")])])]);
    const snapshot = buildProofingSnapshot(document);
    expect(snapshot[0]?.projection.fallbackLanguage).toBeNull();
  });
});
