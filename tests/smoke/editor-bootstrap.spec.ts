import { expect, test, type Page } from "@playwright/test";

/**
 * The red/blue wave lives in an overlay beside the canvas pages. Each page is
 * its own stacking context (`z-index: 1`), so a mark that exists in the DOM can
 * still paint underneath the page and be invisible. Hit-testing proves paint
 * order without relying on screenshot diffs.
 */
async function expectMarkPaintsAbovePage(page: Page): Promise<void> {
  const paintsAbove = await page.evaluate(() => {
    const mark = document.querySelector<SVGElement>(
      "[data-testid='editor-proofing-mark']",
    );
    if (!mark) return false;
    const rect = mark.getBoundingClientRect();
    const previous = mark.style.pointerEvents;
    mark.style.pointerEvents = "auto";
    const stack = document.elementsFromPoint(
      rect.x + rect.width / 2,
      rect.y + rect.height / 2,
    );
    mark.style.pointerEvents = previous;
    const markIndex = stack.indexOf(mark);
    const canvasIndex = stack.findIndex((el) => el instanceof HTMLCanvasElement);
    return markIndex >= 0 && canvasIndex >= 0 && markIndex < canvasIndex;
  });
  expect(
    paintsAbove,
    "proofing mark is hidden behind the canvas page",
  ).toBe(true);
}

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

for (const scenario of [
  {
    language: "pt",
    siteLanguage: "pt-BR",
    cleanText: "ola tudo bem?",
    cleanStatus: "Nenhum erro de ortografia ou gramática",
    typo: "contestaçao",
    expectedWord: "contestaçao",
  },
  {
    language: "en",
    siteLanguage: "en",
    cleanText: null,
    cleanStatus: null,
    typo: "This sentnce has an error.",
    expectedWord: "sentnce",
  },
] as const) {
  test(`production proofing loads real local assets and marks a typo: ${scenario.language}`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.addInitScript(({ language }) => {
      localStorage.setItem("oasis.welcomeSeen", "1");
      localStorage.setItem("oasis-site-language", language);
    }, { language: scenario.language });
    await page.goto("/oasis-editor/#/editor");
    const input = page.getByTestId("editor-input");
    await expect(input).toBeVisible();
    await input.focus();

    if (scenario.cleanText) {
      // `ola` is a valid VERO verb form (olar), not a forced demo typo. Wait
      // for a completed clean check before replacing it with a definite typo.
      await page.keyboard.type(scenario.cleanText);
      await input.press("F7");
      await expect(page.getByTestId("proofing-panel-status")).toHaveText(
        scenario.cleanStatus!,
      );
      await expect(page.getByTestId("editor-proofing-mark")).toHaveCount(0);
      await input.press("ControlOrMeta+A");
    }

    await page.keyboard.type(scenario.typo);
    await expect(page.getByTestId("editor-proofing-mark")).toHaveCount(1);
    await expectMarkPaintsAbovePage(page);
    await page.getByTestId("editor-ribbon-tab-review").click();
    await expect(page.getByTestId("editor-toolbar-proofing-panel")).toBeEnabled();
    await expect(page.getByTestId("editor-toolbar-proofing-check-again")).toBeEnabled();
    await input.press("F7");
    await expect(page.getByTestId("proofing-panel")).toBeVisible();
    await expect(page.locator(".oasis-proofing-word")).toHaveText(scenario.expectedWord);
    expect(pageErrors).toEqual([]);
  });
}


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
  // Proofing & Language are embedded editor-local controls, so the review tab
  // is present in inline shell mode (PF-08).
  await expect(host.getByTestId("editor-ribbon-tab-review")).toBeVisible();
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


test("balloon can be dragged without losing selection and reset to the caret", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("oasis.welcomeSeen", "1"));
  await page.goto("/oasis-editor/?demo=1&shell=balloon#/editor");
  const input = page.getByTestId("editor-input");
  const balloon = page.getByTestId("editor-balloon-toolbar");
  const handle = balloon.getByTestId("editor-balloon-drag");
  const reset = balloon.getByTestId("editor-balloon-reset-position");
  await expect(handle).toBeVisible();
  await input.focus();
  await page.keyboard.type("Drag me");
  for (let i = 0; i < 7; i++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(balloon).toBeVisible();
  await expect(page.getByTestId("editor-selection-box").first()).toBeVisible();
  await expect(reset).toBeDisabled();
  const before = (await balloon.boundingBox())!;
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + grip.width / 2 + 110, grip.y + grip.height / 2 + 90, { steps: 8 });
  await page.mouse.up();
  await expect(reset).toBeEnabled();
  await expect.poll(async () => (await balloon.boundingBox())!.y).toBeGreaterThan(before.y + 50);
  const moved = (await balloon.boundingBox())!;
  await expect(page.getByTestId("editor-selection-box").first()).toBeVisible();
  await balloon.getByTestId("editor-toolbar-bold").click();
  await expect(balloon.getByTestId("editor-toolbar-bold")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => Math.abs((await balloon.boundingBox())!.y - moved.y)).toBeLessThan(2);
  await handle.focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(async () => (await balloon.boundingBox())!.y).toBeGreaterThan(moved.y + 4);
  await reset.click();
  await expect(reset).toBeDisabled();
  await expect.poll(async () => (await balloon.boundingBox())!.y).toBeLessThan(moved.y - 40);
});


