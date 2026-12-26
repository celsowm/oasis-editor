import { expect, test } from "@playwright/test";

test("SmartArt: insert a native organogram and edit a node through the ribbon", async ({
  page,
}) => {
  await page.setViewportSize({ width: 2200, height: 1000 });
  await page.addInitScript(() =>
    localStorage.setItem("oasis.welcomeSeen", "1"),
  );
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
  await page.getByRole("tab", { name: /Inserir/i }).click();
  const menu = page.getByTestId("editor-toolbar-insert-smartart");
  await menu.click();
  await page.getByTestId("editor-toolbar-smartart-orgChart").click();
  await menu.click();
  await expect(page.getByTestId("editor-smartart-node-editor")).toBeVisible();
  const input = page.getByTestId("editor-smartart-node-text");
  await expect(input).toHaveValue("Headings");
  await input.fill("Diretoria");
  await page.getByTestId("editor-smartart-apply-text").click();
  await expect(input).toHaveValue("Diretoria");
});
