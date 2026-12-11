import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Engine 3.1 (§3/§4) multi-pointer ownership on real touch input (CDP
 * `Input.dispatchTouchEvent`, trusted events, touch project only):
 *
 * 1. Primary touch starts an SE resize.
 * 2. A secondary touch lands on the canvas text, moves, and is cancelled
 *    by the browser — none of that may steer, cancel, or commit the
 *    primary gesture.
 * 3. The primary touch continues and releases: exactly one transformation
 *    is committed (one undo restores the original size).
 *
 * A second scenario proves coordinator exclusion under touch: a secondary
 * touch on the rotation knob during an active resize is rejected (no
 * rotation occurs, the resize is undisturbed).
 */
test.describe.configure({ timeout: 240_000 });

const floatingState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-state.json"),
    "utf8",
  ),
);

const OVERLAY = ".oasis-editor-image-selection-overlay";

type Pt = { x: number; y: number };

async function gotoEditor(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.addInitScript((injected: unknown) => {
    (
      window as unknown as { __oasisEditorTestProps?: unknown }
    ).__oasisEditorTestProps = {
      document: { initialState: injected, persistenceEnabled: false },
    };
  }, floatingState);
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
}

async function entryOf(page: Page): Promise<{
  left: number;
  top: number;
  width: number;
  height: number;
  rotation?: number;
}> {
  // Tap a neutral canvas point (forces the snapshot rebuild), then read
  // the entry. Entry coordinates are client coordinates.
  const pageLocator = page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first();
  const rect = await pageLocator.boundingBox();
  if (!rect) throw new Error("canvas page not found");
  await page.touchscreen.tap(
    Math.max(10, rect.x + 40),
    Math.min(800, rect.y + 420),
  );
  const entry = await page.evaluate(() => {
    const found = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((c) => c.zone === "main");
    return found ? { ...found } : null;
  });
  if (!entry) throw new Error("floating image missing from snapshot");
  return entry;
}

async function selectImage(
  page: Page,
): Promise<{ center: Pt; entry: Awaited<ReturnType<typeof entryOf>> }> {
  const entry = await entryOf(page);
  await page.touchscreen.tap(
    entry.left + entry.width / 2,
    entry.top + entry.height / 2,
  );
  await expect(page.locator(OVERLAY)).toBeVisible({ timeout: 15_000 });
  const center = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(
      ".oasis-editor-image-selection-overlay",
    );
    const r = el?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  });
  if (!center) throw new Error("overlay missing after select");
  return { center, entry };
}

async function handleCenter(page: Page, dir: string): Promise<Pt> {
  const center = await page.evaluate((d) => {
    const handle = document
      .querySelector<HTMLElement>(".oasis-editor-image-selection-overlay")
      ?.querySelector<HTMLElement>(`[data-direction="${d}"]`);
    if (!handle) return null;
    const r = handle.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, dir);
  if (!center) throw new Error(`handle ${dir} not found`);
  return center;
}

async function knobCenter(page: Page): Promise<Pt> {
  const center = await page.evaluate(() => {
    const knob = document
      .querySelector<HTMLElement>(".oasis-editor-image-selection-overlay")
      ?.querySelector<HTMLElement>(".oasis-editor-rotate-handle");
    if (!knob) return null;
    const r = knob.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (!center) throw new Error("rotate knob not found");
  return center;
}

interface TouchSession {
  start: (points: Array<{ id: number; x: number; y: number }>) => Promise<void>;
  move: (points: Array<{ id: number; x: number; y: number }>) => Promise<void>;
  end: (points: Array<{ id: number; x: number; y: number }>) => Promise<void>;
}

async function touchSession(page: Page): Promise<TouchSession> {
  const cdp = await page.context().newCDPSession(page);
  const send = async (
    type: "touchStart" | "touchMove" | "touchEnd",
    points: Array<{ id: number; x: number; y: number }>,
  ): Promise<void> => {
    await cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id })),
    });
  };
  return {
    start: (points) => send("touchStart", points),
    move: (points) => send("touchMove", points),
    end: (points) => send("touchEnd", points),
  };
}

/** Records trusted-touch pointerIds in arrival order (primary first). */
async function recordTouchPointerIds(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __touchPointerIds?: number[] };
    w.__touchPointerIds = [];
    // Capture phase: editor handlers stopPropagation on their way up, so a
    // bubble-phase window listener would miss them.
    window.addEventListener(
      "pointerdown",
      (event) => {
        if (event.pointerType === "touch")
          w.__touchPointerIds?.push(event.pointerId);
      },
      true,
    );
  });
}

async function touchPointerIds(page: Page): Promise<number[]> {
  return page.evaluate(
    () =>
      (window as unknown as { __touchPointerIds?: number[] })
        .__touchPointerIds ?? [],
  );
}

