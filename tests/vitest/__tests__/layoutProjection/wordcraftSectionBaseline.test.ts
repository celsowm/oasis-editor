import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import baseline from "../../../fixtures/wordcraft-section-baselines.json";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const PG_SZ = `<w:pgSz w:w="12240" w:h="15840"/>`;
const PG_MAR = `<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>`;
const sect = (type: string, extra = "", cols = ""): string =>
  `<w:sectPr><w:type w:val="${type}"/>${extra}${PG_SZ}${PG_MAR}${cols}</w:sectPr>`;

async function importFixture(type: string, extra = "", cols = "") {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="${W}"><w:body><w:p><w:pPr>${sect(type, "", cols)}</w:pPr><w:r><w:t>First section</w:t></w:r></w:p><w:p><w:r><w:t>Second section</w:t></w:r></w:p>${sect(type, extra, cols)}</w:body></w:document>`,
  );
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

const cases = [
  ["break-nextPage", "nextPage", "", ""],
  ["break-continuous", "continuous", "", ""],
  ["break-evenPage", "evenPage", "", ""],
  ["break-oddPage", "oddPage", "", ""],
  ["restart-page-number", "nextPage", '<w:pgNumType w:start="1"/>', ""],
  ["break-nextColumn", "nextColumn", "", ""],
  [
    "break-nextColumn-multicolumn",
    "nextColumn",
    "",
    '<w:cols w:num="2" w:space="708"/>',
  ],
] as const;

describe("section pagination matches WordCraft-measured baselines (OX-031)", () => {
  it("records the pinned WordCraft oracle provenance", () => {
    expect(baseline.oracle.name).toBe("WordCraft");
    expect(baseline.oracle.version).toBe("0.18.1");
    expect(baseline.oracle.commit).toMatch(/^[0-9a-f]{40}$/);
  });

  it("matches the WordCraft oddPage baseline with its filler page", async () => {
    const expected = baseline.fixtures["break-oddPage"];
    const document = await importFixture("oddPage");
    const layout = projectDocumentLayout(document);
    expect(layout.pages.length).toBe(expected.pages);
    expect(layout.pages.map((page) => page.sectionIndex)).toEqual([0, 0, 1]);
    expect(layout.pages[1]!.blocks).toHaveLength(0);
  });

  it.each(cases)(
    "%s has the measured page count and section boundaries",
    async (name, type, extra, cols) => {
      const expected = baseline.fixtures[name as keyof typeof baseline.fixtures];
      const document = await importFixture(type, extra, cols);
      const layout = projectDocumentLayout(document);
      expect(layout.pages.length).toBe(expected.pages);
      const sections = layout.pages.map((page) => page.sectionIndex);
      // Oasis labels even/odd filler pages with the previous section; WordCraft
      // reports which section's properties the page inherits, which is the same
      // value after normalising the filler's -1 sentinel to 0.
      expect(sections).toEqual(
        expected.sectionIndices.map((index) => Math.max(0, index)),
      );
      // Coarse text-presence check: WordCraft's exact line tops are recorded
      // in the baseline fixture but Oasis blocks are paragraph-level, so only
      // presence on each measured page is compared here.
      const hasText = layout.pages.some((page) => page.blocks.length > 0);
      expect(hasText).toBe(expected.lineTops.some((top) => top !== null));
    },
  );

  it("matches WordCraft's nextColumn placement for a multi-column section", async () => {
    // WordCraft 0.18.1 places a nextColumn section break on a new page even
    // when the section has two columns; in-page column flow is driven by hard
    // w:br type="column" markers, not by section breaks. Pin that measured
    // behavior so a future change cannot silently contradict the oracle.
    const expected = baseline.fixtures["break-nextColumn-multicolumn"];
    const document = await importFixture(
      "nextColumn",
      "",
      '<w:cols w:num="2" w:space="708"/>',
    );
    const layout = projectDocumentLayout(document);
    expect(layout.pages.length).toBe(expected.pages);
    expect(layout.pages.map((page) => page.sectionIndex)).toEqual([0, 1]);
    // The second section is not folded into a free column of the first page.
    expect(layout.pages[0]!.blocks.some((block) =>
      (block.layout?.text ?? "").includes("Second section"),
    )).toBe(false);
    expect(layout.pages[1]!.blocks.some((block) =>
      (block.layout?.text ?? "").includes("Second section"),
    )).toBe(true);
  });
});
