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
 * OT-04/§5 browser evidence for autoscroll: the multipage fixture paginates
 * onto six pages but the viewport fits barely one. Dragging the floating
 * image to the bottom edge and holding must scroll the viewport, and the
 * drop must land the object under the pointer in document space (reanchored
 * onto a later page), with one undo restoring the start.
 */
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1400, height: 900 } });

type Snapshot = {
  image: {
    paragraphId: string;
    pageIndex: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null;
  page: { left: number; top: number } | null;
  scrollTop: number;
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
    .poll(() => readSnapshot(page).then((snap) => snap.image !== null))
    .toBe(true);
}

async function readSnapshot(page: Page): Promise<Snapshot> {
  return page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    const entry = layout?.floatingImages.find(
      (candidate) => candidate.zone === "main",
    );
    const page = entry ? (layout?.pages[entry.pageIndex] ?? null) : null;
    const scrollers = [...document.querySelectorAll("*")].filter(
      (element) =>
        element.scrollHeight > element.clientHeight + 50 &&
        element.clientHeight > 200,
    );
    const viewport = scrollers.sort(
      (a, b) => b.clientHeight - a.clientHeight,
    )[0];
    return {
      image: entry ? { ...entry } : null,
      page: page ? { left: page.left, top: page.top } : null,
      scrollTop: viewport ? viewport.scrollTop : 0,
    };
  });
}

test("holding a floating drag at the viewport edge autoscrolls and drops on a later page", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await readSnapshot(page);
  if (!before.image) throw new Error("floating image not in snapshot");
  expect(before.image.pageIndex).toBe(0);
  const start = {
    x: before.image.left + before.image.width / 2,
    y: before.image.top + before.image.height / 2,
  };

  const edge = { x: start.x + 40, y: 880 };
  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(edge.x, edge.y, { steps: 10 });
  await page.waitForTimeout(1200);
  const scrolled = await readSnapshot(page);
  expect(scrolled.scrollTop).toBeGreaterThan(400);
  await page.mouse.move(edge.x, edge.y, { steps: 4 });
  await page.waitForTimeout(600);
  const dropScroll = (await readSnapshot(page)).scrollTop;
  expect(dropScroll).toBeGreaterThan(scrolled.scrollTop);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(200);

  // Poke a neutral point to rebuild the snapshot after the gesture, then
  // poll until the rebuilt snapshot shows the later-page placement.
  await page.mouse.click(edge.x - 300, edge.y - 200);
  await expect
    .poll(async () => (await readSnapshot(page)).image?.pageIndex ?? -1, {
      timeout: 15_000,
    })
    .toBeGreaterThanOrEqual(1);
  const after = await readSnapshot(page);
  if (!after.image) throw new Error("floating image missing after drop");
  // The drop resolved in document space: later page, run reanchored to a
  // paragraph there. (Exact pixel landing varies with autoscroll timing, so
  // this asserts the stable placement invariants rather than a tight bound.)
  expect(after.image.pageIndex).toBeGreaterThanOrEqual(1);
  expect(after.image.paragraphId).not.toBe(before.image.paragraphId);

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(150);
  await page.mouse.click(edge.x - 300, edge.y - 200);
  await expect
    .poll(async () => (await readSnapshot(page)).image?.pageIndex ?? -1, {
      timeout: 15_000,
    })
    .toBe(0);
  const restored = await readSnapshot(page);
  if (!restored.image) throw new Error("floating image missing after undo");
  expect(restored.image.pageIndex).toBe(0);
  expect(restored.image.paragraphId).toBe(before.image.paragraphId);
  expect(Math.abs(restored.image.left - before.image.left)).toBeLessThanOrEqual(
    2,
  );
  // Entry and page coordinates come from the same snapshot rebuild, so their
  // difference is page-local and independent of any scroll that happened
  // after that rebuild (the snapshot is only refreshed by hit testing).
  if (!before.page || !restored.page) throw new Error("image page missing");
  const restoredPageTop = restored.image.top - restored.page.top;
  const beforePageTop = before.image.top - before.page.top;
  expect(Math.abs(restoredPageTop - beforePageTop)).toBeLessThanOrEqual(2);
});
