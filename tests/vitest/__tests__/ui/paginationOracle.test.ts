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
  markers?: Record<string, { page: number; column: number; x?: number }>;
  numbers?: number[][];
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
  markers: Record<string, { page: number; column: number; x: number }>;
  numbers: number[][];
}> {
  const buffer = await buildDocx(fixtures[name]);
  const document = await importDocxToEditorDocument(
    buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  );
  const layout = projectDocumentLayout(document);
  const edges = layout.pages.map((page): [string | null, string | null] => {
    const tokens = [...page.blocks, ...(page.footnoteBlocks ?? [])]
      .filter((block) => block.blockType === "paragraph")
      .flatMap((block) => (block.layout?.text ?? "").split(/\s+/))
      .filter(Boolean);
    return [tokens[0] ?? null, tokens.at(-1) ?? null];
  });
  const markers: Record<string, { page: number; column: number; x: number }> = {};
  layout.pages.forEach((page) => {
    for (const block of page.blocks) {
      for (const token of (block.layout?.text ?? "").split(/\s+/)) {
        if (/^[A-Z]\d+$/.test(token) && !(token in markers)) {
          const { margins } = page.pageSettings;
          markers[token] = {
            page: page.index + 1,
            column: block.columnIndex ?? 0,
            // Content-left of the page in points (px * 0.75); column offsets excluded.
            x: Math.round((margins.left + margins.gutter) * 0.75),
          };
        }
      }
    }
  });
  const numbers = layout.pages.map((page) =>
    page.blocks.flatMap((block) =>
      (block.layout?.lines ?? []).flatMap((line) =>
        line.lineNumber ? [line.lineNumber.value] : [],
      ),
    ),
  );
  return { pages: layout.pages.length, edges, markers, numbers };
}

describe("pagination oracle (WordCraft recorded observations)", () => {
  for (const name of Object.keys(fixtures)) {
    it(name, async () => {
      const oasis = await oasisPages(name);
      const recorded = expected[name]!;
      if (process.env.ORACLE_PRINT) {
        appendFileSync(
          process.env.ORACLE_PRINT!,
          `ORACLE ${name} wc=${recorded.wordcraftPages} oasis=${oasis.pages} markers=${JSON.stringify(oasis.markers)} ${JSON.stringify(oasis.edges)} vs ${JSON.stringify(recorded.pageEdges)}\n`,
        );
        return;
      }
      const markersMatch = Object.entries(recorded.markers ?? {}).every(
        ([token, where]) =>
          oasis.markers[token]?.page === where.page &&
          oasis.markers[token]?.column === where.column &&
          (!name.startsWith("mirror") ||
            Math.abs((oasis.markers[token]?.x ?? -99) - (where.x ?? 0)) <= 1),
      );
      const numbersMatch =
        !recorded.numbers ||
        JSON.stringify(recorded.numbers) === JSON.stringify(oasis.numbers);
      const matches =
        oasis.pages === recorded.wordcraftPages && markersMatch && numbersMatch;
      if (KNOWN_DIFFERENCES[name]) {
        expect(
          matches,
          `${name} now matches WordCraft; remove it from KNOWN_DIFFERENCES`,
        ).toBe(false);
      } else {
        expect(oasis.pages).toBe(recorded.wordcraftPages);
        if (recorded.numbers) {
          expect(oasis.numbers, `${name}: line numbers per page`).toEqual(
            recorded.numbers,
          );
        }
        for (const [token, where] of Object.entries(recorded.markers ?? {})) {
          expect(
            { page: oasis.markers[token]?.page, column: oasis.markers[token]?.column },
            `${name}: marker ${token}`,
          ).toEqual({ page: where.page, column: where.column });
          if (name.startsWith("mirror")) {
            expect(
              Math.abs((oasis.markers[token]?.x ?? -99) - (where.x ?? 0)),
              `${name}: marker ${token} x (pt)`,
            ).toBeLessThanOrEqual(1);
          }
        }
      }
    });
  }
});
