import { expect, test, type Page } from "@playwright/test";

test.use({ viewport: { width: 1920, height: 1080 } });

async function gotoEditor(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
}

test("Quick Tables gallery shows thumbnails and inserts the chosen template", async ({
  page,
}) => {
  await gotoEditor(page);
  const canvasPage = page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first();
  const box = (await canvasPage.boundingBox())!;
  await page.mouse.click(box.x + 120, box.y + 120);
  await expect(page.locator("textarea.oasis-editor-input")).toBeFocused();

  await page.getByTestId("editor-ribbon-tab-insert").click();
  await page.waitForTimeout(800);
  await page.getByTestId("editor-toolbar-quick-tables-dropdown").click();
  const panel = page.locator(".oasis-editor-quick-tables-panel");
  await expect(panel).toBeVisible();
  await expect.poll(() => panel.evaluate(el => {
    const r = el.getBoundingClientRect();
    const target = document.elementFromPoint(r.left + r.width / 2, r.top + 12);
    return Boolean(target && el.contains(target));
  })).toBe(true);
  const cards = panel.locator(".oasis-editor-quick-table-card");
  await expect(cards).toHaveCount(3);
  await expect(
    page.locator(".oasis-editor-quick-table-thumb").first(),
  ).toBeVisible();

  await page.getByTestId("editor-toolbar-quick-table-calendar").click();
  await expect(panel).toHaveCount(0);
  await expect(page.locator("textarea.oasis-editor-input")).toBeFocused();
  // A calendar is 7 columns wide: Tab seven times stays on the header row's
  // wrap boundary, so the caret ends on the next row.
  await page.waitForTimeout(500);
  const rect = () =>
    page
      .locator(".oasis-editor-caret")
      .first()
      .evaluate((el) => el.getBoundingClientRect().y);
  const startY = await rect();
  for (let i = 0; i < 7; i += 1) await page.keyboard.press("Tab");
  await expect.poll(rect, { timeout: 5_000 }).toBeGreaterThan(startY + 5);
});
