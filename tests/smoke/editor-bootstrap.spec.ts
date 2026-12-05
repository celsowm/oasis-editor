import { expect, test } from "@playwright/test";

test("production editor boots without uncaught errors", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) =>
    pageErrors.push(error.stack ?? error.message),
  );

  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.goto("/oasis-editor/#/editor", { waitUntil: "load" });

  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible();
  await page.waitForTimeout(1_000);

  expect(pageErrors).toEqual([]);
});


test("site editor modes use real shells and share browser history", async ({ page }) => {
  const pageErrors: string[] = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.goto("/oasis-editor/?demo=1#/editor");
  const host = page.locator(".oasis-site-editor-host");
  const paper = host.locator('[data-testid="editor-page"][data-renderer="canvas"]').first();
  await expect(paper).toBeVisible();
  await expect(page.getByTestId("site-shell-document")).toHaveAttribute("aria-pressed", "true");

  // A mode switch must keep the editor's own scroll viewport bounded by the
  // host: when a composed shell loses its flex sizing the editor grows to the
  // full document height and hosts that clip overflow hide every page but the
  // first.
  const expectBoundedEditor = async (): Promise<void> => {
    const hostBox = await host.boundingBox();
    const editorBox = await host.locator(".oasis-editor-editor").boundingBox();
    expect(hostBox).not.toBeNull();
    expect(editorBox).not.toBeNull();
    expect(editorBox!.height).toBeLessThanOrEqual(hostBox!.height + 1);
  };

  // A sentinel on the outer runtime proves the mode switch does not reload
  // the page or remount the entire OasisEditorApp.
  const runtime = host.locator(".oasis-editor-shell").first();
  await runtime.evaluate(el => el.setAttribute("data-smoke-runtime", "original"));
  await page.getByTestId("site-shell-inline").click();
  await expect(host.locator(".oasis-inline-shell")).toBeVisible();
  await expect(host.getByRole("tabpanel").and(host.locator(".oasis-editor-ribbon-two-line-panel"))).toBeVisible();
  await expect(host.getByTestId("editor-ribbon-tab-home")).toBeVisible();
  await expect(host.getByTestId("editor-ribbon-tab-insert")).toBeVisible();
  await expect(host.getByTestId("editor-ribbon-tab-file")).toHaveCount(0);
  await expect(host.getByTestId("editor-ribbon-tab-review")).toHaveCount(0);
  await expect(paper).toBeVisible();
  await expectBoundedEditor();
  await expect(page.getByTestId("site-shell-inline")).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/demo=1&shell=inline/);
  await expect(runtime).toHaveAttribute("data-smoke-runtime", "original");

  await page.getByTestId("site-shell-balloon").click();
  await expect(host.locator(".oasis-balloon-shell")).toBeVisible();
  await expect(host.getByTestId("editor-balloon-toolbar")).toBeVisible();
  await expect(paper).toBeVisible();
  await expectBoundedEditor();
  await expect(runtime).toHaveAttribute("data-smoke-runtime", "original");
  await page.goBack();
  await expect(host.locator(".oasis-inline-shell")).toBeVisible();
  await expect(page.getByTestId("site-shell-inline")).toHaveAttribute("aria-pressed", "true");
  await page.goForward();
  await expect(host.locator(".oasis-balloon-shell")).toBeVisible();
  await page.getByTestId("site-shell-document").click();
  await expect(host.locator(".oasis-inline-shell, .oasis-balloon-shell")).toHaveCount(0);
  await expect(host.getByTestId("editor-ribbon-tab-file")).toBeVisible();
  await expect(host.getByTestId("editor-ribbon-tab-review")).toBeVisible();
  await expect(paper).toBeVisible();
  await expect(page).toHaveURL(/\?demo=1#\/editor$/);
  await expect(runtime).toHaveAttribute("data-smoke-runtime", "original");

  await page.setViewportSize({width: 390, height: 844});
  await expect(page.getByTestId("site-shell-inline")).toBeInViewport();
  await page.getByTestId("site-shell-inline").click();
  await expect(host.locator(".oasis-inline-shell")).toBeVisible();
  await page.reload();
  await expect(host.locator(".oasis-inline-shell")).toBeVisible();
  await expect(page.getByTestId("site-shell-inline")).toHaveAttribute("aria-pressed", "true");
  expect(pageErrors).toEqual([]);
});


test("tab stop lab opens the actual editable document and ruler", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/oasis-editor/?demo=tabs#/editor");
  await expect(page.getByTestId("site-tab-demo-help")).toBeVisible();
  await expect(page.getByTestId("editor-page").first()).toBeVisible();
  const ruler = page.getByTestId("editor-horizontal-ruler");
  await expect(ruler).toBeVisible();
  await expect(ruler.getByTestId("editor-ruler-tab-selector")).toBeEnabled();
  const marker = ruler.locator('[data-testid="editor-ruler-tab-marker"][data-position-pt="360"]');
  await expect(marker).toBeVisible();
  await marker.dblclick();
  await expect(page.getByTestId("editor-tab-stops-dialog")).toBeVisible();
  await expect(page.getByTestId("editor-tab-stops-position")).toHaveValue("360");
  await expect(page.getByTestId("editor-tab-stops-position")).toBeFocused();
  await page.getByTestId("editor-tab-stops-apply").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("editor-tab-stops-dialog").getByTestId("editor-dialog-close")).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(page.getByTestId("editor-tab-stops-apply")).toBeFocused();
  await page.getByTestId("editor-tab-stops-cancel").click();
  await expect(page.getByTestId("editor-tab-stops-dialog")).toHaveCount(0);
  await page.getByTestId("site-shell-inline").click();
  await expect(page.locator(".oasis-inline-shell")).toBeVisible();
  await page.getByTestId("site-shell-document").click();
  await expect(marker).toBeVisible();
  expect(errors).toEqual([]);
});


test("balloon shell shows formatting on entry, caret and text selection", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => localStorage.setItem("oasis.welcomeSeen", "1"));
  await page.goto("/oasis-editor/?demo=1&shell=balloon#/editor");
  const input = page.getByTestId("editor-input");
  const balloon = page.getByTestId("editor-balloon-toolbar");
  await expect(page.getByTestId("editor-page").first()).toBeVisible();
  await expect(balloon).toBeVisible();
  await input.focus();
  await page.keyboard.type("Balloon");
  for (let i = 0; i < 7; i++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(balloon).toBeVisible();
  const bold = balloon.getByTestId("editor-toolbar-bold");
  await expect(bold).toBeEnabled();
  await bold.click();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await input.focus();
  await page.keyboard.press("ArrowRight");
  await expect(balloon).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(balloon).toHaveCount(0);
  await page.keyboard.press("ArrowLeft");
  await expect(balloon).toBeVisible();
  await page.getByTestId("site-shell-document").click();
  await expect(balloon).toHaveCount(0);
  expect(errors).toEqual([]);
});
