import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Engine 3.1 (§7): the original user-reported defect involved a floating
 * triangle inserted into a document, then selected/resized/rotated while
 * the pointer crossed ordinary text. Engine 3.0's browser evidence used an
 * injected floating-image fixture; these tests drive the *production*
 * pipeline instead: ribbon Insert tab → Shapes gallery → triangle →
 * select → rotate → resize with the pointer over text → cursor ownership
 * → undo/redo. Rectangle and ellipse follow the same insertion path at
 * representative depth. (Shapes are floating text-box runs in this model,
 * so the ribbon path exercises the text-box interaction pipeline.)
 *
 * The fixture document already contains one floating text box, so the
 * inserted shape is identified by diffing snapshot entries before/after
 * insertion rather than by index.
 */
test.describe.configure({ timeout: 240_000 });

const floatingState: unknown = JSON.parse(
  readFileSync(
    resolve("tests/e2e/fixtures/floating-objects-state.json"),
    "utf8",
  ),
);

const TEXTBOX_OVERLAY = ".oasis-editor-textbox-selection-overlay";

type Entry = {
  paragraphId: string;
  startOffset: number;
  endOffset: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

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

async function textBoxEntries(page: Page): Promise<Entry[]> {
  return page.evaluate(() => {
    const found =
      window.__oasisCanvasDebug?.getLayoutSnapshot()?.floatingTextBoxes ?? [];
    return found.map((entry) => ({ ...entry }));
  });
}

const entryKey = (e: Entry): string =>
  `${e.paragraphId}:${e.startOffset}:${e.endOffset}`;

const centerOf = (e: Entry): Pt => ({
  x: e.left + e.width / 2,
  y: e.top + e.height / 2,
});

function nearestEntry(entries: Entry[], center: Pt): Entry | null {
  let best: Entry | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const entry of entries) {
    const c = centerOf(entry);
    const d = Math.hypot(c.x - center.x, c.y - center.y);
    if (d < bestDist) {
      best = entry;
      bestDist = d;
    }
  }
  return best;
}

async function insertShapeViaRibbon(
  page: Page,
  preset: string,
): Promise<Entry> {
  const beforeEntries = await textBoxEntries(page);
  const before = new Set(beforeEntries.map(entryKey));
  await page.getByRole("tab", { name: /Inserir/i }).click();
  await page
    .locator('[data-testid="editor-toolbar-insert-shape"]')
    .first()
    .click();
  await page.locator(`[data-testid="editor-toolbar-shape-${preset}"]`).click();
  // The layout snapshot rebuilds on hit testing, not on the insert write:
  // a neutral click forces the rebuild that makes the new entry visible.
  // (Empirically verified: without the poke the snapshot is byte-identical
  // to its pre-insertion state.)
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageRect) throw new Error("canvas editor page not found");
  await page.mouse.click(pageRect.x + 40, pageRect.y + 200);
  await expect
    .poll(async (): Promise<number> => (await textBoxEntries(page)).length, {
      timeout: 15_000,
    })
    .toBeGreaterThan(beforeEntries.length);
  const entries = await textBoxEntries(page);
  const fresh = entries.filter((entry) => !before.has(entryKey(entry)));
  if (fresh.length === 0) {
    throw new Error("inserted shape not in layout snapshot");
  }
  // Exactly one fresh entry in practice; if offsets shifted for existing
  // boxes too, the inserted shape is the fresh entry latest in document
  // order (insertion happens at the caret, after the fixture's box).
  return [...fresh].sort(
    (a, b) =>
      b.startOffset - a.startOffset || b.endOffset - a.endOffset,
  )[0]!;
}

/**
 * Re-read the inserted shape's entry: same paragraph+offsets as the
 * reference, nearest its last known center (geometry changes across
 * gestures; identity does not).
 */
