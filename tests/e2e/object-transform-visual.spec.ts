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
 * OT-07 visual gates without screenshot baselines: assert on actual painted
 * pixels read back from the canvas (deterministic across platforms, unlike
 * font-dependent PNG baselines). The selection border color is the overlay
 * blue; a rotated selection must paint outside the unrotated frame's bounds.
 */
test.describe.configure({ timeout: 180_000 });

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
    .poll(() =>
      page.evaluate(
        () =>
          window.__oasisCanvasDebug?.getLayoutSnapshot()?.floatingImages
            .length ?? 0,
      ),
    )
    .toBeGreaterThan(0);
}

type Pixel = { r: number; g: number; b: number; a: number };

async function sampleCanvasPixels(
  page: Page,
  points: Array<{ x: number; y: number }>,
): Promise<Pixel[]> {
  return page.evaluate((clientPoints) => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-testid="editor-page"][data-renderer="canvas"] canvas',
    );
    if (!canvas) throw new Error("canvas not found");
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas context unavailable");
    const scaleX = canvas.width / canvas.clientWidth;
    const scaleY = canvas.height / canvas.clientHeight;
    return clientPoints.map((point) => {
      const rect = canvas.getBoundingClientRect();
      const x = Math.round((point.x - rect.left) * scaleX);
      const y = Math.round((point.y - rect.top) * scaleY);
      const data = ctx.getImageData(x, y, 1, 1).data;
      return { r: data[0]!, g: data[1]!, b: data[2]!, a: data[3]! };
    });
  }, points);
}

function isSelectionBlue(p: Pixel): boolean {
  // Overlay border rgba(37, 99, 235, 0.9) over white/page background.
  return p.b > 180 && p.b > p.r + 80 && p.g > p.r + 40;
}

function isNonWhite(p: Pixel): boolean {
  return p.a > 0 && (p.r < 240 || p.g < 240 || p.b < 240);
}

test("selection border paints blue pixels along the floating image frame", async ({
  page,
}) => {
  await gotoEditor(page);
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
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  await page.waitForTimeout(150);

  // The border is a DOM overlay, so sample a screenshot decode instead of
  // canvas pixels. Clip tightly around the painted frame.
  const clip = {
    x: image.left - 6,
    y: image.top - 6,
    width: image.width + 12,
    height: image.height + 12,
  };
  const shot = await page.screenshot({ clip });
  const pixels = await page.evaluate(
    async ({ b64, relPoints }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${b64}`;
      await img.decode();
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(img, 0, 0);
      const scaleX = img.naturalWidth / relPoints.clipWidth;
      const scaleY = img.naturalHeight / relPoints.clipHeight;
      return relPoints.points.map((point: { x: number; y: number }) => {
        const data = ctx.getImageData(
          Math.round(point.x * scaleX),
          Math.round(point.y * scaleY),
          1,
          1,
        ).data;
        return { r: data[0]!, g: data[1]!, b: data[2]!, a: data[3]! };
      });
    },
    {
      b64: shot.toString("base64"),
      relPoints: {
        clipWidth: clip.width,
        clipHeight: clip.height,
        // Sample along the edges BETWEEN the handles (Engine 3.0): the
        // midpoints are covered by white-filled handle circles, so the
        // border itself is asserted at 25%/75% of each edge.
        points: [
          { x: image.width * 0.25 + 6, y: 7 },
          { x: image.width * 0.75 + 6, y: 7 },
          { x: 7, y: image.height * 0.25 + 6 },
          { x: 7, y: image.height * 0.75 + 6 },
          { x: image.width + 5, y: image.height * 0.25 + 6 },
          { x: image.width + 5, y: image.height * 0.75 + 6 },
          { x: image.width * 0.25 + 6, y: image.height + 5 },
          { x: image.width * 0.75 + 6, y: image.height + 5 },
        ],
      },
    },
  );
  expect(pixels.some(isSelectionBlue)).toBe(true);
});

test("the floating image itself paints non-white pixels inside its frame", async ({
  page,
}) => {
  await gotoEditor(page);
  const image = await page.evaluate(() => {
    const entry = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.floatingImages.find((candidate) => candidate.zone === "main");
    return entry ? { ...entry } : null;
  });
  if (!image) throw new Error("floating image not in layout snapshot");

  const points = [
    { x: image.left + image.width / 2, y: image.top + image.height / 2 },
    { x: image.left + image.width / 4, y: image.top + image.height / 4 },
    {
      x: image.left + (image.width * 3) / 4,
      y: image.top + (image.height * 3) / 4,
    },
  ];
  const pixels = await sampleCanvasPixels(page, points);
  expect(pixels.some(isNonWhite)).toBe(true);
});
