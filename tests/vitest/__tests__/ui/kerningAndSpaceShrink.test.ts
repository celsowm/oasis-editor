import { describe, expect, it } from "vitest";
import { createEditorParagraph } from "@/core/editorState.js";
import type { EditorParagraphNode, EditorTextStyle } from "@/core/model.js";
import { composeMeasuredParagraphLines } from "@/ui/textMeasurement.js";
import { buildParagraphFragments } from "@/ui/textMeasurement/tokenizer.js";
import { measureKerningAdjustment } from "@/ui/textMeasurement/characterWidth.js";

// Times New Roman 12 pt (16 px), the body text of a typical Brazilian petition.
const TIMES: EditorTextStyle = { fontFamily: "Times New Roman", fontSize: 16 };
// 425.2 pt: an A4 page with 3 cm side margins.
const A4_TEXT_WIDTH_PX = (425.2 * 4) / 3;

function paragraph(
  runs: Array<[string, EditorTextStyle?]>,
  align?: "justify",
): EditorParagraphNode {
  const base = createEditorParagraph(runs.map(([text]) => text).join(""));
  const template = base.runs[0]!;
  return {
    ...base,
    ...(align ? { style: { ...(base.style ?? {}), align } } : {}),
    runs: runs.map(([text, styles], index) => ({
      ...template,
      id: `${template.id}-${index}`,
      text,
      styles: { ...TIMES, ...(styles ?? {}) },
    })),
  };
}

function lineTexts(
  node: EditorParagraphNode,
  options: { justifySpaceShrink?: boolean } = {},
): string[] {
  const text = node.runs.map((run) => run.text).join("");
  return composeMeasuredParagraphLines({
    paragraph: node,
    fragments: buildParagraphFragments(node),
    contentWidth: A4_TEXT_WIDTH_PX,
    ...options,
  }).map((line) => text.slice(line.startOffset, line.endOffset));
}

describe("pair kerning (w:kern)", () => {
  it("kerns a pair only when the run's size meets the threshold", () => {
    const kerned = { ...TIMES, kerningThreshold: 1 };
    expect(measureKerningAdjustment("V", ".", kerned, 16)).toBeLessThan(0);
    expect(measureKerningAdjustment("A", "V", kerned, 16)).toBeLessThan(0);
    expect(measureKerningAdjustment("V", ".", TIMES, 16)).toBe(0);
    expect(
      measureKerningAdjustment("V", ".", { ...TIMES, kerningThreshold: 14 }, 16),
    ).toBe(0);
    // `w:kern="0"` is Word's "no kerning".
    expect(
      measureKerningAdjustment("V", ".", { ...TIMES, kerningThreshold: 0 }, 16),
    ).toBe(0);
  });

  it("fits a line Word fits once kerning tightens it", () => {
    const runs = (kern?: number): Array<[string, EditorTextStyle?]> => {
      const k = kern === undefined ? {} : { kerningThreshold: kern };
      return [
        ["nos autos da ação em epígrafe, ajuizada por ", k],
        ["#autores", { ...k, bold: true }],
        [", vem, tempestivamente, perante V. Exa., apresentar", k],
      ];
    };
    // Unkerned, "V." no longer fits: Word (and WordCraft) kern this document.
    expect(lineTexts(paragraph(runs()))[0]).toMatch(/perante $/);
    expect(lineTexts(paragraph(runs(1)))[0]).toMatch(/perante V\.\s?$/);
  });
});

describe("justified space shrinking (compatibility mode 15)", () => {
  const text =
    "portabilidade sob responsabilidade bancária, requer-se o reconhecimento da ilegitimidade passiva do Estado";

  it("fits one more word on a justified line by shrinking its spaces", () => {
    const node = paragraph([[text, { kerningThreshold: 1 }]], "justify");
    expect(lineTexts(node)[0]).toMatch(/reconhecimento da $/);
    expect(lineTexts(node, { justifySpaceShrink: true })[0]).toMatch(
      /da ilegitimidade $/,
    );
  });

  it("keeps the shrunk line inside the margins", () => {
    const node = paragraph([[text, { kerningThreshold: 1 }]], "justify");
    const [first] = composeMeasuredParagraphLines({
      paragraph: node,
      fragments: buildParagraphFragments(node),
      contentWidth: A4_TEXT_WIDTH_PX,
      justifySpaceShrink: true,
    });
    const lastContent = text.indexOf(" passiva");
    const edge = first!.slots.find((slot) => slot.offset === lastContent)!;
    expect(edge.left).toBeLessThanOrEqual(A4_TEXT_WIDTH_PX + 0.01);
  });

  it("does not shrink left-aligned paragraphs or lines with tabs", () => {
    const left = paragraph([[text, { kerningThreshold: 1 }]]);
    expect(lineTexts(left, { justifySpaceShrink: true })[0]).toMatch(
      /reconhecimento da $/,
    );
    const tabbed = paragraph(
      [[`a\t${text}`, { kerningThreshold: 1 }]],
      "justify",
    );
    expect(lineTexts(tabbed, { justifySpaceShrink: true })[0]).not.toMatch(
      /ilegitimidade $/,
    );
  });
});