async function shapeEntry(page: Page, ref: Entry): Promise<Entry | null> {
  const entries = await textBoxEntries(page);
  const sameKey = entries.filter(
    (entry): boolean => entryKey(entry) === entryKey(ref),
  );
  return nearestEntry(
    sameKey.length > 0 ? sameKey : entries,
    centerOf(ref),
  );
}

/**
 * Reads the shape entry only after a hit-test poke forces a snapshot
 * rebuild and the geometry satisfies `accept` (post-commit snapshots are
 * stale until rebuilt — same mechanism as after insertion).
 */
async function settledEntry(
  page: Page,
  ref: Entry,
  accept: (entry: Entry) => boolean,
): Promise<Entry> {
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  const viewportRect = await page
    .locator('[data-testid="editor-editor"]')
    .first()
    .boundingBox();
  if (!pageRect || !viewportRect) {
    throw new Error("canvas editor page not found");
  }
  // Keyboard caret reveal may scroll the page horizontally, so the neutral
  // poke has to stay inside the visible intersection of page and viewport.
  const visibleLeft = Math.max(pageRect.x, viewportRect.x);
  const visibleTop = Math.max(pageRect.y, viewportRect.y);
  const visibleRight = Math.min(
    pageRect.x + pageRect.width,
    viewportRect.x + viewportRect.width,
  );
  const visibleBottom = Math.min(
    pageRect.y + pageRect.height,
    viewportRect.y + viewportRect.height,
  );
  const pokeX = Math.min(
    Math.max(pageRect.x + 40, visibleLeft + 12),
    visibleRight - 12,
  );
  const pokeY = Math.min(
    Math.max(pageRect.y + 200, visibleTop + 12),
    visibleBottom - 12,
  );
  await page.mouse.click(pokeX, pokeY);
  let found: Entry | null = null;
  await expect
    .poll(
      async () => {
        found = await shapeEntry(page, ref);
        return found !== null && accept(found);
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  if (!found) throw new Error("shape entry never settled");
  return found;
}

async function selectShape(page: Page, entry: Entry): Promise<void> {
  // Insertion already selects the shape; clicking it again would enter
  // text editing and hide the chrome. Only click when some other (or no)
  // selection is showing.
  const alreadySelected = await page.evaluate(
    (args: { selector: string; cx: number; cy: number }) => {
      const el = document.querySelector<HTMLElement>(args.selector);
      if (!el || getComputedStyle(el).display === "none") return false;
      const r = el.getBoundingClientRect();
      return (
        Math.abs(r.left + r.width / 2 - args.cx) <= 2 &&
        Math.abs(r.top + r.height / 2 - args.cy) <= 2
      );
    },
    {
      selector: TEXTBOX_OVERLAY,
      cx: entry.left + entry.width / 2,
      cy: entry.top + entry.height / 2,
    },
  );
  if (!alreadySelected) {
    await page.mouse.click(
      entry.left + entry.width / 2,
      entry.top + entry.height / 2,
    );
  }
  await expect(page.locator(TEXTBOX_OVERLAY)).toBeVisible({ timeout: 15_000 });
}

type Pt = { x: number; y: number };

async function handleCenter(page: Page, direction: string): Promise<Pt> {
  const center = await page.evaluate((dir) => {
    const overlay = document.querySelector<HTMLElement>(
      ".oasis-editor-textbox-selection-overlay",
    );
    const handle = overlay?.querySelector<HTMLElement>(
      `[data-direction="${dir}"]`,
    );
    if (!handle) return null;
    const r = handle.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, direction);
  if (!center) throw new Error(`handle ${direction} not found`);
  return center;
}

async function knobCenter(page: Page): Promise<Pt> {
  const center = await page.evaluate(() => {
    const knob = document.querySelector<HTMLElement>(
      ".oasis-editor-textbox-selection-overlay .oasis-editor-rotate-handle",
    );
    if (!knob) return null;
    const r = knob.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (!center) throw new Error("rotation knob not found");
  return center;
}

async function overlayVisible(page: Page): Promise<boolean> {
  return page.evaluate((selector) => {
    const el = document.querySelector<HTMLElement>(selector);
    return !!el && getComputedStyle(el).display !== "none";
  }, TEXTBOX_OVERLAY);
}

test("floating triangle: ribbon insert, select, rotate, resize over text, undo/redo", async ({
  page,
}) => {
  await gotoEditor(page);
  const inserted = await insertShapeViaRibbon(page, "triangle");
  await selectShape(page, inserted);
  await expect(page.locator(TEXTBOX_OVERLAY)).toBeVisible();
  await expect(page.locator(".oasis-editor-floating-anchor")).toBeVisible();

  // Snapshot-oracle precision at rotation 0: every handle center coincides
  // with the corresponding frame point of the *snapshot* entry (not the
  // overlay's own rect).
  const cx = inserted.left + inserted.width / 2;
  const cy = inserted.top + inserted.height / 2;
  const hw = inserted.width / 2;
  const hh = inserted.height / 2;
  const expected: Record<string, Pt> = {
    nw: { x: cx - hw, y: cy - hh },
    n: { x: cx, y: cy - hh },
    ne: { x: cx + hw, y: cy - hh },
    e: { x: cx + hw, y: cy },
    se: { x: cx + hw, y: cy + hh },
    s: { x: cx, y: cy + hh },
    sw: { x: cx - hw, y: cy + hh },
    w: { x: cx - hw, y: cy },
  };
  for (const dir of Object.keys(expected)) {
    const c = await handleCenter(page, dir);
    expect(Math.abs(c.x - expected[dir]!.x), `${dir} x`).toBeLessThanOrEqual(
      1.5,
    );
    expect(Math.abs(c.y - expected[dir]!.y), `${dir} y`).toBeLessThanOrEqual(
      1.5,
    );
  }
  await page.screenshot({ path: "test-results/triangle-selected.png" });

  // The inserted shape sits low in the viewport (its SE handle would land
  // on the status bar); scroll it to center before rotating/resizing.
  await page.evaluate((selector) => {
    document
      .querySelector<HTMLElement>(selector)
      ?.scrollIntoView({ block: "center" });
  }, TEXTBOX_OVERLAY);
  await page.waitForTimeout(300);

  // Rotate ~30° via the knob (Alt avoids snap-guide interference). The
  // pivot is the overlay's live center (post-scroll client coords).
  const pivot = await page.evaluate((selector) => {
    const r = document.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, TEXTBOX_OVERLAY);
  if (!pivot) throw new Error("selection overlay rect unavailable");
  const knob = await knobCenter(page);
  const radius = Math.hypot(knob.x - pivot.x, knob.y - pivot.y);
  await page.keyboard.down("Alt");
  await page.mouse.move(knob.x, knob.y);
  await page.mouse.down();
  const a = Math.PI / 6;
  await page.mouse.move(
    pivot.x + radius * Math.sin(a),
    pivot.y - radius * Math.cos(a),
    { steps: 6 },
  );
  await expect.poll(() => overlayVisible(page)).toBe(true);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);
  await expect(page.locator(TEXTBOX_OVERLAY)).toBeVisible();
  await expect(page.locator(".oasis-editor-floating-anchor")).toBeVisible();

  // Resize through SE with the pointer ending over ordinary document text
  // below the shape (inside the viewport): selection, anchor and the
  // owned cursor stay in force for the whole gesture.
  const se = await handleCenter(page, "se");
  const overText = {
    x: se.x + 70,
    y: se.y + 120,
    ...(await page.evaluate(() => ({ maxY: window.innerHeight - 40 }))),
  };
  overText.y = Math.min(overText.y, overText.maxY);
  if (!overText) throw new Error("selection overlay rect unavailable");
  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 50, se.y + 30, { steps: 5 });
  await page.waitForTimeout(80);
  expect(await overlayVisible(page)).toBe(true);
  await page.mouse.move(overText.x, overText.y, { steps: 6 });
  await page.waitForTimeout(120);
  const mid = await page.evaluate((pt: Pt) => {
    const target = document.elementFromPoint(pt.x, pt.y);
    const rule =
      document.querySelector("style[data-oasis-interaction-cursor]")
        ?.textContent ?? "";
    const match = rule.match(/cursor:\s*([^;!]+)/);
    return {
      cursorAtPoint: target ? getComputedStyle(target).cursor : "?",
      ruleCursor: match ? match[1]!.trim() : null,
      anchor: !!document.querySelector(".oasis-editor-floating-anchor"),
    };
  }, overText);
  expect(mid.ruleCursor, "owned cursor rule installed").not.toBeNull();
  expect(mid.ruleCursor).not.toBe("text");
  expect(mid.cursorAtPoint, "computed cursor follows the owned rule").toBe(
    mid.ruleCursor,
  );
  expect(mid.anchor).toBe(true);
  expect(await overlayVisible(page)).toBe(true);
  await page.screenshot({ path: "test-results/triangle-mid-resize.png" });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);
  await expect(page.locator(TEXTBOX_OVERLAY)).toBeVisible();

  const changed = (e: Entry): boolean =>
    Math.abs(e.width - inserted.width) > 5 ||
    Math.abs(e.height - inserted.height) > 5;
  const afterResize = await settledEntry(page, inserted, changed);
  expect(changed(afterResize)).toBe(true);

  // Undo restores the pre-resize size and the selection (history states
  // carry the object selection); redo reapplies the size. The settling
  // pokes below collapse the selection to force snapshot rebuilds, so the
  // selection assertion happens immediately after the undo press.
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(300);
  await expect(page.locator(TEXTBOX_OVERLAY)).toBeVisible();
  const restored = (e: Entry): boolean =>
    Math.abs(e.width - inserted.width) <= 2 &&
    Math.abs(e.height - inserted.height) <= 2;
  const undone = await settledEntry(page, afterResize, restored);
  expect(restored(undone)).toBe(true);
  await page.keyboard.press("Control+Shift+z");
  const redone = await settledEntry(page, undone, changed);
  expect(changed(redone)).toBe(true);
});

test("floating rectangle: ribbon insert, select, resize, undo", async ({
  page,
}) => {
  await gotoEditor(page);
  const inserted = await insertShapeViaRibbon(page, "rect");
  await selectShape(page, inserted);
  const e = await handleCenter(page, "e");
  await page.keyboard.down("Alt");
  await page.mouse.move(e.x, e.y);
  await page.mouse.down();
  await page.mouse.move(e.x + 45, e.y, { steps: 5 });
  expect(await overlayVisible(page)).toBe(true);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);

  const grown = await settledEntry(
    page,
    inserted,
    (e) => e.width > inserted.width + 20,
  );
  expect(grown.width).toBeGreaterThan(inserted.width + 20);
  await page.keyboard.press("Control+z");
  const undone = await settledEntry(
    page,
    grown,
    (e) => Math.abs(e.width - inserted.width) <= 2,
  );
  expect(Math.abs((undone?.width ?? -1) - inserted.width)).toBeLessThanOrEqual(
    2,
  );
});

test("floating ellipse: ribbon insert, select, rotate handle present", async ({
  page,
}) => {
  await gotoEditor(page);
  const inserted = await insertShapeViaRibbon(page, "ellipse");
  await selectShape(page, inserted);
  await expect(page.locator(TEXTBOX_OVERLAY)).toBeVisible();
  await expect(page.locator(".oasis-editor-floating-anchor")).toBeVisible();
  const knob = await knobCenter(page);
  expect(Number.isFinite(knob.x)).toBe(true);
  for (const dir of ["nw", "ne", "se", "sw", "n", "e", "s", "w"]) {
    const c = await handleCenter(page, dir);
    expect(Number.isFinite(c.x), dir).toBe(true);
  }
  await page.screenshot({ path: "test-results/ellipse-selected.png" });
});