test("balloon more options exposes real commands and preserves the floating toolbar", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("oasis.welcomeSeen", "1"));
  await page.goto("/oasis-editor/?demo=1&shell=balloon#/editor");
  const balloon = page.getByTestId("editor-balloon-toolbar");
  const more = balloon.getByTestId("editor-balloon-more");
  const panel = page.getByTestId("editor-balloon-more-panel");
  await expect(more).toBeVisible();
  await page.getByTestId("editor-input").focus();
  await page.keyboard.type("More");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowLeft");
  await more.click();
  await expect(panel).toBeVisible();
  await expect(panel.getByTestId("editor-toolbar-font-family")).toBeVisible();
  await expect(panel.getByTestId("editor-toolbar-font-size")).toBeVisible();
  await expect(panel.getByTestId("editor-toolbar-insert-table")).toBeVisible();
  await expect(panel.getByTestId("editor-toolbar-export-pdf")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(balloon).toBeVisible();
  await more.click();
  await expect(panel.getByTestId("editor-toolbar-superscript")).toBeEnabled();
  await panel.getByTestId("editor-toolbar-superscript").click();
  await expect(panel).toHaveCount(0);
  await expect(balloon).toBeVisible();
  await more.click();
  await expect(panel.getByTestId("editor-toolbar-superscript")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("site-shell-document").click();
  await expect(panel).toHaveCount(0);
  await expect(balloon).toHaveCount(0);
});


test("balloon starts centered over the visible page and stays clear of the caret", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("oasis.welcomeSeen", "1"));
  await page.goto("/oasis-editor/?demo=1&shell=balloon#/editor");
  const balloon = page.getByTestId("editor-balloon-toolbar");
  const paper = page.getByTestId("editor-page").first();
  const input = page.getByTestId("editor-input");
  await expect(balloon).toBeVisible();
  await expect(paper).toBeVisible();

  const geometry = () => page.evaluate(() => {
    const bar = document.querySelector('[data-testid="editor-balloon-toolbar"]')!.getBoundingClientRect();
    const sheet = document.querySelector('[data-testid="editor-page"]')!.getBoundingClientRect();
    const viewport = document.querySelector('[data-testid="editor-editor"]')!.getBoundingClientRect();
    const marker = (document.querySelector(".oasis-editor-caret") ??
      document.querySelector('[data-testid="editor-selection-box"]'))!.getBoundingClientRect();
    const center = (Math.max(sheet.left, viewport.left) + Math.min(sheet.right, viewport.right)) / 2;
    return {
      centerError: Math.abs(bar.left + bar.width / 2 - center),
      lineGap: marker.top - bar.bottom,
      left: bar.left,
    };
  });
  await expect.poll(async () => (await geometry()).centerError).toBeLessThanOrEqual(2);
  await expect.poll(async () => (await geometry()).lineGap).toBeGreaterThanOrEqual(8);
  const initial = await geometry();
  await input.focus();
  await page.keyboard.type("A short line of text");
  await expect.poll(async () => Math.abs((await geometry()).left - initial.left)).toBeLessThanOrEqual(2);
  await expect.poll(async () => (await geometry()).lineGap).toBeGreaterThanOrEqual(8);
  await page.keyboard.press("Shift+Home");
  await expect(page.getByTestId("editor-selection-box").first()).toBeVisible();
  await expect.poll(async () => (await geometry()).centerError).toBeGreaterThan(10);
});


test("Quick Tables popup paints above the ruler and closes on insertion", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.addInitScript(() => localStorage.setItem("oasis.welcomeSeen", "1"));
  await page.goto("/oasis-editor/?demo=1#/editor");
  await expect(page.getByTestId("editor-page").first()).toBeVisible();
  await page.getByTestId("editor-ribbon-tab-insert").click();
  await page.getByTestId("editor-toolbar-quick-tables-dropdown").click();
  const panel = page.locator(".oasis-editor-quick-tables-panel");
  await expect(panel).toBeVisible();
  await expect(panel.locator(".oasis-editor-quick-table-card")).toHaveCount(3);
  const surface = () => panel.evaluate(el => {
    const style = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const ruler = document.querySelector('[data-testid="editor-horizontal-ruler"]')?.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = ruler && ruler.top < rect.bottom && ruler.bottom > rect.top
      ? (Math.max(ruler.top, rect.top) + Math.min(ruler.bottom, rect.bottom)) / 2
      : rect.top + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      opaque: style.backgroundColor !== "transparent" && style.backgroundColor !== "rgba(0, 0, 0, 0)",
      onTop: !!hit && el.contains(hit),
      insideViewport: rect.left >= 0 && rect.right <= innerWidth + 1,
    };
  });
  await expect.poll(surface).toEqual({ opaque: true, onTop: true, insideViewport: true });
  await page.getByTestId("editor-toolbar-quick-table-matrix").click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByTestId("editor-input")).toBeFocused();
});


test("playground theme follows the editor without remounting and persists", async ({ page }) => {
  await page.goto("/oasis-editor/#/editor");
  const editor = page.locator(".oasis-editor-app");
  await expect(editor).toHaveAttribute("data-theme", "light");
  await editor.evaluate(el => el.setAttribute("data-theme-test-instance", "original"));
  await page.getByTestId("site-theme-dark").click();
  await expect(editor).toHaveAttribute("data-theme", "dark");
  await expect(editor).toHaveAttribute("data-theme-test-instance", "original");
  await expect(page.locator(".oasis-site")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".oasis-editor-main-container")).toHaveCSS("background-color", "rgb(44, 44, 48)");
  await expect(page.locator(".oasis-editor-statusbar")).toHaveCSS("background-color", "rgb(36, 36, 40)");
  await page.getByTestId("site-shell-inline").click();
  await expect(editor).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("site-shell-balloon").click();
  await expect(editor).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(editor).toHaveAttribute("data-theme", "dark");
  await page.getByTestId("site-theme-light").click();
  await expect(editor).toHaveAttribute("data-theme", "light");
});
