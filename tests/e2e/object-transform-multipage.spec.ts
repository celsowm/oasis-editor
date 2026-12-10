import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const initialState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-multipage-state.json"),
    "utf8",
  ),
);

/**
 * OT-04 browser evidence for cross-page placement: dragging a floating image
 * past the page boundary moves the object run to the paragraph under the
 * pointer, rebases its offsets and keeps the grabbed point under the cursor.
 * One undo restores both the page and the anchor paragraph.
 *
 * The fixture is the two-object floating document with enough filler
 * paragraphs to paginate onto a second page.
 */
test.describe.configure({ timeout: 180_000 });

// Two full pages plus gaps must fit in the viewport so the cross-page drag is
// a single pointer path instead of an autoscroll exercise (which has its own
// unit coverage).
test.use({ viewport: { width: 1400, height: 2600 } });

type FloatingSnapshot = {
  paragraphId: string;
  paragraphIndex: number;
  zone: string;
  pageIndex: number;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
  rotation?: number;
};

type PageRect = {
  index: number;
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
  // The debug snapshot is only built during hit testing.
  await page.mouse.click(pageRect.x + 40, pageRect.y + 420);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__oasisCanvasDebug?.getLayoutSnapshot()?.pages.length ?? 0,
      ),
    )
    .toBeGreaterThan(1);
}

async function readSnapshot(
  page: Page,
  kind: "image" | "textBox" = "image",
): Promise<{
  floating: FloatingSnapshot;
  pages: PageRect[];
  paragraphs: Array<{
    paragraphId: string;
    pageIndex: number;
    zone: string;
    left: number;
    top: number;
    height: number;
  }>;
}> {
  const snapshot = await page.evaluate((wanted) => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!layout) return null;
    const list =
      wanted === "image" ? layout.floatingImages : layout.floatingTextBoxes;
    const floating = list.find((candidate) => candidate.zone === "main");
    return {
      floating: floating ? { ...floating } : null,
      pages: layout.pages.map((entry) => ({ ...entry })),
      paragraphs: layout.paragraphs.map((entry) => ({
        paragraphId: entry.paragraphId,
        pageIndex: entry.pageIndex,
        zone: entry.zone,
        left: entry.left,
        top: entry.top,
        height: entry.height,
      })),
    };
  }, kind);
  if (!snapshot?.floating) {
    throw new Error(`floating ${kind} not in layout snapshot`);
  }
  return snapshot as {
    floating: FloatingSnapshot;
    pages: PageRect[];
    paragraphs: Array<{
      paragraphId: string;
      pageIndex: number;
      zone: string;
      left: number;
      top: number;
      height: number;
    }>;
  };
}

async function pokeAndRead(page: Page, x: number, y: number): Promise<void> {
  // The debug snapshot is only (re)built during hit testing.
  await page.mouse.click(x, y);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__oasisCanvasDebug?.getLayoutSnapshot()?.pages.length ?? 0,
      ),
    )
    .toBeGreaterThan(1);
}

test("dragging a floating image to the next page reanchors it and undo restores it", async ({
  page,
}) => {
  await gotoEditor(page);
  await pokeAndRead(page, 20, 20);
  const before = await readSnapshot(page);
  expect(before.pages.length).toBeGreaterThan(1);
  expect(before.floating.pageIndex).toBe(0);

  const source = before.pages.find((entry) => entry.index === 0)!;
  const targetPage = before.pages.find((entry) => entry.index === 1)!;
  const start = {
    x: before.floating.left + before.floating.width / 2,
    y: before.floating.top + before.floating.height / 2,
  };
  const dx = 60;
  const dy = targetPage.top - source.top + 160;
  const end = { x: start.x + dx, y: start.y + dy };
  expect(end.y).toBeGreaterThan(targetPage.top + 80);
  expect(end.y).toBeLessThan(targetPage.top + targetPage.height - 80);

  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await pokeAndRead(page, targetPage.left + 40, targetPage.top + 200);
  const after = await readSnapshot(page);

  // The object run moved to a paragraph on the second page and paints there.
  expect(after.floating.pageIndex).toBe(1);
  const anchor = after.paragraphs.find(
    (entry) =>
      entry.paragraphId === after.floating.paragraphId && entry.zone === "main",
  );
  expect(anchor?.pageIndex).toBe(1);
  expect(after.floating.paragraphId).not.toBe(before.floating.paragraphId);

  // The grabbed point stays under the cursor across the reanchor.
  expect(
    Math.abs(after.floating.left + after.floating.width / 2 - end.x),
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(after.floating.top + after.floating.height / 2 - end.y),
  ).toBeLessThanOrEqual(2);

  // One undo restores the original page, anchor paragraph and placement.
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await pokeAndRead(page, targetPage.left + 40, targetPage.top + 200);
  const restored = await readSnapshot(page);
  expect(restored.floating.pageIndex).toBe(0);
  expect(restored.floating.paragraphId).toBe(before.floating.paragraphId);
  expect(
    Math.abs(restored.floating.left - before.floating.left),
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(restored.floating.top - before.floating.top),
  ).toBeLessThanOrEqual(2);
});

