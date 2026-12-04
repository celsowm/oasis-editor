import { describe, expect, it } from "vitest";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";
import type { EditorLayoutPage } from "@/core/model.js";
import {
  buildDocx,
  fixtures,
  // @ts-expect-error plain ESM fixture module shared with the oracle runner
} from "../../../../scripts/wordcraft-oracle/pagination/fixtures.mjs";

async function layoutFixture(name: string) {
  const buffer = await buildDocx(fixtures[name]);
  const document = await importDocxToEditorDocument(
    buffer.buffer.slice(
      buffer.byteOffset,
      buffer.byteOffset + buffer.byteLength,
    ),
  );
  return projectDocumentLayout(document);
}

function noteTokens(page: EditorLayoutPage): string[] {
  return (page.footnoteBlocks ?? [])
    .flatMap((block) => (block.layout?.text ?? "").split(/\s+/))
    .filter(Boolean);
}

describe("footnote continuation across pages", () => {
  it("splits a note taller than a page at a line boundary without losing text", async () => {
    const layout = await layoutFixture("footnote_taller_than_page");
    const all = layout.pages.flatMap(noteTokens);
    expect(all).toEqual(Array.from({ length: 30 }, (_, i) => `N${i + 1}`));
    const withNotes = layout.pages.filter((page) => noteTokens(page).length);
    expect(withNotes.length).toBeGreaterThan(1);
  });

  it("keeps the first note line on the reference page and flags the continuation", async () => {
    const layout = await layoutFixture("footnote_taller_than_page");
    const first = layout.pages[0]!;
    expect(noteTokens(first)[0]).toBe("N1");
    expect(first.footnoteContinuesOnNextPage).toBe(true);
    expect(first.footnoteContinuedFromPrevious).toBeUndefined();
    const second = layout.pages[1]!;
    expect(second.footnoteContinuedFromPrevious).toBe(true);
    expect(noteTokens(second)[0]).toBe(
      `N${noteTokens(first).length + 1}`,
    );
  });

  it("keeps the owning note id on continuation pages so painting and caret resolve it", async () => {
    const layout = await layoutFixture("footnote_taller_than_page");
    const first = layout.pages[0]!;
    const second = layout.pages[1]!;
    expect(first.footnoteReferenceIds).toHaveLength(1);
    expect(second.footnoteReferenceIds).toEqual(first.footnoteReferenceIds);
    for (const block of second.footnoteBlocks ?? []) {
      expect(block.blockId.startsWith(`${first.footnoteReferenceIds![0]}:`)).toBe(
        true,
      );
      expect(block.layout?.startOffset ?? 0).toBeGreaterThan(0);
    }
  });

  it("splits a note that only overflows the space left on its page", async () => {
    const layout = await layoutFixture("footnote_taller_than_remaining_space");
    const all = layout.pages.flatMap(noteTokens);
    expect(all).toEqual(Array.from({ length: 8 }, (_, i) => `N${i + 1}`));
    expect(layout.pages[0]!.footnoteContinuesOnNextPage).toBe(true);
  });

  it("never lets a page's note area push past the page bottom", async () => {
    const layout = await layoutFixture("footnote_taller_than_page");
    for (const page of layout.pages) {
      if (!page.footnoteBlocks?.length) continue;
      const bottom = page.pageSettings.height - page.pageSettings.margins.bottom;
      const used = page.footnoteBlocks.reduce(
        (sum, block) => sum + block.estimatedHeight,
        0,
      );
      expect((page.footnoteTop ?? 0) + used).toBeLessThanOrEqual(
        bottom + 1,
      );
    }
  });

  it("is deterministic: laying the same document out twice agrees", async () => {
    const first = await layoutFixture("footnote_taller_than_page");
    const second = await layoutFixture("footnote_taller_than_page");
    expect(second.pages.map(noteTokens)).toEqual(first.pages.map(noteTokens));
  });
});
