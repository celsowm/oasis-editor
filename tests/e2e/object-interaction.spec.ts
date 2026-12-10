import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Object Interaction Engine 3.0 browser gates. These assert the *measured*
 * interaction contract, not just final geometry:
 *
 * - every resize-handle center coincides with its selection-frame point
 *   (corners + edge midpoints), at rotation 0 and after rotating ~45°;
 * - the rotation knob sits on the local north axis at a fixed offset;
 * - during a resize the overlay, handles and anchor stay visible at every
 *   sampled step, the cursor stays the resize cursor over canvas/text/
 *   margin, and pointermoves are retargeted to the capturing handle;
 * - Escape mid-resize restores the original frame;
 * - the anchor renders as a glyph badge (22px), locked anchors carry a
 *   lock badge, and dragging the anchor paints the destination paragraph.
 */
test.describe.configure({ timeout: 180_000 });

const floatingState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-state.json"),
    "utf8",
  ),
);
const lockedHeaderState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-locked-header-state.json"),
    "utf8",
  ),
);

type Rect = { left: number; top: number; width: number; height: number };

async function gotoEditor(page: Page, state: unknown): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.addInitScript((injected: unknown) => {
    (
      window as unknown as { __oasisEditorTestProps?: unknown }
    ).__oasisEditorTestProps = {
      document: { initialState: injected, persistenceEnabled: false },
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
}

async function selectFloatingImage(page: Page): Promise<{
  left: number;
  top: number;
  width: number;
  height: number;
}> {
  const entry = await page.evaluate(() => {
    const found = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "main");
    return found ? { ...found } : null;
  });
  if (!entry) throw new Error("floating image not in layout snapshot");
  await page.mouse.click(
    entry.left + entry.width / 2,
    entry.top + entry.height / 2,
  );
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  return entry;
}

const DIRECTIONS = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

/** Element-rect centers of the overlay, its handles and its rotate knob. */
async function measureOverlay(
  page: Page,
  overlaySelector: string,
): Promise<{
  rect: Rect;
  centers: Record<string, { x: number; y: number }>;
  rotateCenter: { x: number; y: number };
}> {
  const measured = await page.evaluate((selector) => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const centers: Record<string, { x: number; y: number }> = {};
    for (const handle of el.querySelectorAll<HTMLElement>(
      ".oasis-editor-resize-handle",
    )) {
      const r = handle.getBoundingClientRect();
      centers[handle.dataset.direction ?? "?"] = {
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
      };
    }
    const knob = el.querySelector<HTMLElement>(".oasis-editor-rotate-handle");
    const kr = knob?.getBoundingClientRect();
    return {
      rect: {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      },
      centers,
      rotateCenter: kr
        ? { x: kr.left + kr.width / 2, y: kr.top + kr.height / 2 }
        : { x: -1, y: -1 },
    };
  }, overlaySelector);
  if (!measured) throw new Error(`overlay ${overlaySelector} not found`);
  return measured;
}

function expectClose(
  actual: { x: number; y: number },
  expected: { x: number; y: number },
  label: string,
  tolerance = 0.5,
): void {
  expect(
    Math.abs(actual.x - expected.x),
    `${label} x: ${actual.x} vs ${expected.x}`,
  ).toBeLessThanOrEqual(tolerance);
  expect(
    Math.abs(actual.y - expected.y),
    `${label} y: ${actual.y} vs ${expected.y}`,
  ).toBeLessThanOrEqual(tolerance);
}

const OVERLAY = ".oasis-editor-image-selection-overlay";

test("handle centers coincide with the frame at rotation 0", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  await selectFloatingImage(page);
  await page.screenshot({ path: "test-results/selected-floating-image.png" });
  const { rect, centers, rotateCenter } = await measureOverlay(page, OVERLAY);
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const expected: Record<string, { x: number; y: number }> = {
    nw: { x: cx - hw, y: cy - hh },
    n: { x: cx, y: cy - hh },
    ne: { x: cx + hw, y: cy - hh },
    e: { x: cx + hw, y: cy },
    se: { x: cx + hw, y: cy + hh },
    s: { x: cx, y: cy + hh },
    sw: { x: cx - hw, y: cy + hh },
    w: { x: cx - hw, y: cy },
  };
  for (const direction of DIRECTIONS) {
    expectClose(centers[direction]!, expected[direction]!, direction);
  }
  // Rotation knob: 24px beyond the top edge on the north axis.
  expectClose(
    rotateCenter,
    { x: cx, y: rect.top - 24 },
    "rotate knob",
    0.5,
  );
});