test("dragging a floating text box to the next page reanchors it and undo restores it", async ({
  page,
}) => {
  await gotoEditor(page);
  await pokeAndRead(page, 20, 20);
  const before = await readSnapshot(page, "textBox");
  expect(before.floating.pageIndex).toBe(0);

  const source = before.pages.find((entry) => entry.index === 0)!;
  const targetPage = before.pages.find((entry) => entry.index === 1)!;
  const start = {
    x: before.floating.left + before.floating.width / 2,
    y: before.floating.top + before.floating.height / 2,
  };
  const dx = 40;
  const dy = targetPage.top - source.top + 200;
  const end = { x: start.x + dx, y: start.y + dy };
  expect(end.y).toBeGreaterThan(targetPage.top + 80);
  expect(end.y).toBeLessThan(targetPage.top + targetPage.height - 80);

  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await pokeAndRead(page, targetPage.left + 40, targetPage.top + 200);
  const after = await readSnapshot(page, "textBox");

  expect(after.floating.pageIndex).toBe(1);
  const anchor = after.paragraphs.find(
    (entry) =>
      entry.paragraphId === after.floating.paragraphId && entry.zone === "main",
  );
  expect(anchor?.pageIndex).toBe(1);
  expect(after.floating.paragraphId).not.toBe(before.floating.paragraphId);
  expect(
    Math.abs(after.floating.left + after.floating.width / 2 - end.x),
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(after.floating.top + after.floating.height / 2 - end.y),
  ).toBeLessThanOrEqual(2);

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await pokeAndRead(page, targetPage.left + 40, targetPage.top + 200);
  const restored = await readSnapshot(page, "textBox");
  expect(restored.floating.pageIndex).toBe(0);
  expect(restored.floating.paragraphId).toBe(before.floating.paragraphId);
  expect(
    Math.abs(restored.floating.left - before.floating.left),
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(restored.floating.top - before.floating.top),
  ).toBeLessThanOrEqual(2);
});

test("dragging the anchor marker changes the owner paragraph without moving the frame", async ({
  page,
}) => {
  await gotoEditor(page);
  await pokeAndRead(page, 20, 20);
  const before = await readSnapshot(page);

  // Select the image, then grab its anchor marker.
  await page.mouse.click(
    before.floating.left + before.floating.width / 2,
    before.floating.top + before.floating.height / 2,
  );
  const marker = page.locator(".oasis-editor-floating-anchor");
  await expect(marker).toHaveCount(1);
  await expect(marker).toHaveAttribute("data-draggable", "true");
  // A reassignable anchor is a focusable button with an accessible name.
  expect(await marker.evaluate((element) => element.tagName)).toBe("BUTTON");
  await expect(marker).not.toHaveAttribute("aria-hidden", "true");
  expect((await marker.getAttribute("aria-label"))?.length).toBeGreaterThan(0);
  const markerBox = await marker.boundingBox();
  if (!markerBox) throw new Error("anchor marker has no box");

  // Same-page owner change: aim at a paragraph below the object on page 0.
  const candidates = before.paragraphs
    .filter(
      (entry) =>
        entry.zone === "main" &&
        entry.pageIndex === 0 &&
        entry.paragraphId !== before.floating.paragraphId &&
        entry.top > before.floating.top + before.floating.height + 40,
    )
    .sort((a, b) => a.top - b.top);
  const target = candidates[Math.min(3, candidates.length - 1)]!;

  const from = {
    x: markerBox.x + markerBox.width / 2,
    y: markerBox.y + markerBox.height / 2,
  };
  const to = { x: target.left + 120, y: target.top + 6 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(150);

  await pokeAndRead(page, target.left + 200, target.top + 30);
  const after = await readSnapshot(page);
  // The drawing kept its page-space frame but now belongs to the dropped-on
  // paragraph.
  expect(after.floating.paragraphId).toBe(target.paragraphId);
  expect(after.floating.pageIndex).toBe(before.floating.pageIndex);
  expect(
    Math.abs(after.floating.left - before.floating.left),
  ).toBeLessThanOrEqual(2);
  expect(
    Math.abs(after.floating.top - before.floating.top),
  ).toBeLessThanOrEqual(2);

  // One undo restores the original owner and keeps the frame in place.
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(150);
  await pokeAndRead(page, target.left + 200, target.top + 30);
  const restored = await readSnapshot(page);
  expect(restored.floating.paragraphId).toBe(before.floating.paragraphId);
  expect(
    Math.abs(restored.floating.top - before.floating.top),
  ).toBeLessThanOrEqual(2);
});
