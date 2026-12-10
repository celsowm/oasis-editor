import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const initialState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-state.json"),
    "utf8",
  ),
);
const multipageState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-multipage-state.json"),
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

async function gotoEditor(
  page: Page,
  state: unknown = initialState,
): Promise<void> {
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
  }, state);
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

test("dragging the anchor marker with touch reanchors without moving the frame", async ({
  page,
}) => {
  await gotoEditor(page, multipageState);
  const before = await readImage(page);
  if (!before) throw new Error("floating image not in layout snapshot");
  await page.touchscreen.tap(
    before.left + before.width / 2,
    before.top + before.height / 2,
  );
  const marker = page.locator(".oasis-editor-floating-anchor");
  await expect(marker).toHaveCount(1);
  await expect(marker).toHaveAttribute("data-draggable", "true");
  const markerBox = await marker.boundingBox();
  if (!markerBox) throw new Error("anchor marker has no box");

  // Target: a paragraph below the image on the same page (from the snapshot).
  const target = await page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    const image = layout?.floatingImages.find(
      (candidate) => candidate.zone === "main",
    );
    const paragraph = layout?.paragraphs.find(
      (candidate) =>
        candidate.zone === "main" &&
        candidate.pageIndex === 0 &&
        candidate.paragraphId !== image?.paragraphId &&
        candidate.top > (image?.top ?? 0) + (image?.height ?? 0) + 120,
    );
    return paragraph
      ? {
          paragraphId: paragraph.paragraphId,
          x: paragraph.left + 120,
          y: paragraph.top + 6,
        }
      : null;
  });
  if (!target) throw new Error("no target paragraph in snapshot");

  const from = {
    x: markerBox.x + markerBox.width / 2,
    y: markerBox.y + markerBox.height / 2,
  };
  const client = await page.context().newCDPSession(page);
  await client.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: from.x, y: from.y, id: 1 }],
  });
  for (let step = 1; step <= 8; step += 1) {
    await client.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [
        {
          x: from.x + ((target.x - from.x) * step) / 8,
          y: from.y + ((target.y - from.y) * step) / 8,
          id: 1,
        },
      ],
    });
  }
  await client.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForTimeout(250);

  // Poke a neutral in-viewport point to rebuild the snapshot (the page is
  // taller than the phone viewport, so page-relative taps can miss).
  await page.touchscreen.tap(120, 850);
  await page.waitForTimeout(200);
  const after = await readImage(page);
  if (!after) throw new Error("floating image missing after marker drag");
  expect(after.paragraphId).toBe(target.paragraphId);
  expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(3);
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(3);
});