test("secondary touch cannot steer, cancel, or commit the primary resize", async ({
  page,
}) => {
  await gotoEditor(page);
  const { entry: initial } = await selectImage(page);
  const baseWidth = initial.width;
  const se = await handleCenter(page, "se");
  const touch = await touchSession(page);
  await recordTouchPointerIds(page);

  // Primary touch grabs the SE handle and grows the object.
  await touch.start([{ id: 0, x: se.x, y: se.y }]);
  await page.waitForTimeout(120);
  await touch.move([{ id: 0, x: se.x + 30, y: se.y + 20 }]);
  await page.waitForTimeout(120);

  // Secondary touch lands on canvas text and moves far away. CDP
  // touchCancel cancels ALL touches, so the secondary pointercancel is
  // dispatched with its captured pointerId (the session-level ownership
  // filter under test); the native secondary touch then ends via CDP.
  const viewport = await page.evaluate(() => ({
    w: window.innerWidth,
    h: window.innerHeight,
  }));
  const secondary = {
    id: 1,
    x: Math.min(Math.max(20, se.x - 160), viewport.w - 20),
    y:
      se.y + 140 <= viewport.h - 20
        ? se.y + 140
        : Math.max(20, se.y - 160),
  };
  await touch.start([
    { id: 0, x: se.x + 30, y: se.y + 20 },
    secondary,
  ]);
  await page.waitForTimeout(100);
  await touch.move([
    { id: 0, x: se.x + 30, y: se.y + 20 },
    { id: 1, x: secondary.x + 120, y: secondary.y + 60 },
  ]);
  await page.waitForTimeout(100);
  await expect
    .poll(async () => (await touchPointerIds(page)).length, {
      timeout: 5_000,
    })
    .toBeGreaterThanOrEqual(2);
  const pointerIds = await touchPointerIds(page);
  await page.evaluate((secondaryPointerId) => {
    window.dispatchEvent(
      new PointerEvent("pointercancel", {
        pointerId: secondaryPointerId,
        bubbles: true,
      }),
    );
  }, pointerIds[1]!);
  await touch.end([{ id: 1, x: secondary.x + 120, y: secondary.y + 60 }]);
  await page.waitForTimeout(100);

  // Primary continues to its final position; the SE handle tracks it and
  // the owned cursor rule is installed the whole time.
  await touch.move([{ id: 0, x: se.x + 70, y: se.y + 45 }]);
  await page.waitForTimeout(150);
  const midSe = await handleCenter(page, "se");
  expect(Math.abs(midSe.x - (se.x + 70)), "SE tracks primary").toBeLessThanOrEqual(3);
  expect(Math.abs(midSe.y - (se.y + 45)), "SE tracks primary y").toBeLessThanOrEqual(3);
  const rule = await page.evaluate(
    () =>
      document.querySelector("style[data-oasis-interaction-cursor]")
        ?.textContent ?? "",
  );
  expect(rule).toContain("resize");
  await expect(page.locator(OVERLAY)).toBeVisible();
  await expect(page.locator(".oasis-editor-floating-anchor")).toBeVisible();

  await touch.end([{ id: 0, x: se.x + 70, y: se.y + 45 }]);
  await page.waitForTimeout(300);
  const ruleGone = await page.evaluate(
    () =>
      document.querySelector("style[data-oasis-interaction-cursor]") === null,
  );
  expect(ruleGone).toBe(true);

  // Exactly one commit: width grew by the primary delta, and one undo
  // restores the original size.
  const committed = await entryOf(page);
  expect(committed.width).toBeGreaterThan(baseWidth + 40);
  expect(Math.abs(committed.width - (baseWidth + 70))).toBeLessThanOrEqual(4);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  const undone = await entryOf(page);
  expect(Math.abs(undone.width - baseWidth)).toBeLessThanOrEqual(2);
});

test("secondary touch on the rotate knob during resize is rejected (coordinator)", async ({
  page,
}) => {
  await gotoEditor(page);
  await selectImage(page);
  const se = await handleCenter(page, "se");
  const knob = await knobCenter(page);
  const touch = await touchSession(page);

  await touch.start([{ id: 0, x: se.x, y: se.y }]);
  await page.waitForTimeout(120);
  await touch.move([{ id: 0, x: se.x + 40, y: se.y + 25 }]);
  await page.waitForTimeout(100);

  // Second finger presses and drags the rotation knob: must be rejected
  // without rotating, without disturbing the active resize.
  await touch.start([
    { id: 0, x: se.x + 40, y: se.y + 25 },
    { id: 1, x: knob.x, y: knob.y },
  ]);
  await page.waitForTimeout(100);
  await touch.move([
    { id: 0, x: se.x + 40, y: se.y + 25 },
    { id: 1, x: knob.x + 60, y: knob.y + 30 },
  ]);
  await page.waitForTimeout(100);
  // End only the secondary touch; the primary resize touch stays down.
  await touch.end([{ id: 1, x: knob.x + 60, y: knob.y + 30 }]);
  await page.waitForTimeout(120);
  await touch.move([{ id: 0, x: se.x + 80, y: se.y + 50 }]);
  await page.waitForTimeout(120);
  await touch.end([{ id: 0, x: se.x + 80, y: se.y + 50 }]);
  await page.waitForTimeout(300);

  const entry = await entryOf(page);
  const rotation = entry.rotation ?? 0;
  expect(
    Math.abs(rotation),
    "rejected knob press must not rotate",
  ).toBeLessThanOrEqual(0.5);
  expect(entry.width).toBeGreaterThan(180 + 40);
});