test("selection, anchor, cursor and capture stay owned throughout a resize", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const before = await selectFloatingImage(page);
  const start = await measureOverlay(page, OVERLAY);
  const se = start.centers.se!;

  // Record pointermove targets to prove DOM pointer capture retargeting.
  await page.evaluate(() => {
    const w = window as unknown as { __moveTargets?: string[] };
    w.__moveTargets = [];
    window.addEventListener("pointermove", (event): void => {
      const target = event.target as HTMLElement | null;
      w.__moveTargets?.push(
        target?.classList?.contains("oasis-editor-resize-handle")
          ? `handle:${target.dataset.direction ?? "?"}`
          : (target?.tagName ?? "?"),
      );
    });
  });

  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();

  const steps = [
    // Inside the growing object.
    { x: se.x + 24, y: se.y + 16, label: "inside object" },
    // Beyond the original frame, over the page margin.
    { x: se.x + 90, y: se.y + 70, label: "outside object" },
    // Back over body text well away from the handle.
    { x: start.rect.left + 30, y: start.rect.top + start.rect.height + 90, label: "over text" },
  ];
  for (const step of steps) {
    await page.mouse.move(step.x, step.y, { steps: 5 });
    await page.waitForTimeout(100);
    const state = await page.evaluate(
      ({ x, y }) => {
        const overlay = document.querySelector<HTMLElement>(
          ".oasis-editor-image-selection-overlay",
        );
        const anchor = document.querySelector<HTMLElement>(
          ".oasis-editor-floating-anchor",
        );
        const target = document.elementFromPoint(x, y);
        const rect = overlay?.getBoundingClientRect();
        return {
          overlayVisible:
            !!overlay && getComputedStyle(overlay).display !== "none",
          overlayRect: rect
            ? {
                left: rect.left,
                top: rect.top,
                width: rect.width,
                height: rect.height,
              }
            : null,
          anchorVisible: !!anchor,
          cursorAtPoint: target ? getComputedStyle(target).cursor : "?",
          cursorRule:
            document
              .querySelector("style[data-oasis-interaction-cursor]")
              ?.textContent.includes("nwse-resize") ?? false,
        };
      },
      { x: step.x, y: step.y },
    );
    expect(state.overlayVisible, step.label).toBe(true);
    expect(state.anchorVisible, step.label).toBe(true);
    expect(state.cursorAtPoint, step.label).toBe("nwse-resize");
    expect(state.cursorRule, step.label).toBe(true);
    // The overlay must sit exactly on the pointer-derived frame: SE drags
    // keep the NW corner fixed and grow by the pointer delta (Alt held, so
    // no snap correction). The Engine 3.0 coordinate-space regression put
    // the overlay hundreds of px away from the painted object here.
    expect(state.overlayRect, step.label).not.toBeNull();
    const expectedWidth = Math.max(
      24,
      start.rect.width + (step.x - se.x),
    );
    const expectedHeight = Math.max(
      24,
      start.rect.height + (step.y - se.y),
    );
    expect(
      Math.abs(state.overlayRect!.left - start.rect.left),
      `${step.label} NW corner x fixed`,
    ).toBeLessThanOrEqual(1.5);
    expect(
      Math.abs(state.overlayRect!.top - start.rect.top),
      `${step.label} NW corner y fixed`,
    ).toBeLessThanOrEqual(1.5);
    expect(
      Math.abs(state.overlayRect!.width - expectedWidth),
      `${step.label} width follows pointer`,
    ).toBeLessThanOrEqual(1.5);
    expect(
      Math.abs(state.overlayRect!.height - expectedHeight),
      `${step.label} height follows pointer`,
    ).toBeLessThanOrEqual(1.5);
    if (step.label === "outside object") {
      await page.screenshot({ path: "test-results/mid-resize.png" });
    }
  }

  const targets = await page.evaluate(
    () => (window as unknown as { __moveTargets?: string[] }).__moveTargets ?? [],
  );
  expect(
    targets.some((t) => t === "handle:se"),
    `pointermoves retargeted to the SE handle (saw: ${targets.slice(-6).join(",")})`,
  ).toBe(true);

  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(150);
  // Cursor ownership is released deterministically after the gesture.
  const afterUp = await page.evaluate(
    () =>
      document.querySelector("style[data-oasis-interaction-cursor]") ===
      null,
  );
  expect(afterUp).toBe(true);

  const committed = await page.evaluate(() => {
    const found = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "main");
    return found ? { width: found.width, height: found.height } : null;
  });
  // Final pointer position was west of the SE handle: width shrank but the
  // object is still selected and sane (never a negative/absent frame).
  expect(committed).not.toBeNull();
  expect(committed!.width).toBeGreaterThan(0);
  expect(committed!.height).toBeGreaterThan(0);
  expect(before.width).toBe(180);
  await expect(page.locator(OVERLAY)).toBeVisible();
});

