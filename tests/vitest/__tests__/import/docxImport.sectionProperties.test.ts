import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { exportEditorDocumentToDocx } from "@/export/docx/exportEditorDocumentToDocx.js";
import { getDocumentSections } from "@/core/model.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

const PG_SZ = `<w:pgSz w:w="12240" w:h="15840"/>`;
const PG_MAR = `<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>`;

/** Build a single-section DOCX whose sectPr carries the given extra markup. */
async function importSingleSectionSectionPr(
  sectPrExtra: string,
  bodyContent = `<w:p><w:r><w:t>Body</w:t></w:r></w:p>`,
) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>${bodyContent}<w:sectPr>${sectPrExtra}${PG_SZ}${PG_MAR}</w:sectPr></w:body>
</w:document>`,
  );
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

/**
 * Build a two-section DOCX where the first section ends with a sectPr nested
 * inside the last paragraph's `w:pPr` (the way Word writes intermediate breaks),
 * and the second section ends with the body-direct sectPr. `w:type` describes
 * how its own section starts, so it goes on the second section's sectPr.
 */
async function importTwoSectionDocx(
  secondSectPrExtra: string,
  firstSectionPageBreak = false,
) {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Section one</w:t></w:r>${firstSectionPageBreak ? `<w:r><w:br w:type="page"/></w:r>` : ""}</w:p>
    <w:p>
      <w:pPr>
        <w:sectPr>${PG_SZ}${PG_MAR}</w:sectPr>
      </w:pPr>
    </w:p>
    <w:p><w:r><w:t>Section two</w:t></w:r></w:p>
    <w:sectPr>${secondSectPrExtra}${PG_SZ}${PG_MAR}</w:sectPr>
  </w:body>
</w:document>`,
  );
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

async function reexportDocumentXml(
  document: Awaited<ReturnType<typeof importDocxToEditorDocument>>,
) {
  const zip = await JSZip.loadAsync(await exportEditorDocumentToDocx(document));
  return (await zip.file("word/document.xml")?.async("string")) ?? "";
}

