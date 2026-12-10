import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const initialState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-header-state.json"),
    "utf8",
  ),
);

/**
 * OT-02 browser evidence for repeated instances: an image anchored in the
 * default header paints once per page with the same object identity. Clicking
 * a page-1 occurrence must place the selection overlay on that occurrence, not
 * on the first page, and dragging it must move every painted instance (one
 * underlying object, one undo entry).
 */
test.describe.configure({ timeout: 180_000 });

// The fixture paginates onto six pages; fit the first three in the viewport so
// the test can click a non-first occurrence without scrolling.
test.use({ viewport: { width: 1400, height: 3800 } });

type Occurrence = {
  paragraphId: string;
  zone: string;
  pageIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

async function gotoEditor(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.addInitScript((state: unknown) => {
    (
      window as unknown as { __oasisEditorTestProps?: unknown }
    ).__oasisEditorTestProps = {
      document: {
        initialState: state,
        persistenceEnabled: false,
      },
    };
  }, initialState);
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageRect) throw new Error("canvas editor page not found");
  await page.mouse.click(pageRect.x + 40, pageRect.y + 420);
  await expect
    .poll(() => headerOccurrences(page).then((list) => list.length))
    .toBeGreaterThan(1);
}

async function poke(page: Page, x: number, y: number): Promise<void> {
  // The debug snapshot is only rebuilt during hit testing.
  await page.mouse.click(x, y);
  await page.waitForTimeout(80);
}

async function headerOccurrences(page: Page): Promise<Occurrence[]> {
  return page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!layout) return [];
    return layout.floatingImages
      .filter((candidate) => candidate.zone === "header")
      .map((candidate) => ({
        paragraphId: candidate.paragraphId,
        zone: candidate.zone,
        pageIndex: candidate.pageIndex,
        left: candidate.left,
        top: candidate.top,
        width: candidate.width,
        height: candidate.height,
      }));
  });
}

test("selecting a repeated header image targets the clicked page instance", async ({
  page,
}) => {
  await gotoEditor(page);
  const occurrences = await headerOccurrences(page);
  expect(occurrences.length).toBeGreaterThan(1);
  expect(new Set(occurrences.map((entry) => entry.paragraphId)).size).toBe(1);
  expect(new Set(occurrences.map((entry) => entry.pageIndex)).size).toBe(
    occurrences.length,
  );

  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  const second = occurrences.find((entry) => entry.pageIndex === 1)!;
  // A single click on a header object only enters the header story; once the
  // zone switch settles, a click on the painted instance selects the image.
  await page.mouse.dblclick(
    second.left + second.width / 2,
    second.top + second.height / 2,
  );
  await page.waitForTimeout(500);
  await page.mouse.click(
    second.left + second.width / 2,
    second.top + second.height / 2,
  );
  await expect(overlay).toBeVisible();
  const box = await overlay.boundingBox();
  if (!box) throw new Error("selection overlay has no box");
  expect(Math.abs(box.x - second.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y - second.top)).toBeLessThanOrEqual(2);
});

test("dragging one repeated instance moves every page occurrence in one undo step", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await headerOccurrences(page);
  const selected = before.find((entry) => entry.pageIndex === 1)!;
  const center = {
    x: selected.left + selected.width / 2,
    y: selected.top + selected.height / 2,
  };

  // Enter the header story, then select the page-2 occurrence.
  await page.mouse.dblclick(center.x, center.y);
  await page.waitForTimeout(500);
  await page.mouse.click(center.x, center.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  // Let the click streak expire so the drag press is a plain pointerdown.
  await page.waitForTimeout(500);

  const dx = 24;
  const dy = 16;
  await page.keyboard.down("Alt");
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + dx, center.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  // Poke a blank body point so the snapshot rebuilds after the gesture.
  const pageTwo = await page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    const entry = layout?.pages.find((candidate) => candidate.index === 1);
    return entry ? { ...entry } : null;
  });
  if (!pageTwo) throw new Error("page 2 not in layout snapshot");
  await poke(page, pageTwo.left + 40, pageTwo.top + 500);
  const moved = await headerOccurrences(page);
  expect(moved.length).toBe(before.length);
  for (const occurrence of moved) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(
      Math.abs(occurrence.left - (original.left + dx)),
    ).toBeLessThanOrEqual(2);
    expect(Math.abs(occurrence.top - (original.top + dy))).toBeLessThanOrEqual(
      2,
    );
  }

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await poke(page, pageTwo.left + 40, pageTwo.top + 500);
  const restored = await headerOccurrences(page);
  for (const occurrence of restored) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(Math.abs(occurrence.left - original.left)).toBeLessThanOrEqual(2);
    expect(Math.abs(occurrence.top - original.top)).toBeLessThanOrEqual(2);
  }
});
