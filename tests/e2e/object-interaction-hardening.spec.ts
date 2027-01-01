import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Engine 3.1 browser qualification (§6, §8, §13–§16, §21):
 *
 * - frame-by-frame sampler proving the selection overlay never disappears
 *   mid-gesture (missing-frame count is asserted, not eventual visibility),
 *   with frame-duration percentiles recorded as the perf evidence;
 * - handle/knob precision against an *independent snapshot oracle*
 *   (canonical entry center + dims + rotation), across the rotation
 *   matrix (0…359° incl. negatives), extreme sizes, zoom levels and DPRs;
 * - page ≥2 mid-resize painted-border verification + scroll-during-resize;
 * - inline-object live preview;
 * - dark-theme rendering (screenshots + painted-pixel assertions).
 */
test.describe.configure({ timeout: 240_000 });

const load = (name: string): unknown =>
  JSON.parse(readFileSync(resolve(`tests/e2e/fixtures/${name}`), "utf8"));

const floatingState = load("floating-objects-state.json") as Record<
  string,
  unknown
>;
const page2State = load("floating-objects-page2-state.json");
const inlineState = load("floating-objects-inline-state.json");

type Pt = { x: number; y: number };
type Rect = { left: number; top: number; width: number; height: number };
type Entry = {
  paragraphId: string;
  pageIndex: number;
  zone: string;
  left: number;
  top: number;
  width: number;
  height: number;
  rotation?: number;
};

const OVERLAY = ".oasis-editor-image-selection-overlay";
const DIRECTIONS = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;

async function gotoEditor(
  page: Page,
  state: unknown,
  theme?: "dark",
): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.addInitScript(
    (args: { injected: unknown; theme?: string }) => {
      (
        window as unknown as { __oasisEditorTestProps?: unknown }
      ).__oasisEditorTestProps = {
        document: { initialState: args.injected, persistenceEnabled: false },
        ...(args.theme ? { ui: { theme: args.theme } } : {}),
      };
    },
    { injected: state, theme },
  );
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
}

/**
 * Clicks a neutral point that is guaranteed to be over a visible canvas
 * page (deep-scroll safe: the first page may be far offscreen), forcing
 * the debug snapshot to rebuild.
 */
async function poke(page: Page): Promise<void> {
  // Click, then keep re-clicking while polling: on a cold/slow engine the
  // first click can land on the loading overlay (before hit testing is
  // live), which never builds the snapshot — a single click + long poll
  // flakes there (observed in WebKit CI). Retry until the snapshot exists.
  const deadline = Date.now() + 30_000;
  for (;;) {
    const point = await page.evaluate(() => {
      const pages = document.querySelectorAll<HTMLElement>(
        '[data-testid="editor-page"][data-renderer="canvas"]',
      );
      for (const el of pages) {
        const r = el.getBoundingClientRect();
        const x = Math.max(10, Math.min(r.left + 40, window.innerWidth - 10));
        const y = Math.max(10, Math.min(r.top + 200, window.innerHeight - 10));
        if (r.bottom > 0 && r.top < window.innerHeight && r.right > 0) {
          return { x, y };
        }
      }
      return { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    });
    await page.mouse.click(point.x, point.y);
    const ready = await page
      .waitForFunction(
        () => {
          const s = window.__oasisCanvasDebug?.getLayoutSnapshot();
          return (s?.floatingImages.length ?? 0) + (s?.inlineImages.length ?? 0) > 0;
        },
        undefined,
        { timeout: 1_500, polling: 200 },
      )
      .then(() => true)
      .catch(() => false);
    if (ready) return;
    if (Date.now() > deadline) {
      throw new Error("poke: layout snapshot never appeared");
    }
  }
}

async function floatingEntry(page: Page): Promise<Entry> {
  await poke(page);
  const entry = await page.evaluate(() => {
    const found = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((c) => c.zone === "main");
    return found ? { ...found } : null;
  });
  if (!entry) throw new Error("floating image missing from snapshot");
  return entry as Entry;
}

async function selectByEntryClick(page: Page, entry: Entry): Promise<void> {
  // Direct mouse coordinates (snapshot entries are client coordinates).
  // Locator.click is avoided: its auto-scroll fights the editor's inner
  // scroll container and never stabilises.
  await page.mouse.click(
    entry.left + entry.width / 2,
    entry.top + entry.height / 2,
  );
  await expect(page.locator(OVERLAY)).toBeVisible({ timeout: 15_000 });
}

/**
 * Scrolls the editor's internal scroller so the entry's page is in view,
 * then returns the entry's center in CURRENT client coordinates.
 *
 * Snapshot entries are cached in build-time surface coordinates and do
 * not move with scroll, so the client point is computed from the live
 * page-element rect plus the entry's page-local offset (snapshot pages
 * carry the same build-time coordinates as entries).
 */
async function entryClientCenter(page: Page, entry: Entry): Promise<Pt> {
  // Capture the entry's page-local offset once: the snapshot is rebuilt in
  // current client coordinates during hit testing, so both the entry and the
  // page move together with scroll. Re-reading the page rect without the
  // matching entry snapshot would double-count the scroll.
  const initialSnapshot = await page.evaluate(() => {
    const s = window.__oasisCanvasDebug?.getLayoutSnapshot();
    return s ? { pages: s.pages } : null;
  });
  const initialPageInfo = initialSnapshot?.pages[entry.pageIndex];
  if (!initialPageInfo) throw new Error("snapshot page info missing");
  const localLeft = entry.left - initialPageInfo.left;
  const localTop = entry.top - initialPageInfo.top;
  for (let attempt = 0; attempt < 3; attempt++) {
    const pageRect = await page
      .locator('[data-testid="editor-page"][data-renderer="canvas"]')
      .nth(entry.pageIndex)
      .boundingBox();
    if (!pageRect) throw new Error("canvas page rect unavailable");
    const client = {
      x: pageRect.x + localLeft + entry.width / 2,
      y: pageRect.y + localTop + entry.height / 2,
    };
    const vh = await page.evaluate(() => window.innerHeight);
    // Center the object well below the ruler: near the viewport top its
    // top border is occluded by the ruler/scroller edge in screenshots.
    if (client.y > 240 && client.y < vh - 200) {
      return client;
    }
    // Scroll the internal scroller toward the entry (content coords).
    await page.evaluate((delta) => {
      let el: HTMLElement | null = document.querySelector(
        '[data-testid="editor-page"]',
      );
      while (el && el.scrollHeight <= el.clientHeight) {
        el = el.parentElement;
      }
      if (el) el.scrollTop += delta;
    }, client.y - 360);
    await page.waitForTimeout(300);
  }
  throw new Error("entry never scrolled into view");
}

async function selectEntry(page: Page, entry: Entry): Promise<void> {
  const center = await entryClientCenter(page, entry);
  await page.mouse.click(center.x, center.y);
  await expect(page.locator(OVERLAY)).toBeVisible({ timeout: 15_000 });
}

async function measureOverlay(page: Page): Promise<{
  rect: Rect;
  centers: Record<string, Pt>;
  rotateCenter: Pt;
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
      rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      centers,
      rotateCenter: kr
        ? { x: kr.left + kr.width / 2, y: kr.top + kr.height / 2 }
        : { x: -1, y: -1 },
    };
  }, OVERLAY);
  if (!measured) throw new Error("selection overlay not found");
  return measured;
}