describe("DOCX section break type (w:type)", () => {
  it("maps a section's own w:type onto that section", async () => {
    const document = await importTwoSectionDocx(`<w:type w:val="continuous"/>`);
    const sections = getDocumentSections(document);
    expect(sections).toHaveLength(2);
    expect(sections[0]!.breakType).toBeUndefined();
    expect(sections[1]!.breakType).toBe("continuous");
  });

  it("preserves evenPage / oddPage / nextColumn break types", async () => {
    for (const value of ["evenPage", "oddPage", "nextColumn"] as const) {
      const document = await importTwoSectionDocx(
        `<w:type w:val="${value}"/>`,
      );
      const sections = getDocumentSections(document);
      expect(sections[1]!.breakType).toBe(value);
    }
  });

  it("round-trips w:type back onto the same section's sectPr", async () => {
    const document = await importTwoSectionDocx(`<w:type w:val="continuous"/>`);
    const xml = await reexportDocumentXml(document);
    const firstSectPr = xml.match(/<w:sectPr[^>]*>[\s\S]*?<\/w:sectPr>/)?.[0];
    expect(firstSectPr).toBeDefined();
    expect(firstSectPr).not.toMatch(/<w:type\b/);
    const lastSectPr = xml.match(/.*(<w:sectPr[^>]*>[\s\S]*?<\/w:sectPr>)/)?.[1];
    expect(lastSectPr).toBeDefined();
    expect(lastSectPr).toMatch(/<w:type w:val="continuous"\/>/);
  });

  it("renders a continuous section on the same page as the previous one", async () => {
    const document = await importTwoSectionDocx(`<w:type w:val="continuous"/>`);
    const layout = projectDocumentLayout(document);
    expect(layout.pages.length).toBe(1);
  });

  it("starts a nextPage section on a fresh page", async () => {
    const document = await importTwoSectionDocx(`<w:type w:val="nextPage"/>`);
    const sections = getDocumentSections(document);
    expect(sections[1]!.breakType).toBe("nextPage");
    const layout = projectDocumentLayout(document);
    expect(layout.pages.length).toBe(2);
  });

  // WordCraft oracle at bc0e51ee measured nextPage=2, evenPage=2, oddPage=3,
  // continuous=1 pages for these fixtures (scripts/ooxml/wordcraft-oracle.mjs).
  it("starts an evenPage section on an even-numbered page", async () => {
    const document = await importTwoSectionDocx(`<w:type w:val="evenPage"/>`);
    const layout = projectDocumentLayout(document);
    expect(layout.pages.map((page) => page.index)).toEqual([0, 1]);
    expect(layout.pages[1]!.sectionIndex).toBe(1);
  });

  it("starts an oddPage section on an odd-numbered page with a filler page", async () => {
    const document = await importTwoSectionDocx(`<w:type w:val="oddPage"/>`);
    const layout = projectDocumentLayout(document);
    expect(layout.pages.map((page) => page.index)).toEqual([0, 1, 2]);
    expect(layout.pages[1]!.blocks).toHaveLength(0);
    expect(layout.pages[1]!.sectionIndex).toBe(0);
    expect(layout.pages[2]!.sectionIndex).toBe(1);
  });

  it("inserts a filler page when evenPage follows a two-page first section", async () => {
    const document = await importTwoSectionDocx(
      `<w:type w:val="evenPage"/>`,
      true,
    );
    const layout = projectDocumentLayout(document);
    expect(layout.pages.length).toBe(4);
    expect(layout.pages[2]!.blocks).toHaveLength(0);
    expect(layout.pages[3]!.sectionIndex).toBe(1);
  });

  it("keeps nextColumn equivalent to nextPage in a single-column document", async () => {
    const document = await importTwoSectionDocx(`<w:type w:val="nextColumn"/>`);
    expect(projectDocumentLayout(document).pages.length).toBe(2);
  });
});

describe("DOCX page numbering (w:pgNumType)", () => {
  it("parses start, format, chapter style and separator", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:pgNumType w:start="5" w:fmt="upperRoman" w:chapStyle="Heading1" w:chapSep="hyphen"/>`,
    );
    const section = getDocumentSections(document)[0]!;
    expect(section.pageNumbering).toEqual({
      start: 5,
      format: "upperRoman",
      chapterStyle: "Heading1",
      chapterSeparator: "hyphen",
    });
  });

  it("round-trips w:pgNumType attributes", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:pgNumType w:start="3" w:fmt="lowerLetter"/>`,
    );
    const xml = await reexportDocumentXml(document);
    expect(xml).toMatch(/<w:pgNumType w:start="3" w:fmt="lowerLetter"\/>/);
  });

  it("omits w:pgNumType when absent", async () => {
    const document = await importSingleSectionSectionPr(``);
    const section = getDocumentSections(document)[0]!;
    expect(section.pageNumbering).toBeUndefined();
  });
});

describe("DOCX section vertical alignment (w:vAlign)", () => {
  it("parses non-default vertical alignment", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:vAlign w:val="center"/>`,
    );
    const section = getDocumentSections(document)[0]!;
    expect(section.verticalAlignment).toBe("center");
  });

  it("round-trips w:vAlign", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:vAlign w:val="bottom"/>`,
    );
    const xml = await reexportDocumentXml(document);
    expect(xml).toMatch(/<w:vAlign w:val="bottom"\/>/);
  });

  it("omits w:vAlign for the default (top)", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:vAlign w:val="top"/>`,
    );
    const section = getDocumentSections(document)[0]!;
    expect(section.verticalAlignment).toBeUndefined();
  });
});

describe("DOCX section bidi (w:bidi)", () => {
  it("parses an on/off bidi element", async () => {
    const document = await importSingleSectionSectionPr(`<w:bidi/>`);
    const section = getDocumentSections(document)[0]!;
    expect(section.bidi).toBe(true);
  });

  it("treats w:bidi w:val='0' as off", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:bidi w:val="0"/>`,
    );
    const section = getDocumentSections(document)[0]!;
    expect(section.bidi).toBeFalsy();
  });

  it("round-trips w:bidi", async () => {
    const document = await importSingleSectionSectionPr(`<w:bidi/>`);
    const xml = await reexportDocumentXml(document);
    expect(xml).toMatch(/<w:bidi\/>/);
  });
});

