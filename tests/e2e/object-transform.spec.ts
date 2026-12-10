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
 * Browser evidence for the OT-02/OT-03/OT-04 gesture wiring: selecting a
 * floating object on the canvas, dragging it with the pointer, rotating and
 * resizing through the selection overlay, and undoing each gesture.
 *
 * The document is injected as an initial state instead of imported, so the
 * floating image and text box exist at fixed page-space anchors and the only
 * variable under test is the gesture pipeline.
 */
test.describe.configure({ timeout: 180_000 });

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
  // The debug snapshot is only (re)built during a hit test, so touch a neutral
  // part of the first page before any geometry assertions.
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageRect) throw new Error("canvas editor page not found");
  await page.mouse.click(pageRect.x + 40, pageRect.y + 420);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__oasisCanvasDebug?.getLayoutSnapshot()?.floatingImages
            .length ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          window.__oasisCanvasDebug?.getLayoutSnapshot()?.floatingTextBoxes
            .length ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  // Leave the floating image selected: a text box only starts its body drag
  // from a canvas pointerdown, and its overlay would otherwise swallow the
  // first press after a stray neutral click lands on the box.
  const image = await page.evaluate(() => {
    const entry = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "main");
    return entry ? { ...entry } : null;
  });
  if (!image) throw new Error("floating image not in layout snapshot");
  await page.mouse.click(
    image.left + image.width / 2,
    image.top + image.height / 2,
  );
}

async function readFloating(
  page: Page,
  kind: "image" | "textBox",
): Promise<FloatingSnapshot> {
  // The debug snapshot is rebuilt during hit-testing, so poke a blank area
  // before reading to get the post-gesture geometry.
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageRect) throw new Error("canvas editor page not found");
  await page.mouse.click(pageRect.x + 40, pageRect.y + 420);
  const snapshot = await page.evaluate((wanted) => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!layout) return null;
    const list =
      wanted === "image" ? layout.floatingImages : layout.floatingTextBoxes;
    const entry = list.find((candidate) => candidate.zone === "main");
    return entry ? { ...entry } : null;
  }, kind);
  if (!snapshot) throw new Error(`floating ${kind} not in layout snapshot`);
  return snapshot;
}

async function selectFloating(
  page: Page,
  kind: "image" | "textBox",
): Promise<FloatingSnapshot> {
  const before = await page.evaluate((wanted) => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!layout) return null;
    const list =
      wanted === "image" ? layout.floatingImages : layout.floatingTextBoxes;
    const entry = list.find((candidate) => candidate.zone === "main");
    return entry ? { ...entry } : null;
  }, kind);
  if (!before) throw new Error(`floating ${kind} not in layout snapshot`);
  await page.mouse.click(
    before.left + before.width / 2,
    before.top + before.height / 2,
  );
  return before;
}

test("floating image drag moves by the pointer delta and undoes in one step", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await selectFloating(page, "image");
  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  await expect(overlay).toBeVisible();

  const dx = 48;
  const dy = 32;
  const start = {
    x: before.left + before.width / 2,
    y: before.top + before.height / 2,
  };
  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await expect
    .poll(async () => {
      const after = await readFloating(page, "image");
      return {
        dx: Math.round(after.left - before.left),
        dy: Math.round(after.top - before.top),
      };
    })
    .toEqual({ dx, dy });

  const moved = await readFloating(page, "image");
  expect(moved.rotation ?? 0).toBe(before.rotation ?? 0);
  expect(Math.round(moved.width)).toBe(Math.round(before.width));
  expect(Math.round(moved.height)).toBe(Math.round(before.height));

  await page.mouse.click(
    moved.left + moved.width / 2,
    moved.top + moved.height / 2,
  );
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await expect
    .poll(async () => {
      const restored = await readFloating(page, "image");
      return {
        dx: Math.round(restored.left - before.left),
        dy: Math.round(restored.top - before.top),
      };
    })
    .toEqual({ dx: 0, dy: 0 });
});

test("floating image rotate handle changes rotation and undo restores it", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await selectFloating(page, "image");
  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  await expect(overlay).toBeVisible();

  const rotate = overlay.locator(".oasis-editor-rotate-handle");
  await expect(rotate).toBeVisible();
  const box = await rotate.boundingBox();
  if (!box) throw new Error("rotate handle has no box");
  const handle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const center = {
    x: before.left + before.width / 2,
    y: before.top + before.height / 2,
  };

  await page.keyboard.down("Alt");
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  await page.mouse.move(center.x + before.width / 2, center.y + before.height, {
    steps: 8,
  });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await expect
    .poll(async () => {
      const after = await readFloating(page, "image");
      return Math.abs(after.rotation ?? 0);
    })
    .toBeGreaterThan(5);

  const rotated = await readFloating(page, "image");
  // A rotation gesture must not resize the frame.
  expect(Math.abs(rotated.width - before.width)).toBeLessThan(1);
  expect(Math.abs(rotated.height - before.height)).toBeLessThan(1);

  await page.mouse.click(
    rotated.left + rotated.width / 2,
    rotated.top + rotated.height / 2,
  );
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await expect
    .poll(async () => {
      const restored = await readFloating(page, "image");
      return Math.abs(restored.rotation ?? 0);
    })
    .toBeLessThan(0.5);
});