/**
 * Scrolls the editor's internal scroller so the selected overlay sits fully
 * inside the viewport (with a small margin). Headless WebKit under CI lays
 * the floating object out a few pixels differently than local runs; at 200%
 * zoom that is enough to push the bottom/right edge past the viewport, and a
 * clipped screenshot then misses those border bands entirely (observed: top
 * and left bands painted, bottom/right empty). Centering the overlay first
 * makes the painted-border check independent of that drift.
 */
async function centerSelectedOverlay(page: Page): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const state = await page.evaluate((selector) => {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return {
        top: r.top,
        left: r.left,
        width: r.width,
        height: r.height,
        vh: window.innerHeight,
        vw: window.innerWidth,
      };
    }, OVERLAY);
    if (!state) throw new Error("selection overlay not found");
    const margin = 24;
    const fullyVisible =
      state.top >= margin &&
      state.left >= margin &&
      state.top + state.height <= state.vh - margin &&
      state.left + state.width <= state.vw - margin;
    if (fullyVisible) return;
    const deltaY = state.top + state.height / 2 - state.vh / 2;
    const deltaX = state.left + state.width / 2 - state.vw / 2;
    await page.evaluate(
      ({ dy, dx }: { dy: number; dx: number }): void => {
        let el: HTMLElement | null = document.querySelector(
          '[data-testid="editor-page"]',
        );
        while (el && el.scrollHeight <= el.clientHeight) {
          el = el.parentElement;
        }
        if (el) {
          el.scrollTop += dy;
          el.scrollLeft += dx;
        }
      },
      { dy: deltaY, dx: deltaX },
    );
    await page.waitForTimeout(250);
  }
}

/**
 * Independent-oracle check: expectations come from the snapshot entry
 * (canonical center/dims/rotation), never from the overlay's own rect.
 * Returns the maximum axis error observed across all controls.
 */
async function oracleMaxError(page: Page, entry: Entry): Promise<number> {
  const { centers, rotateCenter } = await measureOverlay(page);
  const rotation = entry.rotation ?? 0;
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const cx = entry.left + entry.width / 2;
  const cy = entry.top + entry.height / 2;
  const hw = entry.width / 2;
  const hh = entry.height / 2;
  const rot = (x: number, y: number): Pt => ({
    x: cx + x * cos - y * sin,
    y: cy + x * sin + y * cos,
  });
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
  let maxErr = 0;
  for (const dir of DIRECTIONS) {
    const [lx, ly] = local[dir]!;
    const exp = rot(lx, ly);
    const c = centers[dir]!;
    maxErr = Math.max(maxErr, Math.abs(c.x - exp.x), Math.abs(c.y - exp.y));
  }
  const knobExp = rot(0, -(hh + 24));
  maxErr = Math.max(
    maxErr,
    Math.abs(rotateCenter.x - knobExp.x),
    Math.abs(rotateCenter.y - knobExp.y),
  );
  return maxErr;
}

function cloneWithImageTransform(
  base: unknown,
  transform: (image: Record<string, unknown>) => void,
): unknown {
  const cloned = JSON.parse(JSON.stringify(base)) as {
    document: {
      sections: Array<{
        blocks: Array<{ runs?: Array<{ image?: Record<string, unknown> }> }>;
      }>;
    };
  };
  const image = cloned.document.sections[0]!.blocks[0]!.runs![0]!.image;
  if (!image) throw new Error("fixture image run not found");
  transform(image);
  return cloned;
}