describe("DOCX paragraph-scoped sectPr (intermediate section breaks)", () => {
  it("splits the body into multiple sections via pPr/sectPr", async () => {
    const document = await importTwoSectionDocx(``);
    const sections = getDocumentSections(document);
    expect(sections).toHaveLength(2);
    expect(sections[0]!.blocks).toHaveLength(2);
    expect(sections[1]!.blocks).toHaveLength(1);
  });

  it("preserves all section properties together in a multi-section doc", async () => {
    const document = await importTwoSectionDocx(
      `<w:type w:val="continuous"/><w:pgNumType w:start="10"/>`,
    );
    const sections = getDocumentSections(document);
    expect(sections[1]!.breakType).toBe("continuous");
    expect(sections[1]!.pageNumbering).toEqual({ start: 10 });
    const xml = await reexportDocumentXml(document);
    const lastSectPr = xml.match(/.*(<w:sectPr[^>]*>[\s\S]*?<\/w:sectPr>)/)?.[1];
    expect(lastSectPr).toMatch(/<w:type w:val="continuous"\/>/);
    expect(lastSectPr).toMatch(/<w:pgNumType w:start="10"\/>/);
  });
});
describe("DOCX section endnote placement (w:endnotePr/w:pos)", () => {
  it("parses sectEnd and round-trips it", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:endnotePr><w:pos w:val="sectEnd"/></w:endnotePr>`,
    );
    expect(getDocumentSections(document)[0]!.endnotePosition).toBe("sectEnd");
    const xml = await reexportDocumentXml(document);
    expect(xml).toMatch(
      /<w:endnotePr><w:pos w:val="sectEnd"\/><\/w:endnotePr>/,
    );
  });

  it("treats docEnd and absence as the default", async () => {
    const document = await importSingleSectionSectionPr(
      `<w:endnotePr><w:pos w:val="docEnd"/></w:endnotePr>`,
    );
    expect(getDocumentSections(document)[0]!.endnotePosition).toBeUndefined();
  });
});

describe("DOCX page margins (w:pgMar)", () => {
  async function importMargins(pgMar: string) {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Body</w:t></w:r></w:p><w:sectPr>${PG_SZ}${pgMar}</w:sectPr></w:body>
</w:document>`,
    );
    return importDocxToEditorDocument(
      await zip.generateAsync({ type: "arraybuffer" }),
    );
  }

  it("keeps margins at the exact twip instead of whole pixels", async () => {
    // 3 cm / 2.5 cm / 1.25 cm, the usual Brazilian petition layout.
    const document = await importMargins(
      `<w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/>`,
    );
    const margins = getDocumentSections(document)[0]!.pageSettings.margins;
    expect(margins.left).toBeCloseTo(113.4, 4);
    expect(margins.right).toBeCloseTo(113.4, 4);
    expect(margins.top).toBeCloseTo(94.4667, 4);
    expect(margins.header).toBeCloseTo(47.2, 4);
  });

  it("round-trips odd margins without drifting", async () => {
    const document = await importMargins(
      `<w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/>`,
    );
    const exported = await exportEditorDocumentToDocx(document);
    const xml = await (await JSZip.loadAsync(exported))
      .file("word/document.xml")!
      .async("string");
    expect(xml).toMatch(/w:left="1701"/);
    expect(xml).toMatch(/w:top="1417"/);
  });
});
