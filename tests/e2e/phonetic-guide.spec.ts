import { expect, test } from "@playwright/test";

test("creates and edits a phonetic guide from the Home ribbon", async ({
  page,
}) => {
  await page.setViewportSize({ width: 2200, height: 1000 });
  await page.addInitScript(() =>
    localStorage.setItem("oasis.welcomeSeen", "1"),
  );
  await page.goto("/oasis-editor/index.html", {
    waitUntil: "domcontentloaded",
  });
  const canvas = page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first();
  await expect(canvas).toBeVisible({ timeout: 60_000 });
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Canvas page not found");
  await page.mouse.click(box.x + 120, box.y + 120);
  await page.keyboard.insertText("漢字");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Shift+ArrowLeft");
  await page.getByTestId("editor-toolbar-phonetic-guide").click();
  const panel = page.getByRole("dialog", { name: "Guia fonético" });
  await expect(panel).toBeVisible();
  await expect(panel.getByLabel("Texto base")).toHaveValue("漢字");
  await panel.getByLabel("Leitura", { exact: true }).fill("かんじ");
  await panel.getByRole("button", { name: "Aplicar" }).click();
  await expect(panel).toBeHidden();
  await page.getByTestId("editor-toolbar-phonetic-guide").click();
  await expect(panel.getByLabel("Leitura", { exact: true })).toHaveValue("かんじ");
  await panel.getByLabel("Leitura", { exact: true }).fill("カンジ");
  await panel.getByRole("button", { name: "Aplicar" }).click();
  const modifier = process.platform === "darwin" ? "Meta" : "Control";
  await page.keyboard.press(`${modifier}+z`);
  await page.getByTestId("editor-toolbar-phonetic-guide").click();
  await expect(panel.getByLabel("Leitura", { exact: true })).toHaveValue("かんじ");
  await panel.getByRole("button", { name: "Aplicar" }).click();
  await page.keyboard.press(`${modifier}+Shift+z`);
  await page.getByTestId("editor-toolbar-phonetic-guide").click();
  await expect(panel.getByLabel("Leitura", { exact: true })).toHaveValue("カンジ");
});