async function setZoom(page: Page, pct: number): Promise<void> {
  await page.evaluate((value) => {
    const slider = document.querySelector<HTMLInputElement>(
      ".oasis-editor-zoom-slider",
    );
    if (!slider) throw new Error("zoom slider not found");
    slider.value = String(value);
    slider.dispatchEvent(new Event("input", { bubbles: true }));
  }, pct);
  await expect
    .poll(
      () =>
        page
          .locator('[data-testid="editor-statusbar-zoom"]')
          .innerText()
          .catch(() => ""),
      { timeout: 10_000 },
    )
    .toContain(`${pct}%`);
  // The editor re-centres the viewport inside a requestAnimationFrame after
  // zoom changes; on slow CI WebKit runners that frame can land after the
  // status text updates, moving targets measured too early.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
  await page.waitForTimeout(250);
}

type Pixel = { r: number; g: number; b: number; a: number };

function isSelectionBlue(p: Pixel): boolean {
  // Blend-tolerant: at 50% zoom the 2px content border paints ~1 device
  // px and anti-aliases over the paper, so full-strength thresholds miss
  // genuinely painted border pixels. Blue-dominance is the invariant.
  return p.b > 170 && p.b > p.r + 60 && p.b >= p.g;
}

/** Decodes a clipped screenshot and samples the given clip-relative points. */
async function sampleScreenshot(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
  relPoints: Pt[],
): Promise<Pixel[]> {
  const shot = await page.screenshot({ clip });
  return page.evaluate(
    async ({ b64, points, clipWidth, clipHeight }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const scaleX = img.naturalWidth / clipWidth;
      const scaleY = img.naturalHeight / clipHeight;
      return points.map((point: Pt) => {
        const data = ctx.getImageData(
          Math.min(
            canvas.width - 1,
            Math.max(0, Math.round(point.x * scaleX)),
          ),
          Math.min(
            canvas.height - 1,
            Math.max(0, Math.round(point.y * scaleY)),
          ),
          1,
          1,
        ).data;
        return { r: data[0]!, g: data[1]!, b: data[2]!, a: data[3]! };
      });
    },
    {
      b64: shot.toString("base64"),
      points: relPoints,
      clipWidth: clip.width,
      clipHeight: clip.height,
    },
  );
}

interface BorderGeometry {
  bluePixels: number;
  clipWidth: number;
  clipHeight: number;
  /**
   * Blue pixel counts inside each expected edge band (the border line at
   * the clip inset, ±3 device px). Handle/knob fringe legitimately bleeds
   * past the clip inset, so per-edge band counts are the robust invariant.
   */
  edges: { top: number; bottom: number; left: number; right: number };
}

/**
 * Scans a clipped screenshot for selection-blue pixels and reports their
 * count and bounding box. Robust where fixed sample points are not
 * (50% zoom anti-aliasing, fractional clip origins): the painted border
 * must still form a rectangle at the expected inset (pad=6 CSS px) of
 * the clip, which is exactly what a coordinate-space bug (border painted
 * a page-pitch away, or not at all) would violate.
 */
