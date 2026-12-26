import { expect, test } from "@playwright/test";

test("production SmartArt ribbon creates, edits and resizes an authored diagram", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 2200, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
    localStorage.setItem("oasis-site-language", "pt");
  });
  await page.goto("/oasis-editor/#/editor", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible();
  await page.getByRole("tab", { name: /Inserir/i }).click();
  const menu = page.getByTestId("editor-toolbar-insert-smartart");
  await menu.click();
  await page.getByTestId("editor-toolbar-smartart-orgChart").click();
  const selection = page.locator(".oasis-editor-smartart-selection-overlay");
  await expect(selection).toBeVisible();
  const selectedBounds = await selection.boundingBox();
  if (!selectedBounds) throw Error("SmartArt selection missing");
  // First child of the default organization chart, using the shared scene's
  // cell center in the rendered overlay (not a fixed screen coordinate).
  await page.mouse.click(
    selectedBounds.x + selectedBounds.width * 0.1833,
    selectedBounds.y + selectedBounds.height * 0.729,
  );
  await menu.click();
  await expect(page.getByTestId("editor-smartart-node-editor")).toBeVisible();
  await expect(page.getByTestId("editor-smartart-node-text")).toHaveValue(
    "First",
  );
  const text = page.getByTestId("editor-smartart-node-text");
  await text.fill("Diretoria");
  await page.getByTestId("editor-smartart-apply-text").click();
  await expect(text).toHaveValue("Diretoria");
  const width = page.getByTestId("editor-smartart-width");
  await width.fill("360");
  await page.getByTestId("editor-smartart-resize").click();
  await expect(width).toHaveValue("360");
  await menu.click();
  const handle = page.locator(
    '.oasis-editor-smartart-selection-overlay .oasis-editor-resize-handle[data-direction="se"]',
  );
  await expect(handle).toBeVisible();
  const bounds = await handle.boundingBox();
  if (!bounds) throw Error("SmartArt resize handle missing");
  await page.mouse.move(
    bounds.x + bounds.width / 2,
    bounds.y + bounds.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    bounds.x + bounds.width / 2 + 40,
    bounds.y + bounds.height / 2 + 20,
    { steps: 4 },
  );
  await page.mouse.up();
  await menu.click();
  await expect(page.getByTestId("editor-smartart-width")).not.toHaveValue(
    "360",
  );
  expect(errors).toEqual([]);
});
