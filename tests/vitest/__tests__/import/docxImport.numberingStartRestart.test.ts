import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import {
  buildListLabels,
  getDocumentParagraphs,
  type EditorDocument,
} from "@/core/model.js";

const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

function level(
  ilvl: number,
  options: {
    start?: number;
    format?: string;
    text: string;
    restartAfter?: number;
    legal?: boolean;
  },
): string {
  return (
    `<w:lvl w:ilvl="${ilvl}">` +
    (options.start !== undefined
      ? `<w:start w:val="${options.start}"/>`
      : "") +
    `<w:numFmt w:val="${options.format ?? "decimal"}"/>` +
    (options.restartAfter !== undefined
      ? `<w:lvlRestart w:val="${options.restartAfter}"/>`
      : "") +
    `<w:lvlText w:val="${options.text}"/>` +
    (options.legal ? "<w:isLgl/>" : "") +
    "</w:lvl>"
  );
}

async function importNumbering(options: {
  abstractLevels: string;
  nums: string;
  items: Array<{ num: number; level?: number }>;
}): Promise<EditorDocument> {
  const zip = new JSZip();
  zip.file(
    "word/numbering.xml",
    `<w:numbering xmlns:w="${WORD}">
      <w:abstractNum w:abstractNumId="0">${options.abstractLevels}</w:abstractNum>
      ${options.nums}
    </w:numbering>`,
  );
  const body = options.items
    .map(
      ({ num, level: ilvl = 0 }) =>
        `<w:p><w:pPr><w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${num}"/></w:numPr></w:pPr><w:r><w:t>x</w:t></w:r></w:p>`,
    )
    .join("");
  zip.file(
    "word/document.xml",
    `<w:document xmlns:w="${WORD}"><w:body>${body}</w:body></w:document>`,
  );
  return importDocxToEditorDocument(
    await zip.generateAsync({ type: "arraybuffer" }),
  );
}

function labels(document: EditorDocument): string[] {
  const map = buildListLabels(document, "en-US");
  return getDocumentParagraphs(document).map(
    (paragraph) => map.get(paragraph.id) ?? "",
  );
}

