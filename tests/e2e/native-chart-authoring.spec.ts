import { expect, test, type Page } from "@playwright/test";

/**
 * OX-021 chart authoring browser gate (cross-browser). Drives the real UI:
 * insert a chart, select an inner element, show the contextual inspector and
 * clear the element with Escape. Editing and undo are covered by unit tests; a
 * zero-size overlay (hit testing drift) fails here.
 */
test.describe.configure({ timeout: 180_000 });

async function openEditor(page: Page): Promise<void> {
  await page.setViewportSize({ width: 2200, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
}

async function insertBarChart(page: Page): Promise<void> {
  await page.getByRole("tab", { name: /Inserir/i }).click();
  await page.getByTestId("editor-toolbar-insert-chart").click();
  await page.getByTestId("editor-toolbar-chart-barChart").click();
  await expect(page.getByTestId("editor-chart-element-overlay")).toHaveCount(0);
}

test("chart: inserted chart exposes an inner-element overlay and inspector, Escape clears it", async ({
  page,
}) => {
  await openEditor(page);
  await insertBarChart(page);

  const pageBox = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageBox) throw new Error("page not found");

  // First click selects the chart object, the second selects the element.
  const chartPoint = { x: pageBox.x + 340, y: pageBox.y + 240 };
  await page.mouse.click(chartPoint.x, chartPoint.y);
  await page.mouse.click(chartPoint.x, chartPoint.y);

  const overlay = page.getByTestId("editor-chart-element-overlay");
  await expect(overlay).toBeVisible({ timeout: 10_000 });
  const box = await overlay.boundingBox();
  expect(box && box.width > 0 && box.height > 0).toBe(true);

  const inspector = page.getByTestId("editor-chart-inspector");
  await expect(inspector).toBeVisible();

  // Escape clears the element but keeps the chart selected.
  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0);
});

test("chart: resize previews live while the button is held", async ({
  page,
}) => {
  await openEditor(page);
  await insertBarChart(page);
  const pageBox = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageBox) throw new Error("page not found");
  await page.mouse.click(pageBox.x + 340, pageBox.y + 240);

  const handles = page.locator(
    '.oasis-editor-resize-handle[data-direction="se"]',
  );
  let handle = null;
  for (let index = 0; index < (await handles.count()); index += 1) {
    const box = await handles.nth(index).boundingBox();
    if (box && box.width > 0) {
      handle = handles.nth(index);
      break;
    }
  }
  if (!handle) throw new Error("no visible south-east handle");
  const start = await handle.boundingBox();
  if (!start) throw new Error("handle has no box");
  const cx = start.x + start.width / 2;
  const cy = start.y + start.height / 2;

  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 120, cy + 90, { steps: 8 });
  // Still pressed: the frame and handles must already follow the pointer.
  await expect
    .poll(async () => (await handle.boundingBox())?.x ?? 0)
    .toBeGreaterThan(start.x + 100);
  const during = await handle.boundingBox();
  await page.mouse.up();
  const after = await handle.boundingBox();
  expect(Math.abs((after?.x ?? 0) - (during?.x ?? 0))).toBeLessThanOrEqual(2);
  expect(Math.abs((after?.y ?? 0) - (during?.y ?? 0))).toBeLessThanOrEqual(2);
});

test("chart: keyboard walks inner elements without the pointer", async ({
  page,
}) => {
  await openEditor(page);
  await insertBarChart(page);
  const pageBox = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageBox) throw new Error("page not found");
  await page.mouse.click(pageBox.x + 340, pageBox.y + 240);

  const overlay = page.getByTestId("editor-chart-element-overlay");
  await expect(overlay).toHaveCount(0);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(overlay).toBeVisible({ timeout: 10_000 });
  const first = await overlay.boundingBox();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => JSON.stringify(await overlay.boundingBox()))
    .not.toBe(JSON.stringify(first));
  await page.keyboard.press("Escape");
  await expect(overlay).toHaveCount(0);
});