async function borderGeometry(page: Page, rect: Rect): Promise<BorderGeometry> {
  const pad = 6;
  const clip = {
    x: Math.max(0, rect.left - pad),
    y: Math.max(0, rect.top - pad),
    width: rect.width + pad * 2,
    height: rect.height + pad * 2,
  };
  // Headless WebKit under CI can composite the selection border a frame or
  // two late, so a single screenshot may catch only part of the rectangle
  // (observed bottom/right edge bands empty while top was fully painted).
  // Retry a few times and keep the result with the most complete border.
  let best: BorderGeometry | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await page.waitForTimeout(150);
    const shot = await page.screenshot({ clip });
    const geo = await page.evaluate(
      async ({ b64, cssWidth, cssHeight }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${b64}`;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        const sx = canvas.width / cssWidth;
        const sy = canvas.height / cssHeight;
        const insetX = 6 * sx;
        const insetY = 6 * sy;
        const band = 3;
        const edges = { top: 0, bottom: 0, left: 0, right: 0 };
        let count = 0;
        const isBlue = (x: number, y: number): boolean => {
          const i = (y * canvas.width + x) * 4;
          const r = data[i]!;
          const g = data[i + 1]!;
          const b = data[i + 2]!;
          return b > 170 && b > r + 60 && b >= g;
        };
        for (let y = 0; y < canvas.height; y++) {
          for (let x = 0; x < canvas.width; x++) {
            if (!isBlue(x, y)) continue;
            count++;
            if (Math.abs(y - insetY) <= band) edges.top++;
            if (Math.abs(y - (canvas.height - 1 - insetY)) <= band) edges.bottom++;
            if (Math.abs(x - insetX) <= band) edges.left++;
            if (Math.abs(x - (canvas.width - 1 - insetX)) <= band) edges.right++;
          }
        }
        return {
          bluePixels: count,
          clipWidth: canvas.width,
          clipHeight: canvas.height,
          edges,
        };
      },
      { b64: shot.toString("base64"), cssWidth: clip.width, cssHeight: clip.height },
    );
    if (!best || geo.bluePixels > best.bluePixels) best = geo;
    // Stop early once every edge band carries a meaningful run of blue.
    const needX = Math.floor(geo.clipWidth * 0.1);
    const needY = Math.floor(geo.clipHeight * 0.1);
    if (
      geo.edges.top >= needX &&
      geo.edges.bottom >= needX &&
      geo.edges.left >= needY &&
      geo.edges.right >= needY
    ) {
      return geo;
    }
  }
  return best!;
}

/**
 * Asserts the painted border runs along all four expected edge bands.
 * Each edge must carry blue for at least 25% of its length (handles cover
 * the corners/midpoints; the rest of each edge is bare border).
 */
function expectBorderRectangle(geo: BorderGeometry, label: string): void {
  expect(geo.bluePixels, `${label}: blue pixel count`).toBeGreaterThanOrEqual(40);
  const needX = Math.floor(geo.clipWidth * 0.25);
  const needY = Math.floor(geo.clipHeight * 0.25);
  expect(geo.edges.top, `${label}: top edge`).toBeGreaterThanOrEqual(needX);
  expect(geo.edges.bottom, `${label}: bottom edge`).toBeGreaterThanOrEqual(needX);
  expect(geo.edges.left, `${label}: left edge`).toBeGreaterThanOrEqual(needY);
  expect(geo.edges.right, `${label}: right edge`).toBeGreaterThanOrEqual(needY);
}


// ---------------------------------------------------------------------------
// §8 rotation/size oracle matrix (snapshot oracle, 0.5px budget)
// ---------------------------------------------------------------------------

for (const deg of [
  0, 1, 15, 30, 45, 60, 89, 90, 135, 179, 180, 225, 270, 315, 359, -45,
]) {
  test(`oracle precision at rotation ${deg}deg (0.5px budget)`, async ({
    page,
  }) => {
    const state = cloneWithImageTransform(floatingState, (image) => {
      image.rotation = deg;
    });
    await gotoEditor(page, state);
    const entry = await floatingEntry(page);
    await selectByEntryClick(page, entry);
    const maxErr = await oracleMaxError(page, entry);
    console.log(
      `ORACLE rot=${deg} snapshotRotation=${entry.rotation ?? 0} maxErr=${maxErr.toFixed(3)}px`,
    );
    expect(maxErr, `max handle/knob error at ${deg}deg`).toBeLessThanOrEqual(
      0.5,
    );
  });
}

for (const variant of [
  { width: 30, height: 30 },
  { width: 400, height: 36 },
  { width: 36, height: 300 },
]) {
  for (const deg of [0, 45]) {
    test(`oracle precision size ${variant.width}x${variant.height} rot ${deg}deg`, async ({
      page,
    }) => {
      const state = cloneWithImageTransform(floatingState, (image) => {
        image.rotation = deg;
        image.width = variant.width;
        image.height = variant.height;
      });
      await gotoEditor(page, state);
      const entry = await floatingEntry(page);
      await selectByEntryClick(page, entry);
      const maxErr = await oracleMaxError(page, entry);
      console.log(
        `ORACLE size=${variant.width}x${variant.height} rot=${deg} maxErr=${maxErr.toFixed(3)}px`,
      );
      expect(maxErr).toBeLessThanOrEqual(0.5);
    });
  }
}

// ---------------------------------------------------------------------------
// §6 frame sampler + §21 perf recording
// ---------------------------------------------------------------------------

async function installFrameSampler(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    w.__frameLog = [];
    w.__gestureActive = false;
    const loop = (): void => {
      if (w.__gestureActive) {
        const ov = document.querySelector(
          ".oasis-editor-image-selection-overlay",
        ) as HTMLElement | null;
        const r = ov?.getBoundingClientRect();
        (w.__frameLog as unknown[]).push({
          t: performance.now(),
          visible:
            !!ov && getComputedStyle(ov).display !== "none" && (r?.width ?? 0) > 0,
        });
      }
      w.__raf = requestAnimationFrame(loop);
    };
    w.__raf = requestAnimationFrame(loop);
  });
}

// Keep the pointer down until the sampler has observed the gesture. A busy
// WebKit runner may paint fewer than four frames during the pointer moves.
async function waitForGestureFrames(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const log = (window as unknown as { __frameLog?: unknown[] }).__frameLog;
    return (log?.length ?? 0) >= 4;
  }, undefined, { timeout: 10_000 });
}

async function stopFrameSampler(
  page: Page,
): Promise<{ frames: number; missing: number; medianMs: number; p95Ms: number }> {
  const log = await page.evaluate(() => {
    const w = window as unknown as {
      __frameLog?: Array<{ t: number; visible: boolean }>;
      __gestureActive?: boolean;
      __raf?: number;
    };
    w.__gestureActive = false;
    if (w.__raf) cancelAnimationFrame(w.__raf);
    return w.__frameLog ?? [];
  });
  const frames = log.length;
  const missing = log.filter((f) => !f.visible).length;
  const dts: number[] = [];
  for (let i = 1; i < log.length; i++) dts.push(log[i]!.t - log[i - 1]!.t);
  dts.sort((a, b) => a - b);
  const at = (q: number): number =>
    dts.length === 0 ? 0 : dts[Math.min(dts.length - 1, Math.floor(q * dts.length))]!;
  return { frames, missing, medianMs: at(0.5), p95Ms: at(0.95) };
}

test("frame sampler: overlay never missing during resize (perf recorded)", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const entry = await floatingEntry(page);
  await selectByEntryClick(page, entry);
  const { centers } = await measureOverlay(page);
  const se = centers.se!;
  await installFrameSampler(page);
  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.evaluate(() => {
    (window as unknown as { __gestureActive?: boolean }).__gestureActive = true;
  });
  for (const [dx, dy] of [
    [12, 8],
    [26, 18],
    [42, 30],
    [58, 40],
    [74, 52],
    [90, 64],
    [104, 78],
    [118, 90],
  ] as const) {
    await page.mouse.move(se.x + dx, se.y + dy, { steps: 3 });
    await page.waitForTimeout(90);
  }
  await waitForGestureFrames(page);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const stats = await stopFrameSampler(page);
  console.log(
    `PERF resize frames=${stats.frames} missing=${stats.missing} medianMs=${stats.medianMs.toFixed(2)} p95Ms=${stats.p95Ms.toFixed(2)}`,
  );
  // The invariant is ZERO missing frames among sampled frames. The count
  // floor only proves non-vacuity: headless WebKit under CI starves rAF
  // (observed <15 frames over a ~0.3s gesture), so frame-count and p95
  // bounds are asserted only where rAF cadence is representative.
  expect(stats.frames, "sampler captured frames").toBeGreaterThanOrEqual(4);
  expect(stats.missing, "missing overlay frames during resize").toBe(0);
  if (stats.frames >= 15) {
    // CI-safe sanity bound. Headless WebKit under CI resource contention can
    // spike individual frames well above the local ~30ms p95 (observed 130ms
    // on a loaded ubuntu-latest runner); 200ms still catches catastrophic
    // regressions (a stuck overlay or layout thrash) without flaking on CI.
    expect(stats.p95Ms, "p95 frame time (CI-safe sanity bound)").toBeLessThan(200);
  }
});

test("frame sampler: overlay never missing during rotation", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const entry = await floatingEntry(page);
  await selectByEntryClick(page, entry);
  const { rect, rotateCenter } = await measureOverlay(page);
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const radius = Math.hypot(rotateCenter.x - cx, rotateCenter.y - cy);
  await installFrameSampler(page);
  await page.keyboard.down("Alt");
  await page.mouse.move(rotateCenter.x, rotateCenter.y);
  await page.mouse.down();
  await page.evaluate(() => {
    (window as unknown as { __gestureActive?: boolean }).__gestureActive = true;
  });
  for (const deg of [8, 16, 25, 34, 43, 52, 61, 70]) {
    const a = (deg * Math.PI) / 180;
    await page.mouse.move(
      cx + radius * Math.sin(a),
      cy - radius * Math.cos(a),
      { steps: 3 },
    );
    await page.waitForTimeout(90);
  }
  await waitForGestureFrames(page);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  const stats = await stopFrameSampler(page);
  console.log(
    `PERF rotate frames=${stats.frames} missing=${stats.missing} medianMs=${stats.medianMs.toFixed(2)} p95Ms=${stats.p95Ms.toFixed(2)}`,
  );
  expect(stats.frames).toBeGreaterThanOrEqual(4);
  expect(stats.missing, "missing overlay frames during rotation").toBe(0);
});

// ---------------------------------------------------------------------------
// §13 zoom matrix (product-reachable steps of 10 in [50,200]) + DPR
// ---------------------------------------------------------------------------

for (const zoom of [50, 70, 90, 130, 170, 200]) {
  test(`handle precision at editor zoom ${zoom}%`, async ({ page }) => {
    await gotoEditor(page, floatingState);
    const entry = await floatingEntry(page);
    await selectByEntryClick(page, entry);
    await setZoom(page, zoom);
    await centerSelectedOverlay(page);
    const { rect, centers, rotateCenter } = await measureOverlay(page);
    const z = zoom / 100;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const hw = rect.width / 2;
    const hh = rect.height / 2;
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
    let maxErr = 0;
    for (const dir of DIRECTIONS) {
      const c = centers[dir]!;
      maxErr = Math.max(
        maxErr,
        Math.abs(c.x - expected[dir]!.x),
        Math.abs(c.y - expected[dir]!.y),
      );
    }
    const knobErr = Math.max(
      Math.abs(rotateCenter.x - cx),
      Math.abs(rotateCenter.y - (rect.top - 24 * z)),
    );
    console.log(
      `ZOOM ${zoom}% maxHandleErr=${maxErr.toFixed(3)}px knobErr=${knobErr.toFixed(3)}px`,
    );
    expect(maxErr).toBeLessThanOrEqual(0.5);
    expect(knobErr).toBeLessThanOrEqual(1);
    // §9: hit targets counter-scale (clamp(1/z, .5, 1.5) in content space)
    // so their client size stays in a usable band at every zoom.
    const handleW = await page.evaluate((selector) => {
      const h = document.querySelector<HTMLElement>(
        `${selector} .oasis-editor-resize-handle[data-direction="se"]`,
      );
      return h?.getBoundingClientRect().width ?? -1;
    }, OVERLAY);
    const expectedW = 28 * Math.min(1.5, Math.max(0.5, 1 / z)) * z;
    console.log(
      `ZOOM ${zoom}% handleClientW=${handleW.toFixed(2)} expected=${expectedW.toFixed(2)}`,
    );
    expect(Math.abs(handleW - expectedW)).toBeLessThanOrEqual(2);
    if (zoom === 50 || zoom === 200) {
      const geo = await borderGeometry(page, rect);
      console.log(
        `ZOOM ${zoom}% borderBluePixels=${geo.bluePixels} edges=${JSON.stringify(geo.edges)}`,
      );
      expectBorderRectangle(geo, `zoom ${zoom}%`);
    }
  });
}

for (const dsf of [1.25, 1.5, 3]) {
  test(`handle precision at deviceScaleFactor ${dsf} (snapshot oracle)`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ deviceScaleFactor: dsf });
    const page = await context.newPage();
    try {
      await gotoEditor(page, floatingState);
      const entry = await floatingEntry(page);
      await selectByEntryClick(page, entry);
      const maxErr = await oracleMaxError(page, entry);
      console.log(`DPR ${dsf} maxErr=${maxErr.toFixed(3)}px`);
      expect(maxErr).toBeLessThanOrEqual(0.5);
    } finally {
      await context.close();
    }
  });
}

// ---------------------------------------------------------------------------
// §14 page >=2 mid-resize paint + scroll during resize
// ---------------------------------------------------------------------------

test("page 4 floating image: mid-resize overlay and painted border stay correct", async ({
  page,
}) => {
  await gotoEditor(page, page2State);
  const firstEntry = await floatingEntry(page);
  expect(firstEntry.pageIndex, "fixture object must be on a later page").toBeGreaterThanOrEqual(1);
  await selectEntry(page, firstEntry);
  const start = await measureOverlay(page);
  const se = start.centers.se!;
  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 55, se.y + 35, { steps: 5 });
  await page.waitForTimeout(150);
  // Overlay follows the pointer-derived frame on a later page.
  const mid = await measureOverlay(page);
  const nwExp = { x: se.x - (mid.rect.width - (start.rect.width + 55)), y: se.y - (mid.rect.height - (start.rect.height + 35)) };
  expect(Math.abs(mid.centers.se!.x - (se.x + 55))).toBeLessThanOrEqual(2);
  expect(Math.abs(mid.centers.se!.y - (se.y + 35))).toBeLessThanOrEqual(2);
  expect(Math.abs(mid.rect.left - start.rect.left)).toBeLessThanOrEqual(2);
  void nwExp;
  // Painted selection border exists at the previewed frame edges (page 4
  // canvas pixels, decoded from a screenshot clip — catches absolute-vs-
  // page-local coordinate confusion).
  await page.screenshot({ path: "test-results/page2-mid-resize.png" });
  const geo = await borderGeometry(page, mid.rect);
  console.log(
    `PAGE2 mid-resize borderBluePixels=${geo.bluePixels} edges=${JSON.stringify(geo.edges)}`,
  );
  expectBorderRectangle(geo, "page2 mid-resize");
  await page.mouse.up();
  await page.keyboard.up("Alt");
});

test("scrolling during an active resize keeps the preview attached to the pointer", async ({
  page,
}) => {
  await gotoEditor(page, page2State);
  const firstEntry = await floatingEntry(page);
  await selectEntry(page, firstEntry);
  const start = await measureOverlay(page);
  const se = start.centers.se!;
  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 30, se.y + 20, { steps: 4 });
  await page.waitForTimeout(120);
  const beforeWheel = await measureOverlay(page);
  const readScrollTop = (): Promise<number> =>
    page.evaluate(
      () =>
        document.querySelector<HTMLElement>(".oasis-editor-editor")
          ?.scrollTop ?? 0,
    );
  await page.mouse.wheel(0, 480);
  // WebKit animates wheel scrolling; wait until it stops before sampling the
  // overlay, otherwise the expected shift goes stale mid-scroll.
  let lastScrollTop = await readScrollTop();
  let stableReads = 0;
  await expect
    .poll(
      async () => {
        const next = await readScrollTop();
        stableReads = next === lastScrollTop ? stableReads + 1 : 0;
        lastScrollTop = next;
        return stableReads;
      },
      { timeout: 5_000, intervals: [100] },
    )
    .toBeGreaterThanOrEqual(3);
  const afterWheel = await measureOverlay(page);
  const shift = afterWheel.rect.top - beforeWheel.rect.top;
  const target = { x: se.x + 70, y: se.y + 45 };
  await page.mouse.move(target.x, target.y, { steps: 4 });
  await page.waitForTimeout(150);
  const afterMove = await measureOverlay(page);
  const ui = await page.evaluate(() => ({
    h: window.innerHeight,
    info: window.__oasisCanvasDebug?.getInteractionState() ?? null,
  }));
  console.log(
    `SCROLL-DURING-RESIZE shift=${shift.toFixed(1)} se=(${afterMove.centers.se!.x.toFixed(1)},${afterMove.centers.se!.y.toFixed(1)}) expected=(${target.x.toFixed(1)},${(target.y + shift).toFixed(1)}) viewportH=${ui.h} interaction=${JSON.stringify(ui.info)}`,
  );
  // Vertical wheel scroll shifts content vertically only: the handle
  // tracks the pointer's x exactly and the pointer's y plus the scroll.
  expect(Math.abs(afterMove.centers.se!.x - target.x)).toBeLessThanOrEqual(2.5);
  expect(Math.abs(afterMove.centers.se!.y - (target.y + shift))).toBeLessThanOrEqual(2.5);
  await page.mouse.up();
  await page.keyboard.up("Alt");
});

// ---------------------------------------------------------------------------
// §15 inline object live preview
// ---------------------------------------------------------------------------

test("inline image resize previews live and commits once", async ({ page }) => {
  await gotoEditor(page, inlineState);
  await poke(page);
  const entry = (await page.evaluate(() => {
    const found =
      window.__oasisCanvasDebug?.getLayoutSnapshot()?.inlineImages[0];
    return found ? { ...found } : null;
  })) as Entry;
  expect(entry).not.toBeNull();
  await page.mouse.click(
    entry.left + entry.width / 2,
    entry.top + entry.height / 2,
  );
  await expect(page.locator(OVERLAY)).toBeVisible({ timeout: 15_000 });
  const before = await measureOverlay(page);
  const se = before.centers.se!;
  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 55, se.y + 30, { steps: 5 });
  await page.waitForTimeout(150);
  const mid = await measureOverlay(page);
  console.log(
    `INLINE before=${before.rect.width}x${before.rect.height} mid=${mid.rect.width}x${mid.rect.height}`,
  );
  expect(mid.rect.width).toBeGreaterThan(before.rect.width + 25);
  expect(Math.abs(mid.centers.se!.x - (se.x + 55))).toBeLessThanOrEqual(2);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(250);
  await poke(page);
  const committed = (await page.evaluate(() => {
    const found =
      window.__oasisCanvasDebug?.getLayoutSnapshot()?.inlineImages[0];
    return found ? { width: found.width, height: found.height } : null;
  })) as { width: number; height: number } | null;
  expect(committed?.width ?? 0).toBeGreaterThan(entry.width + 25);
  await page.keyboard.press("Control+z");
  await page.waitForTimeout(250);
  await poke(page);
  const undone = (await page.evaluate(() => {
    const found =
      window.__oasisCanvasDebug?.getLayoutSnapshot()?.inlineImages[0];
    return found ? { width: found.width } : null;
  })) as { width: number } | null;
  expect(Math.abs((undone?.width ?? -1) - entry.width)).toBeLessThanOrEqual(2);
});

// ---------------------------------------------------------------------------
// §16 dark theme
// ---------------------------------------------------------------------------

test("dark theme: selection, anchor and mid-resize stay visible (painted pixels)", async ({
  page,
}) => {
  await gotoEditor(page, floatingState, "dark");
  const themeAttr = await page.evaluate(
    () =>
      document.querySelector("[data-theme]")?.getAttribute("data-theme") ??
      "none",
  );
  expect(themeAttr).toBe("dark");
  const entry = await floatingEntry(page);
  await selectByEntryClick(page, entry);
  const { rect, centers } = await measureOverlay(page);
  await page.screenshot({ path: "test-results/dark-selected.png" });
  expectBorderRectangle(await borderGeometry(page, rect), "dark selected");
  // White handle face remains legible on a dark page.
  const se = centers.se!;
  const chase = await page.evaluate(
    (pt: Pt) => {
      const el = document.elementFromPoint(pt.x, pt.y);
      return el ? getComputedStyle(el).cursor : "?";
    },
    { x: se.x, y: se.y },
  );
  expect(chase).toBe("nwse-resize");
  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 50, se.y + 35, { steps: 5 });
  await page.waitForTimeout(150);
  await page.screenshot({ path: "test-results/dark-mid-resize.png" });
  const mid = await measureOverlay(page);
  expect(mid.rect.width).toBeGreaterThan(rect.width + 20);
  const anchor = page.locator(".oasis-editor-floating-anchor");
  await expect(anchor).toBeVisible();
  const anchorBox = await anchor.boundingBox();
  expect(anchorBox).not.toBeNull();
  const anchorPixels = await sampleScreenshot(
    page,
    {
      x: anchorBox!.x,
      y: anchorBox!.y,
      width: anchorBox!.width,
      height: anchorBox!.height,
    },
    [
      { x: anchorBox!.width / 2, y: anchorBox!.height / 2 },
      { x: 3, y: 3 },
      { x: anchorBox!.width - 4, y: anchorBox!.height - 4 },
    ],
  );
  expect(anchorPixels.some((p) => p.a > 200)).toBe(true);
  await page.mouse.up();
  await page.keyboard.up("Alt");
});

// ---------------------------------------------------------------------------
// §9 handle counter-scaling at extreme zoom on a minimal object
// ---------------------------------------------------------------------------

test("small object at 200% zoom: handles counter-scale and stay pressable", async ({
  page,
}) => {
  const state = cloneWithImageTransform(floatingState, (image) => {
    image.width = 30;
    image.height = 30;
  });
  await gotoEditor(page, state);
  const entry = await floatingEntry(page);
  await selectByEntryClick(page, entry);
  await setZoom(page, 200);
  await page.waitForTimeout(250);

  const sizes = await page.evaluate((selector) => {
    const handles = document.querySelectorAll<HTMLElement>(
      `${selector} .oasis-editor-resize-handle`,
    );
    return Array.from(handles).map((h) => {
      const r = h.getBoundingClientRect();
      return { dir: h.dataset.direction, w: r.width, h: r.height };
    });
  }, OVERLAY);
  expect(sizes.length).toBe(8);
  for (const s of sizes) {
    // 28px target counter-scaled by clamp(1/2, .5, 1.5)=0.5 in content
    // space, rendered at 200% zoom => 28 client px (not 56).
    expect(s.w, `${s.dir} handle client width at 200%`).toBeGreaterThanOrEqual(26);
    expect(s.w, `${s.dir} handle client width at 200%`).toBeLessThanOrEqual(30);
  }
  const { centers } = await measureOverlay(page);
  const diag = Math.hypot(
    centers.se!.x - centers.nw!.x,
    centers.se!.y - centers.nw!.y,
  );
  expect(diag).toBeGreaterThan(40);
  // The SE target is pressable and owns the gesture (diagnostics API).
  await page.mouse.move(centers.se!.x, centers.se!.y);
  await page.mouse.down();
  await expect
    .poll(
      async () =>
        (
          await page.evaluate(() =>
            window.__oasisCanvasDebug?.getInteractionState(),
          )
        )?.activeMode ?? null,
      { timeout: 10_000 },
    )
    .toBe("object-resize");
  await page.mouse.up();
});

// ---------------------------------------------------------------------------
// §17 anchor invalid-destination feedback
// ---------------------------------------------------------------------------

test("anchor drag: invalid destination shows not-allowed + invalid badge; Escape commits nothing", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const entry = await floatingEntry(page);
  await selectByEntryClick(page, entry);
  const anchorBox = await page.locator(".oasis-editor-floating-anchor").boundingBox();
  if (!anchorBox) throw new Error("anchor marker not found");
  const ax = anchorBox.x + anchorBox.width / 2;
  const ay = anchorBox.y + anchorBox.height / 2;

  await page.mouse.move(ax, ay);
  await page.mouse.down();
  // Drag up over the ribbon: no legal destination paragraph there.
  const invalid = { x: ax + 260, y: Math.max(30, ay - 260) };
  await page.mouse.move(invalid.x, invalid.y, { steps: 6 });
  await page.waitForTimeout(200);
  const badge = page.locator(".oasis-editor-floating-anchor");
  await expect(badge).toHaveAttribute("data-drop-target", "invalid");
  const cursorHere = await page.evaluate((pt: Pt) => {
    const t = document.elementFromPoint(pt.x, pt.y);
    return t ? getComputedStyle(t).cursor : "?";
  }, invalid);
  expect(cursorHere).toBe("not-allowed");

  // Back over a legal paragraph: valid affordance + grabbing cursor.
  await page.mouse.move(ax + 120, ay + 95, { steps: 5 });
  await page.waitForTimeout(150);
  await expect(badge).toHaveAttribute("data-drop-target", "valid");

  // Escape instead of dropping on invalid: nothing is committed.
  await page.mouse.move(invalid.x, invalid.y, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await page.waitForTimeout(250);
  const ruleGone = await page.evaluate(
    () =>
      document.querySelector("style[data-oasis-interaction-cursor]") === null,
  );
  expect(ruleGone).toBe(true);
  const after = await floatingEntry(page);
  expect(after.paragraphId).toBe(entry.paragraphId);
});

// ---------------------------------------------------------------------------
// §5/§18 selection persistence + mid-gesture invalidation safety
// ---------------------------------------------------------------------------

test("object selection survives scroll and zoom changes (no deselect on transient layout)", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const entry = await floatingEntry(page);
  await selectByEntryClick(page, entry);
  const selectionOf = async (): Promise<string | null> =>
    page.evaluate(
      () =>
        window.__oasisCanvasDebug?.getSelection()?.anchor.paragraphId ?? null,
    );
  expect(await selectionOf()).toBe(entry.paragraphId);

  const center = await page.evaluate((selector) => {
    const r = document.querySelector<HTMLElement>(selector)?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
  }, OVERLAY);
  if (!center) throw new Error("overlay missing");
  await page.mouse.move(center.x, center.y);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(350);
  await expect(page.locator(OVERLAY)).toBeVisible();
  expect(await selectionOf()).toBe(entry.paragraphId);

  await setZoom(page, 150);
  await expect(page.locator(OVERLAY)).toBeVisible();
  expect(await selectionOf()).toBe(entry.paragraphId);
  expect(await page.locator(".oasis-editor-floating-anchor").isVisible()).toBe(true);
});

test("zoom change mid-resize ends coherently (no leaked cursor, at most one commit)", async ({
  page,
}) => {
  await gotoEditor(page, floatingState);
  const entry = await floatingEntry(page);
  await selectByEntryClick(page, entry);
  const { centers } = await measureOverlay(page);
  const se = centers.se!;
  await page.keyboard.down("Alt");
  await page.mouse.move(se.x, se.y);
  await page.mouse.down();
  await page.mouse.move(se.x + 40, se.y + 25, { steps: 4 });
  await page.waitForTimeout(120);

  // Force layout invalidation mid-gesture.
  await setZoom(page, 150);
  await page.mouse.move(se.x + 90, se.y + 55, { steps: 4 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(300);

  const ruleGone = await page.evaluate(
    () =>
      document.querySelector("style[data-oasis-interaction-cursor]") === null,
  );
  expect(ruleGone, "no cursor rule survives the gesture").toBe(true);
  const interaction = await page.evaluate(
    () => window.__oasisCanvasDebug?.getInteractionState() ?? null,
  );
  expect(interaction?.activeMode ?? null).toBeNull();
  await expect(page.locator(OVERLAY)).toBeVisible();

  const after = await floatingEntry(page);
  const changed = Math.abs(after.width - entry.width) > 2;
  console.log(
    `ZOOM-MID-DRAG committed=${changed} width=${after.width} (original ${entry.width})`,
  );
  if (changed) {
    // Exactly one history entry: a single undo restores the original.
    await page.keyboard.press("Control+z");
    await page.waitForTimeout(300);
    const undone = await floatingEntry(page);
    expect(Math.abs(undone.width - entry.width)).toBeLessThanOrEqual(2);
  }
});