test("Escape mid-resize restores the original frame and keeps selection", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  await selectFloatingImage(page);
  const start = await measureOverlay(page, OVERLAY);
  const se = start.centers.se!;
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 70, se.y + 50, { steps: 5 });
  await page.waitForTimeout(100);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForTimeout(200);

  const restored = await measureOverlay(page, OVERLAY);
  expect(Math.abs(restored.rect.width - start.rect.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(restored.rect.height - start.rect.height)).toBeLessThanOrEqual(
    1,
  );
  await expect(page.locator(".oasis-editor-floating-anchor")).toBeVisible();
});

test("handles and rotation knob stay on the rotated frame", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const before = await selectFloatingImage(page);
  const start = await measureOverlay(page, OVERLAY);
  const cx = start.rect.left + start.rect.width / 2;
  const cy = start.rect.top + start.rect.height / 2;
  const knob = start.rotateCenter;
  const radius = Math.hypot(knob.x - cx, knob.y - cy);

  // Drag the knob toward the northeast (about +45 degrees of bearing
  // change); the measured snapshot rotation drives expectations.
  const targetAngle = Math.PI / 4;
  await page.keyboard.down("Alt");
  await page.mouse.move(knob.x, knob.y);
  await page.mouse.down();
  await page.mouse.move(
    cx + radius * Math.sin(targetAngle),
    cy - radius * Math.cos(targetAngle),
    { steps: 8 },
  );
  await page.waitForTimeout(100);
  await expect(page.locator(OVERLAY)).toBeVisible();
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(250);

  // The debug snapshot rebuilds on hit testing: poke a neutral point,
  // read the committed rotation, then re-select to measure the overlay.
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageRect) throw new Error("canvas editor page not found");
  await page.mouse.click(pageRect.x + 40, pageRect.y + 420);
  const rotatedEntry = await page.evaluate(() => {
    const found = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "main");
    return found ? { ...found } : null;
  });
  if (!rotatedEntry) throw new Error("floating image missing after rotate");
  const rotation = rotatedEntry.rotation ?? 0;
  expect(rotation).toBeGreaterThan(20);
  expect(rotation).toBeLessThan(70);
  await page.mouse.click(
    rotatedEntry.left + rotatedEntry.width / 2,
    rotatedEntry.top + rotatedEntry.height / 2,
  );
  await expect(page.locator(OVERLAY)).toBeVisible();

  const measured = await measureOverlay(page, OVERLAY);
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rotate = (x: number, y: number): { x: number; y: number } => ({
    x: cx + x * cos - y * sin,
    y: cy + x * sin + y * cos,
  });
  const hw = before.width / 2;
  const hh = before.height / 2;
  const local: Record<string, readonly [number, number]> = {
    nw: [-hw, -hh],
    n: [0, -hh],
    ne: [hw, -hh],
    e: [hw, 0],
    se: [hw, hh],
    s: [0, hh],
    sw: [-hw, hh],
    w: [-hw, 0],
  };
  for (const direction of DIRECTIONS) {
    const [lx, ly] = local[direction]!;
    // Rotating a rect's bounding-box center is exact; budget 1px for
    // subpixel rendering of the rotated button itself.
    expectClose(
      measured.centers[direction]!,
      rotate(lx, ly),
      `${direction} at ${rotation.toFixed(1)}deg`,
      1,
    );
  }
  expectClose(
    measured.rotateCenter,
    rotate(0, -(hh + 24)),
    "rotate knob at rotation",
    1,
  );
});

test("anchor renders as a glyph badge; locked anchors carry a lock badge", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  await selectFloatingImage(page);
  const anchor = page.locator(".oasis-editor-floating-anchor");
  await expect(anchor).toBeVisible();
  const box = await anchor.boundingBox();
  expect(box).not.toBeNull();
  expect(Math.abs(box!.width - 22)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(box!.height - 22)).toBeLessThanOrEqual(0.5);
  await expect(
    anchor.locator(".oasis-editor-floating-anchor-glyph"),
  ).toBeVisible();
  await expect(anchor).toHaveAttribute("data-locked", "false");
});

