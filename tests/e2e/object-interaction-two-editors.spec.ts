import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Engine 3.1 (§10): full multiple-editor browser qualification. Two complete
 * Oasis Editor instances mount on one page with the *same* fixture document
 * (identical paragraph IDs and run offsets — the worst case for accidental
 * cross-instance preview matching). Scenarios: independent selection,
 * resize in A leaves B untouched (overlay geometry + anchor), rotate in B
 * leaves A untouched, dispose B mid-rotate releases cursor/capture and
 * leaves A operational, remount B with no stale interaction state.
 *
 * The debug snapshot API is a document-global singleton (last synced
 * editor wins), so each editor is poked immediately before its entry is
 * read and the entry is verified to lie inside that editor's container.
 */
test.describe.configure({ timeout: 240_000 });

const floatingState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-state.json"),
    "utf8",
  ),
);

type Rect = { left: number; top: number; width: number; height: number };
type Pt = { x: number; y: number };

async function mountTwoEditors(page: Page): Promise<void> {
  await page.setViewportSize({ width: 2000, height: 1000 });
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

  await page.evaluate((state: unknown) => {
    const w = window as unknown as {
      __oasisCreateEditor?: (
        el: HTMLElement,
        props: unknown,
      ) => { dispose: () => void };
      __editorA?: { dispose: () => void };
      __editorB?: { dispose: () => void };
    };
    if (typeof w.__oasisCreateEditor !== "function") {
      throw new Error("__oasisCreateEditor hook missing (debug build?)");
    }
    const siteRoot = document.getElementById("oasis-editor-root");
    if (siteRoot) siteRoot.style.display = "none";
    const make = (id: string, side: "left" | "right"): HTMLElement => {
      const el = document.createElement("div");
      el.id = id;
      el.style.cssText = `position:fixed;top:0;${side}:0;width:50%;height:100vh;z-index:10;background:#fff;`;
      document.body.appendChild(el);
      return el;
    };
    const props = {
      document: { initialState: state, persistenceEnabled: false },
    };
    w.__editorA = w.__oasisCreateEditor(make("editor-a-root", "left"), props);
    w.__editorB = w.__oasisCreateEditor(make("editor-b-root", "right"), props);
  }, floatingState);

  await expect(
    page.locator(
      '#editor-a-root [data-testid="editor-page"][data-renderer="canvas"]',
    ),
  ).toBeVisible({ timeout: 60_000 });
  await expect(
    page.locator(
      '#editor-b-root [data-testid="editor-page"][data-renderer="canvas"]',
    ),
  ).toBeVisible({ timeout: 60_000 });
}

/**
 * Pokes `containerSel` (click on its canvas) until the global debug
 * snapshot's first entry of `kind` lies inside the container — attributing
 * the singleton snapshot to that editor despite the other editor settling.
 */
