import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const initialState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-state.json"),
    "utf8",
  ),
);

/**
 * OT-06 browser evidence for touch: one code path serves mouse/pen/touch, but
 * a finger drag on the page means "scroll", so touch on a floating image is
 * select-only — a tap selects it (overlay + object selection), and a touch
 * drag starting on it must not translate the object.
 */
test.describe.configure({ timeout: 180_000 });

type FloatingSnapshot = {
  paragraphId: string;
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
  await page.touchscreen.tap(pageRect.x + 40, pageRect.y + 420);
  await expect
    .poll(() => readImage(page).then((entry) => entry !== null))
    .toBe(true);
}

async function readImage(page: Page): Promise<FloatingSnapshot | null> {
  return page.evaluate(() => {
    const entry = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "main");
    return entry ? { ...entry } : null;
  });
}

test("tapping a floating image selects it on touch", async ({ page }) => {
  await gotoEditor(page);
  const before = await readImage(page);
  if (!before) throw new Error("floating image not in layout snapshot");

  await page.touchscreen.tap(
    before.left + before.width / 2,
    before.top + before.height / 2,
  );
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  const selection = await page.evaluate(() =>
    window.__oasisCanvasDebug?.getSelection(),
  );
  if (!selection) throw new Error("no selection snapshot recorded");
  expect(selection.anchor.paragraphId).toBe(before.paragraphId);
  expect(selection.focus.paragraphId).toBe(before.paragraphId);
  expect(selection.focus.offset - selection.anchor.offset).toBe(1);
});

test("a touch drag on a floating image does not translate it", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await readImage(page);
  if (!before) throw new Error("floating image not in layout snapshot");
  const start = {
    x: before.left + before.width / 2,
    y: before.top + before.height / 2,
  };
  await page.touchscreen.tap(start.x, start.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();

  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: start.x, y: start.y, id: 1 }],
  });
  for (let step = 1; step <= 5; step += 1) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: start.x + step * 8, y: start.y + step * 6, id: 1 }],
    });
  }
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(200);

  // Rebuild the snapshot with a neutral tap, then compare frames: touch is
  // select-only, so the object must not have followed the finger.
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageRect) throw new Error("canvas editor page not found");
  await page.touchscreen.tap(pageRect.x + 40, pageRect.y + 420);
  await page.waitForTimeout(150);
  const after = await readImage(page);
  if (!after) throw new Error("floating image missing after touch drag");
  expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(2);
});