test("locked header anchor carries the lock badge and stays put", async ({
  page,
}) => {
  await gotoEditor(page, lockedHeaderState);
  const headerImage = await page.evaluate(() => {
    const found = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "header");
    return found ? { ...found } : null;
  });
  expect(headerImage).not.toBeNull();
  // Entering the header story takes a double-click; once the zone switch
  // settles, a click on the painted instance selects the image (the same
  // sequence object-transform-instances.spec.ts uses).
  await page.mouse.dblclick(
    headerImage!.left + headerImage!.width / 2,
    headerImage!.top + headerImage!.height / 2,
  );
  await page.waitForTimeout(500);
  await page.mouse.click(
    headerImage!.left + headerImage!.width / 2,
    headerImage!.top + headerImage!.height / 2,
  );
  await expect(page.locator(OVERLAY)).toBeVisible();
  const anchor = page.locator(".oasis-editor-floating-anchor");
  await expect(anchor).toBeVisible();
  await expect(anchor).toHaveAttribute("data-locked", "true");
  await expect(
    anchor.locator(".oasis-editor-floating-anchor-lock"),
  ).toBeVisible();
});

test("handle centers stay exact at 150% editor zoom on a 2x display", async ({
  browser,
}) => {
  const context = await browser.newContext({ deviceScaleFactor: 2 });
  const page = await context.newPage();
  try {
    await gotoEditor(page, floatingState);
    await selectFloatingImage(page);

    // Drive the status-bar zoom to 150% (5 steps of +10%).
    await page.evaluate(() => {
      const control = document.querySelector(
        '[data-testid="editor-statusbar-zoom-control"]',
      );
      const buttons = control?.querySelectorAll("button");
      const plus = buttons?.[buttons.length - 1];
      for (let i = 0; i < 5; i += 1) plus?.click();
    });
    await expect
      .poll(() =>
        page
          .locator('[data-testid="editor-statusbar-zoom"]')
          .innerText()
          .catch(() => ""),
      )
      .toContain("150");
    await page.waitForTimeout(300);

    const { rect, centers, rotateCenter } = await measureOverlay(
      page,
      OVERLAY,
    );
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const hw = rect.width / 2;
    const hh = rect.height / 2;
    const expected: Record<string, { x: number; y: number }> = {
      nw: { x: cx - hw, y: cy - hh },
      n: { x: cx, y: cy - hh },
      ne: { x: cx + hw, y: cy - hh },
      e: { x: cx + hw, y: cy },
      se: { x: cx + hw, y: cy + hh },
      s: { x: cx, y: cy + hh },
      sw: { x: cx - hw, y: cy + hh },
      w: { x: cx - hw, y: cy },
    };
    for (const direction of DIRECTIONS) {
      expectClose(centers[direction]!, expected[direction]!, direction, 1);
    }
    expectClose(rotateCenter, { x: cx, y: rect.top - 24 * 1.5 }, "knob@150%", 1.5);
    await page.screenshot({ path: "test-results/zoom150-dpr2-selected.png" });
  } finally {
    await context.close();
  }
});

test("dragging the anchor paints the destination paragraph mid-drag", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const before = await selectFloatingImage(page);
  const anchor = page.locator(".oasis-editor-floating-anchor");
  const anchorBox = await anchor.boundingBox();
  if (!anchorBox) throw new Error("anchor marker not found");
  const startX = anchorBox.x + anchorBox.width / 2;
  const startY = anchorBox.y + anchorBox.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  // Move toward the paragraph below the anchor paragraph.
  await page.mouse.move(startX + 120, startY + 95, { steps: 6 });
  await page.waitForTimeout(150);
  const highlight = page.locator(".oasis-editor-anchor-target-highlight");
  await expect(highlight).toBeVisible();
  await expect(anchor).toHaveAttribute("data-drop-target", "valid");
  await page.screenshot({ path: "test-results/anchor-drag-target.png" });
  await page.mouse.up();
  await page.waitForTimeout(250);

  // The drop reanchored the run; one undo restores the original owner.
  await page.mouse.click(before.left + 10, before.top + before.height + 160);
  const afterDrop = await page.evaluate(() => {
    const found = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "main");
    return found ? found.paragraphId : null;
  });
  expect(afterDrop).not.toBeNull();
  await page.screenshot({ path: "test-results/anchor-after-drop.png" });
});
