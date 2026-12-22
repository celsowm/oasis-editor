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

test("chart: inserted chart exposes an inner-element overlay and inspector, Escape clears it", async ({ page }) => {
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
