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

const caret = (page: Page) => page.locator(".oasis-editor-caret").first();
const caretRect = (page: Page) =>
  caret(page).evaluate((element) => {
    const r = element.getBoundingClientRect();
    return { x: r.x, y: r.y };
  });

test("Eraser merges two cells by clicking the border between them", async ({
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
  await page.getByTestId("editor-toolbar-insert-table").click();
  await page.getByTestId("editor-toolbar-table-grid-2x2").click();
  await expect(page.locator("textarea.oasis-editor-input")).toBeFocused();

  // Tab moves to the next cell in the row while the cells are separate.
  await page.waitForTimeout(500);
  const first = await caretRect(page);
  await page.keyboard.press("Tab");
  await expect
    .poll(async () => (await caretRect(page)).x, { timeout: 5_000 })
    .toBeGreaterThan(first.x + 20);
  await page.waitForTimeout(400);
  const secondCell = await caretRect(page);
  expect(Math.abs(secondCell.y - first.y)).toBeLessThanOrEqual(2);
  await page.keyboard.press("Shift+Tab");
  await expect
    .poll(async () => (await caretRect(page)).x, { timeout: 5_000 })
    .toBeLessThan(first.x + 5);

  // Arm the Eraser from Table Layout and click the border between the cells.
  await page.getByTestId("editor-ribbon-tab-tableLayout").click();
  await page.waitForTimeout(1000);
  const eraser = page
    .getByTestId("editor-toolbar-tbl-eraser")
    .locator("visible=true");
  if ((await eraser.count()) === 0) {
    await page.mouse.click(560, 110);
    await expect(eraser).toBeVisible();
  }
  await eraser.click();
  // The border sits at the left edge of the second cell's content area.
  await page.mouse.click(secondCell.x - 5, first.y + 6);

  // The row now has a single merged cell: Tab leaves the row.
  await page.keyboard.press("Escape");
  await canvasPage.click({ position: { x: 1, y: 1 }, trial: true });
  const before = await caretRect(page);
  await page.keyboard.press("Tab");
  await expect
    .poll(async () => (await caretRect(page)).y, { timeout: 5_000 })
    .toBeGreaterThan(before.y + 5);

  // Undo (through the app's real keyboard path) restores the two cells: Tab
  // moves sideways again instead of down.
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(400);
  await page.getByTestId("editor-ribbon-tab-insert").click();
  await page.mouse.click(first.x + 10, first.y + 6);
  await page.waitForTimeout(300);
  const restored = await caretRect(page);
  await page.keyboard.press("Tab");
  await expect
    .poll(async () => (await caretRect(page)).x, { timeout: 5_000 })
    .toBeGreaterThan(restored.x + 20);
  expect(Math.abs((await caretRect(page)).y - restored.y)).toBeLessThanOrEqual(
    2,
  );
});
