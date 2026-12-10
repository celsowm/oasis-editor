import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const initialState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-table-cell-state.json"),
    "utf8",
  ),
);

/**
 * OT-02/OT-04 browser evidence for table-cell anchors: a floating image whose
 * owner paragraph lives in a table cell paints and selects like any main-story
 * object, the anchor marker sits on the cell paragraph's line, and a same-page
 * drag translates the frame by the pointer delta without moving the run out
 * of the cell. One undo restores the placement.
 */
test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1400, height: 2600 } });

type CellImage = {
  paragraphId: string;
  zone: string;
  pageIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
  inCell: boolean;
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
    .poll(() => cellImage(page).then((entry) => entry !== null))
    .toBe(true);
}

async function cellImage(page: Page): Promise<CellImage | null> {
  return page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!layout) return null;
    const entry = layout.floatingImages.find(
      (candidate) => candidate.paragraphId === "paragraph:cell-image",
    );
    if (!entry) return null;
    const segment = layout.paragraphs.find(
      (candidate) =>
        candidate.paragraphId === entry.paragraphId &&
        candidate.pageIndex === entry.pageIndex,
    );
    return {
      paragraphId: entry.paragraphId,
      zone: entry.zone,
      pageIndex: entry.pageIndex,
      left: entry.left,
      top: entry.top,
      width: entry.width,
      height: entry.height,
      inCell: Boolean(segment?.tableCell),
    };
  });
}

async function poke(page: Page, x: number, y: number): Promise<void> {
  await page.mouse.click(x, y);
  await page.waitForTimeout(120);
}

test("selecting a cell-anchored image targets its painted frame and cell anchor", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await cellImage(page);
  if (!before) throw new Error("cell image not in layout snapshot");
  expect(before.inCell).toBe(true);
  expect(before.zone).toBe("main");

  const center = {
    x: before.left + before.width / 2,
    y: before.top + before.height / 2,
  };
  await page.mouse.click(center.x, center.y);
  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  await expect(overlay).toBeVisible();
  const box = await overlay.boundingBox();
  if (!box) throw new Error("selection overlay has no box");
  expect(Math.abs(box.x - before.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y - before.top)).toBeLessThanOrEqual(2);

  // The anchor marker sits on the owning cell paragraph's line.
  const marker = page.locator(".oasis-editor-floating-anchor");
  await expect(marker).toHaveCount(1);
  const markerBox = await marker.boundingBox();
  if (!markerBox) throw new Error("anchor marker has no box");
  const cellTop = await page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    const segment = layout?.paragraphs.find(
      (candidate) =>
        candidate.paragraphId === "paragraph:cell-image" &&
        candidate.pageIndex === 0,
    );
    return segment ? segment.top : null;
  });
  if (cellTop === null) throw new Error("cell paragraph not in snapshot");
  expect(
    Math.abs(markerBox.y + markerBox.height / 2 - (cellTop + 8)),
  ).toBeLessThanOrEqual(16);
});

test("dragging a cell-anchored image translates it without leaving the cell", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await cellImage(page);
  if (!before) throw new Error("cell image not in layout snapshot");

  const center = {
    x: before.left + before.width / 2,
    y: before.top + before.height / 2,
  };
  await page.mouse.click(center.x, center.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  await page.waitForTimeout(500);

  const dx = 30;
  const dy = 24;
  await page.keyboard.down("Alt");
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + dx, center.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await poke(page, center.x + 300, center.y + 300);
  const after = await cellImage(page);
  if (!after) throw new Error("cell image missing after drag");
  expect(after.paragraphId).toBe(before.paragraphId);
  expect(after.inCell).toBe(true);
  expect(Math.abs(after.left - (before.left + dx))).toBeLessThanOrEqual(2);
  expect(Math.abs(after.top - (before.top + dy))).toBeLessThanOrEqual(2);

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await poke(page, center.x + 300, center.y + 300);
  const restored = await cellImage(page);
  if (!restored) throw new Error("cell image missing after undo");
  expect(Math.abs(restored.left - before.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.top - before.top)).toBeLessThanOrEqual(2);
});