test("floating image resize handle resizes without moving the grabbed corner", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await selectFloating(page, "image");
  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  await expect(overlay).toBeVisible();

  const handle = overlay.locator(
    '.oasis-editor-resize-handle[data-direction="se"]',
  );
  await expect(handle).toBeVisible();
  const box = await handle.boundingBox();
  if (!box) throw new Error("southeast handle has no box");

  const dx = 36;
  const dy = 18;
  const start = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await expect
    .poll(async () => {
      const after = await readFloating(page, "image");
      return {
        dw: Math.round(after.width - before.width),
        dh: Math.round(after.height - before.height),
        dx: Math.round(after.left - before.left),
        dy: Math.round(after.top - before.top),
      };
    })
    .toEqual({ dw: dx, dh: dy, dx: 0, dy: 0 });
});

test("floating text box drag moves the box and undoes in one step", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await page.evaluate(() => {
    const entry = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingTextBoxes.find((candidate) => candidate.zone === "main");
    return entry ? { ...entry } : null;
  });
  if (!before) throw new Error("floating text box not in layout snapshot");

  // A text box starts its body drag from the canvas pointerdown itself; the
  // selection overlay that appears afterwards has no body drag handler.
  const dx = 40;
  const dy = 24;
  const start = {
    x: before.left + before.width / 2,
    y: before.top + before.height / 2,
  };
  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await expect(
    page.locator(".oasis-editor-textbox-selection-overlay"),
  ).toBeVisible();
  await page.mouse.move(start.x + dx, start.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await expect
    .poll(async () => {
      const after = await readFloating(page, "textBox");
      return {
        dx: Math.round(after.left - before.left),
        dy: Math.round(after.top - before.top),
      };
    })
    .toEqual({ dx, dy });

  const moved = await readFloating(page, "textBox");
  await page.mouse.click(
    moved.left + moved.width / 2,
    moved.top + moved.height / 2,
  );
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await expect
    .poll(async () => {
      const restored = await readFloating(page, "textBox");
      return {
        dx: Math.round(restored.left - before.left),
        dy: Math.round(restored.top - before.top),
      };
    })
    .toEqual({ dx: 0, dy: 0 });
});

test("keyboard arrows nudge a selected floating image by 1px, 10px with Shift", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await selectFloating(page, "image");
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();

  for (let press = 0; press < 5; press += 1) {
    await page.keyboard.press("ArrowRight");
  }
  await page.keyboard.down("Shift");
  for (let press = 0; press < 2; press += 1) {
    await page.keyboard.press("ArrowRight");
  }
  await page.keyboard.press("ArrowDown");
  await page.keyboard.up("Shift");
  await page.waitForTimeout(120);

  const after = await readFloating(page, "image");
  expect(Math.abs(after.left - (before.left + 25))).toBeLessThanOrEqual(2);
  expect(Math.abs(after.top - (before.top + 10))).toBeLessThanOrEqual(2);

  // Consecutive nudges share one merge key: a single undo restores the start.
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  const restored = await readFloating(page, "image");
  expect(Math.abs(restored.left - before.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.top - before.top)).toBeLessThanOrEqual(2);
});

test("Alt+ArrowDown moves a selected floating image by one paragraph", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await selectFloating(page, "image");
  await page.keyboard.press("Alt+ArrowDown");
  await page.waitForTimeout(120);

  const after = await readFloating(page, "image");
  // The object keeps its page-space placement relative to the new anchor:
  // horizontal position is unchanged and the vertical move is one line.
  expect(Math.abs(after.left - before.left)).toBeLessThanOrEqual(2);
  const dy = after.top - before.top;
  expect(dy).toBeGreaterThan(10);
  expect(dy).toBeLessThan(60);

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  const restored = await readFloating(page, "image");
  expect(Math.abs(restored.left - before.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.top - before.top)).toBeLessThanOrEqual(2);
});

test("a pen drag translates a floating image like a mouse drag", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await selectFloating(page, "image");
  const center = {
    x: before.left + before.width / 2,
    y: before.top + before.height / 2,
  };

  // Chromium cannot synthesize a real pen from mouse input, so dispatch pen
  // PointerEvents through the same surface handlers a hardware pen drives.
  await page.evaluate(({ x, y }) => {
    const target =
      document.elementFromPoint(x, y) ??
      document.querySelector(
        '[data-testid="editor-page"][data-renderer="canvas"]',
      );
    if (!target) throw new Error("no canvas target for pen events");
    const pen = (type: string, px: number, py: number): PointerEvent =>
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: px,
        clientY: py,
        pointerId: 42,
        pointerType: "pen",
        isPrimary: true,
        button: 0,
        buttons: 1,
        pressure: 0.5,
      });
    target.dispatchEvent(pen("pointerdown", x, y));
    window.dispatchEvent(pen("pointermove", x + 36, y + 20));
    window.dispatchEvent(pen("pointerup", x + 36, y + 20));
  }, center);
  await page.waitForTimeout(150);

  const after = await readFloating(page, "image");
  expect(Math.abs(after.left - (before.left + 36))).toBeLessThanOrEqual(2);
  expect(Math.abs(after.top - (before.top + 20))).toBeLessThanOrEqual(2);

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  const restored = await readFloating(page, "image");
  expect(Math.abs(restored.left - before.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(restored.top - before.top)).toBeLessThanOrEqual(2);
});