async function entryInContainer(
  page: Page,
  containerSel: string,
  kind: "floatingImages" | "floatingTextBoxes",
): Promise<{ left: number; top: number; width: number; height: number }> {
  const box = await page.locator(containerSel).boundingBox();
  if (!box) throw new Error(`container ${containerSel} not found`);
  const pageBox = await page
    .locator(`${containerSel} [data-testid="editor-page"][data-renderer="canvas"]`)
    .first()
    .boundingBox();
  if (!pageBox) throw new Error("canvas page not found");
  let found: { left: number; top: number; width: number; height: number } | null =
    null;
  await expect
    .poll(
      async () => {
        await page.mouse.click(pageBox.x + 40, pageBox.y + 420);
        await page.waitForTimeout(120);
        found = await page.evaluate((k) => {
          const entries =
            window.__oasisCanvasDebug?.getLayoutSnapshot()?.[k] ?? [];
          const first = entries[0];
          return first ? { ...first } : null;
        }, kind);
        return (
          found !== null &&
          found.left >= box.x &&
          found.left + found.width <= box.x + box.width + 2
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  if (!found) throw new Error("entry never attributed to container");
  return found;
}

async function scopedOverlayRect(
  page: Page,
  containerSel: string,
  overlayCls: string,
): Promise<Rect | null> {
  return page.evaluate(
    (args: { container: string; cls: string }) => {
      const root = document.querySelector<HTMLElement>(args.container);
      const el = root?.querySelector<HTMLElement>(args.cls);
      if (!el || getComputedStyle(el).display === "none") return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    },
    { container: containerSel, cls: overlayCls },
  );
}

async function scopedHandleCenter(
  page: Page,
  containerSel: string,
  overlayCls: string,
  dir: string,
): Promise<Pt> {
  const center = await page.evaluate(
    (args: { container: string; cls: string; dir: string }) => {
      const root = document.querySelector<HTMLElement>(args.container);
      const handle = root
        ?.querySelector<HTMLElement>(args.cls)
        ?.querySelector<HTMLElement>(`[data-direction="${args.dir}"]`);
      if (!handle) return null;
      const r = handle.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    { container: containerSel, cls: overlayCls, dir },
  );
  if (!center) throw new Error(`${overlayCls} handle ${dir} not found`);
  return center;
}

async function scopedKnobCenter(
  page: Page,
  containerSel: string,
  overlayCls: string,
): Promise<Pt> {
  const center = await page.evaluate(
    (args: { container: string; cls: string }) => {
      const root = document.querySelector<HTMLElement>(args.container);
      const knob = root
        ?.querySelector<HTMLElement>(args.cls)
        ?.querySelector<HTMLElement>(".oasis-editor-rotate-handle");
      if (!knob) return null;
      const r = knob.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    },
    { container: containerSel, cls: overlayCls },
  );
  if (!center) throw new Error(`${overlayCls} knob not found`);
  return center;
}

const IMAGE_OVERLAY = ".oasis-editor-image-selection-overlay";
const TEXTBOX_OVERLAY = ".oasis-editor-textbox-selection-overlay";
const A = "#editor-a-root";
const B = "#editor-b-root";

test("two editors: selection, preview and geometry stay isolated; dispose mid-gesture is safe", async ({
  page,
}) => {
  await mountTwoEditors(page);

  // Both editors boot with the fixture's image selected (initial-state
  // selection). Select the floating image in A explicitly (proves A's
  // hit-testing works), then the text box in B.
  const aImage = await entryInContainer(page, A, "floatingImages");
  await page.mouse.click(
    aImage.left + aImage.width / 2,
    aImage.top + aImage.height / 2,
  );
  await expect(page.locator(`${A} ${IMAGE_OVERLAY}`)).toBeVisible();

  const bBox = await entryInContainer(page, B, "floatingTextBoxes");
  await page.mouse.click(
    bBox.left + bBox.width / 2,
    bBox.top + bBox.height / 2,
  );
  await expect(page.locator(`${B} ${TEXTBOX_OVERLAY}`)).toBeVisible();
  // A's selection survives B's click (independent selection state).
  await expect(page.locator(`${A} ${IMAGE_OVERLAY}`)).toBeVisible();

  const aBefore = await scopedOverlayRect(page, A, IMAGE_OVERLAY);
  const bBefore = await scopedOverlayRect(page, B, TEXTBOX_OVERLAY);
  if (!aBefore || !bBefore) throw new Error("overlays missing after select");

  // Resize A's image: B's overlay must not move, preview must not leak.
  const aSe = await scopedHandleCenter(page, A, IMAGE_OVERLAY, "se");
  await page.keyboard.down("Alt");
  await page.mouse.move(aSe.x, aSe.y);
  await page.mouse.down();
  await page.mouse.move(aSe.x + 60, aSe.y + 40, { steps: 6 });
  await page.waitForTimeout(150);
  const aMid = await scopedOverlayRect(page, A, IMAGE_OVERLAY);
  const bMid = await scopedOverlayRect(page, B, TEXTBOX_OVERLAY);
  expect(aMid?.width ?? 0).toBeGreaterThan(aBefore.width + 30);
  expect(Math.abs((bMid?.width ?? -1) - bBefore.width)).toBeLessThanOrEqual(1);
  expect(Math.abs((bMid?.left ?? -9999) - bBefore.left)).toBeLessThanOrEqual(1);
  const cursorRulePresent = await page.evaluate(
    () =>
      document.querySelector("style[data-oasis-interaction-cursor]") !== null,
  );
  expect(cursorRulePresent).toBe(true);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);
  const bAfterResize = await scopedOverlayRect(page, B, TEXTBOX_OVERLAY);
  expect(Math.abs((bAfterResize?.width ?? -1) - bBefore.width)).toBeLessThanOrEqual(1);
  await expect(page.locator(`${B} .oasis-editor-floating-anchor`)).toBeVisible();

  // Rotate B's text box: A's overlay must not move.
  const aMidRect = await scopedOverlayRect(page, A, IMAGE_OVERLAY);
  const bKnob = await scopedKnobCenter(page, B, TEXTBOX_OVERLAY);
  const bRect = await scopedOverlayRect(page, B, TEXTBOX_OVERLAY);
  if (!bRect) throw new Error("B overlay missing");
  const bcx = bRect.left + bRect.width / 2;
  const bcy = bRect.top + bRect.height / 2;
  const radius = Math.hypot(bKnob.x - bcx, bKnob.y - bcy);
  await page.keyboard.down("Alt");
  await page.mouse.move(bKnob.x, bKnob.y);
  await page.mouse.down();
  const ang = Math.PI / 6;
  await page.mouse.move(
    bcx + radius * Math.sin(ang),
    bcy - radius * Math.cos(ang),
    { steps: 6 },
  );
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);
  const aAfterRotate = await scopedOverlayRect(page, A, IMAGE_OVERLAY);
  expect(Math.abs((aAfterRotate?.width ?? -1) - (aMidRect?.width ?? 0))).toBeLessThanOrEqual(1);
  expect(Math.abs((aAfterRotate?.left ?? -9999) - (aMidRect?.left ?? 0))).toBeLessThanOrEqual(1);

  // Dispose B mid-rotate: owned cursor/capture must be released, A unharmed.
  const bKnob2 = await scopedKnobCenter(page, B, TEXTBOX_OVERLAY);
  await page.mouse.move(bKnob2.x, bKnob2.y);
  await page.mouse.down();
  await page.mouse.move(bKnob2.x + 30, bKnob2.y + 10, { steps: 3 });
  const ruleDuring = await page.evaluate(
    () =>
      document.querySelector("style[data-oasis-interaction-cursor]") !== null,
  );
  expect(ruleDuring).toBe(true);
  await page.evaluate(() => {
    (window as unknown as { __editorB?: { dispose: () => void } })
      .__editorB?.dispose();
  });
  await expect
    .poll(async () =>
      page.evaluate(
        () =>
          document.querySelector("style[data-oasis-interaction-cursor]") ===
          null,
      ),
    )
    .toBe(true);
  await page.mouse.up();
  await page.waitForTimeout(200);
  const bCanvasGone = await page.evaluate(
    () =>
      document.querySelector(
        '#editor-b-root [data-testid="editor-page"][data-renderer="canvas"]',
      ) === null,
  );
  expect(bCanvasGone).toBe(true);

  // A remains fully operational after B's disposal.
  const aAgain = await entryInContainer(page, A, "floatingImages");
  await page.mouse.click(
    aAgain.left + aAgain.width / 2,
    aAgain.top + aAgain.height / 2,
  );
  await expect(page.locator(`${A} ${IMAGE_OVERLAY}`)).toBeVisible();
  const aSe2 = await scopedHandleCenter(page, A, IMAGE_OVERLAY, "se");
  const aRect2 = await scopedOverlayRect(page, A, IMAGE_OVERLAY);
  await page.keyboard.down("Alt");
  await page.mouse.move(aSe2.x, aSe2.y);
  await page.mouse.down();
  await page.mouse.move(aSe2.x + 30, aSe2.y + 20, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(250);
  const aGrown = await scopedOverlayRect(page, A, IMAGE_OVERLAY);
  expect(aGrown?.width ?? 0).toBeGreaterThan((aRect2?.width ?? 0) + 10);

  // Remount B: fresh instance, no stale interaction state.
  await page.evaluate((state: unknown) => {
    const w = window as unknown as {
      __oasisCreateEditor: (
        el: HTMLElement,
        props: unknown,
      ) => { dispose: () => void };
      __editorB?: { dispose: () => void };
    };
    const old = document.getElementById("editor-b-root");
    old?.remove();
    const el = document.createElement("div");
    el.id = "editor-b-root";
    el.style.cssText =
      "position:fixed;top:0;right:0;width:50%;height:100vh;z-index:10;background:#fff;";
    document.body.appendChild(el);
    w.__editorB = w.__oasisCreateEditor(el, {
      document: { initialState: state, persistenceEnabled: false },
    });
  }, floatingState);
  await expect(
    page.locator(`${B} [data-testid="editor-page"][data-renderer="canvas"]`),
  ).toBeVisible({ timeout: 60_000 });
  const bFresh = await entryInContainer(page, B, "floatingImages");
  await page.mouse.click(
    bFresh.left + bFresh.width / 2,
    bFresh.top + bFresh.height / 2,
  );
  await expect(page.locator(`${B} ${IMAGE_OVERLAY}`)).toBeVisible();
  // No stale preview: B's overlay matches the fresh entry size.
  const bOverlay = await scopedOverlayRect(page, B, IMAGE_OVERLAY);
  expect(Math.abs((bOverlay?.width ?? -1) - bFresh.width)).toBeLessThanOrEqual(1.5);
});
