import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
// @ts-expect-error plain ESM fixture module shared with the oracle runner
import { buildDocx, fixtures } from "../../../../scripts/wordcraft-oracle/pagination/fixtures.mjs";

interface Recorded {
  wordcraftPages: number;
  pageEdges: Array<[string | null, string | null]>;
}

const expected = JSON.parse(
  readFileSync(
    resolve(process.cwd(), "scripts/wordcraft-oracle/expected-pagination.json"),
    "utf8",
  ),
) as Record<string, Recorded>;

/**
 * Scenarios where Oasis currently differs from WordCraft. Every entry must say
 * why; the test fails when a listed scenario starts matching (remove it) and
 * when an unlisted one diverges (a regression).
 */
const KNOWN_DIFFERENCES: Record<string, string> = {
  footnote_taller_than_remaining_space:
    "P1: footnotes are reserved whole on the reference page and never continue",
  footnote_taller_than_page:
    "P1: footnotes are reserved whole on the reference page and never continue",
  line_grid_snaps_lines:
    "P5: the section line grid does not change the page count in Oasis",
  no_line_grid_control:
    "differs-by-design: automatic line height is font-metric dependent (WordCraft fits 21 lines, Oasis 22)",
  keep_next_chain_taller_than_page:
    "P6: a keep-with-next chain taller than a page; WordCraft breaks early (page 1 ends at C4), Oasis fills to C11; Word fills the page, so neither is chased until verified",
};

async function oasisPages(name: string): Promise<{
  pages: number;
  edges: Array<[string | null, string | null]>;
}> {
  const buffer = await buildDocx(fixtures[name]);
  const document = await importDocxToEditorDocument(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  );
  const layout = projectDocumentLayout(document);
  const edges = layout.pages.map((page): [string | null, string | null] => {
    const tokens = page.blocks
      .filter((block) => block.blockType === "paragraph")
      .flatMap((block) => (block.layout?.text ?? "").split(/\s+/))
      .filter(Boolean);
    return [tokens[0] ?? null, tokens.at(-1) ?? null];
  });
  return { pages: layout.pages.length, edges };
}

describe("pagination oracle (WordCraft recorded observations)", () => {
  for (const name of Object.keys(fixtures)) {
    it(name, async () => {
      const oasis = await oasisPages(name);
      const recorded = expected[name]!;
      if (process.env.ORACLE_PRINT) {
        appendFileSync(
          process.env.ORACLE_PRINT!,
          `ORACLE ${name} wc=${recorded.wordcraftPages} oasis=${oasis.pages} ${JSON.stringify(oasis.edges)} vs ${JSON.stringify(recorded.pageEdges)}\n`,
        );
        return;
      }
      const matches = oasis.pages === recorded.wordcraftPages;
      if (KNOWN_DIFFERENCES[name]) {
        expect(
          matches,
          `${name} now matches WordCraft; remove it from KNOWN_DIFFERENCES`,
        ).toBe(false);
      } else {
        expect(oasis.pages).toBe(recorded.wordcraftPages);
      }
    });
  }
});