describe("DOCX numbering start and restart semantics", () => {
  it("counts a list-defined level with its abstract start until an explicit startOverride", async () => {
    const abstractLevels = level(0, {
      start: 5,
      format: "decimal",
      text: "%1.",
    });
    const nums = `
      <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
      <w:num w:numId="2"><w:abstractNumId w:val="0"/>
        <w:lvlOverride w:ilvl="0">
          <w:lvl w:ilvl="0"><w:start w:val="3"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%1."/></w:lvl>
        </w:lvlOverride>
      </w:num>`;
    const interleaved = [1, 2, 2, 1, 2].map((num) => ({ num }));
    const secondFirst = [2, 2, 1, 2].map((num) => ({ num }));

    const document = await importNumbering({
      abstractLevels,
      nums,
      items: interleaved,
    });
    expect(labels(document)).toEqual(["5.", "F.", "G.", "8.", "I."]);

    const firstUse = await importNumbering({
      abstractLevels,
      nums,
      items: secondFirst,
    });
    expect(labels(firstUse)).toEqual(["E.", "F.", "7.", "H."]);
  });

  it("uses a startOverride beside a level without w:start", async () => {
    const document = await importNumbering({
      abstractLevels: level(0, {
        start: 5,
        format: "decimal",
        text: "%1.",
      }),
      nums: `
        <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
        <w:num w:numId="2"><w:abstractNumId w:val="0"/>
          <w:lvlOverride w:ilvl="0">
            <w:startOverride w:val="7"/>
            <w:lvl w:ilvl="0"><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%1."/></w:lvl>
          </w:lvlOverride>
        </w:num>`,
      items: [{ num: 2 }, { num: 2 }],
    });
    expect(labels(document)).toEqual(["G.", "H."]);
  });

  it("restarts at the level's own start when startOverride and a level start coexist", async () => {
    const document = await importNumbering({
      abstractLevels: level(0, {
        start: 5,
        format: "decimal",
        text: "%1.",
      }),
      nums: `
        <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
        <w:num w:numId="2"><w:abstractNumId w:val="0"/>
          <w:lvlOverride w:ilvl="0">
            <w:startOverride w:val="1"/>
            <w:lvl w:ilvl="0"><w:start w:val="3"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%1."/></w:lvl>
          </w:lvlOverride>
        </w:num>`,
      items: [1, 2, 2, 1, 2].map((num) => ({ num })),
    });
    expect(labels(document)).toEqual(["5.", "C.", "D.", "5.", "F."]);
  });

  it("restarts deeper levels at the restarting list's level start", async () => {
    const abstractLevels =
      level(0, { start: 1, format: "decimal", text: "%1." }) +
      level(1, { start: 5, format: "upperLetter", text: "%2)" });
    const ownLevel = `
      <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
      <w:num w:numId="2"><w:abstractNumId w:val="0"/>
        <w:lvlOverride w:ilvl="1">
          <w:lvl w:ilvl="1"><w:start w:val="3"/><w:numFmt w:val="upperLetter"/><w:lvlText w:val="%2)"/></w:lvl>
        </w:lvlOverride>
      </w:num>`;
    const overrideStart = `
      <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
      <w:num w:numId="2"><w:abstractNumId w:val="0"/>
        <w:lvlOverride w:ilvl="1"><w:startOverride w:val="7"/></w:lvlOverride>
      </w:num>`;

    const nested = [
      [2, 0],
      [2, 1],
      [2, 1],
      [2, 0],
      [2, 1],
    ].map(([num, level]) => ({ num: num!, level }));
    const deepFirst = [
      [2, 1],
      [2, 1],
      [2, 0],
      [2, 1],
    ].map(([num, level]) => ({ num: num!, level }));

    expect(
      labels(
        await importNumbering({ abstractLevels, nums: ownLevel, items: nested }),
      ),
    ).toEqual(["1.", "C)", "D)", "2.", "C)"]);
    expect(
      labels(
        await importNumbering({
          abstractLevels,
          nums: ownLevel,
          items: deepFirst,
        }),
      ),
    ).toEqual(["E)", "F)", "2.", "C)"]);
    expect(
      labels(
        await importNumbering({
          abstractLevels,
          nums: overrideStart,
          items: nested,
        }),
      ),
    ).toEqual(["1.", "G)", "H)", "2.", "G)"]);
  });

  it("applies a startOverride only to its own level of a shared abstract list", async () => {
    const abstractLevels = [0, 1, 2, 3, 4]
      .map((index) =>
        level(index, {
          start: 1,
          format: "decimal",
          text: Array.from({ length: index + 1 }, (_, k) => `%${k + 1}`).join(
            ".",
          ) + ".",
        }),
      )
      .join("");
    const deepOverrides = Array.from(
      { length: 9 },
      (_, index) =>
        `<w:lvlOverride w:ilvl="${index}"><w:startOverride w:val="1"/></w:lvlOverride>`,
    ).join("");
    const fixedNums = `
      <w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
      <w:num w:numId="2"><w:abstractNumId w:val="0"/>${deepOverrides}</w:num>`;
    const items = [
      [1, 0],
      [1, 0],
      [1, 1],
      [1, 2],
      [1, 3],
      [2, 4],
      [2, 4],
      [1, 0],
      [1, 1],
    ].map(([num, level]) => ({ num: num!, level }));

    const document = await importNumbering({
      abstractLevels,
      nums: fixedNums,
      items,
    });
    expect(labels(document)).toEqual([
      "1.",
      "2.",
      "2.1.",
      "2.1.1.",
      "2.1.1.1.",
      "2.1.1.1.1.",
      "2.1.1.1.2.",
      "3.",
      "3.1.",
    ]);
  });

  it("restarts each deeper level only after its configured restart level", async () => {
    const abstractLevels =
      level(0, { start: 1, format: "decimal", text: "%1." }) +
      level(1, {
        start: 1,
        format: "decimal",
        text: "%1.%2.",
        restartAfter: 0,
      }) +
      level(2, {
        start: 1,
        format: "decimal",
        text: "(%3)",
        restartAfter: 1,
      });
    const nums = `<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>`;
    const items = [0, 1, 2, 1, 2, 0, 1, 2].map((level) => ({ num: 1, level }));
    const document = await importNumbering({
      abstractLevels,
      nums,
      items,
    });
    expect(labels(document)).toEqual([
      "1.",
      "1.1.",
      "(1)",
      "1.2.",
      "(2)",
      "2.",
      "2.3.",
      "(1)",
    ]);
  });
});
