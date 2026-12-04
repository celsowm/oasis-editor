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

const caretY = (page: Page): Promise<number> =>
  page
    .locator(".oasis-editor-caret")
    .first()
    .evaluate((element) => element.getBoundingClientRect().y);

test("Ctrl+Z removes a row added by Tab in the last cell", async ({ page }) => {
  await gotoEditor(page);
  const canvasPage = page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first();
  const box = (await canvasPage.boundingBox())!;
  await page.mouse.click(box.x + 120, box.y + 120);
  await expect(page.locator("textarea.oasis-editor-input")).toBeFocused();

  await page.getByTestId("editor-ribbon-tab-insert").click();
  await page.getByTestId("editor-toolbar-insert-table").click();
  await page.getByTestId("editor-toolbar-table-grid-2x2").click();
  await expect(page.locator("textarea.oasis-editor-input")).toBeFocused();
  await page.waitForTimeout(500);

  // Walk to the last cell (3 Tabs in a 2x2), then Tab once more to add a row.
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("Tab");
  await page.waitForTimeout(300);
  const lastCellY = await caretY(page);
  await page.keyboard.press("Tab");
  await expect
    .poll(() => caretY(page), { timeout: 5_000 })
    .toBeGreaterThan(lastCellY + 5);

  // Undo through the app's keyboard path: the added row is gone, so the caret
  // is back on the last cell's row.
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(async () => Math.abs((await caretY(page)) - lastCellY), {
      timeout: 5_000,
    })
    .toBeLessThanOrEqual(2);
});
