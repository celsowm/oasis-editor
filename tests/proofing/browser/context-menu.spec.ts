import { expect, test, type Page, type TestInfo } from "@playwright/test";

const CORRECTED_TEXT = "O autor apresentou a contestação.";
const MARK = "[data-testid='editor-proofing-mark']";
const MENU = "[data-testid='editor-context-menu']";
const SUGGESTION = "[data-testid='editor-context-menu-proofing-suggestion-0']";

async function openHarness(
  page: Page,
  shell: "document" | "inline" | "balloon",
  theme: "light" | "dark" = "light",
): Promise<void> {
  await page.goto(
    `/tests/proofing/browser/context-menu.html?shell=${shell}&theme=${theme}`,
  );
  await page.locator("canvas").first().waitFor();
  await expect(page.locator(MARK).first()).toBeVisible();
  const dismissWelcome = page.getByRole("button", {
    name: /Not now|Agora não/i,
  });
  await dismissWelcome.click({ timeout: 2_000 }).catch(() => undefined);
}

async function markPoint(page: Page): Promise<{ x: number; y: number }> {
  const box = await page.locator(MARK).first().boundingBox();
  if (!box) throw new Error("proofing mark has no browser geometry");
  expect(box.width).toBeGreaterThan(10);
  expect(box.height).toBeGreaterThan(0);
  return {
    x: box.x + Math.min(12, box.width / 2),
    // The mark is at the descent; aim a few px above it, inside the text line.
    y: Math.max(1, box.y - 4),
  };
}

async function rightClickIssue(page: Page): Promise<void> {
  const point = await markPoint(page);
  await page.mouse.click(point.x, point.y, { button: "right" });
  await expect(page.locator(MENU)).toBeVisible();
}

async function screenshot(
  page: Page,
  info: TestInfo,
  name: string,
): Promise<void> {
  await page.screenshot({ path: info.outputPath(name), fullPage: true });
}

for (const shell of ["document", "inline", "balloon"] as const) {
  test(`pointer correction and ordinary-menu fallback: ${shell}`, async ({
    page,
  }, testInfo) => {
    await openHarness(page, shell);
    await rightClickIssue(page);
    await expect(page.locator(SUGGESTION)).toHaveText("contestação");
    await expect(
      page.locator("[data-testid='editor-context-menu-proofing-suggestion-5']"),
    ).toBeVisible();
    await expect(
      page.locator("[data-testid='editor-context-menu-proofing-suggestion-6']"),
    ).toHaveCount(0);
    await expect(
      page.locator("[data-testid='editor-context-menu-copy']"),
    ).toBeVisible();
    await screenshot(page, testInfo, `${shell}-proofing-menu.png`);

    await page.locator(SUGGESTION).click();
    await expect(page.locator(MENU)).toHaveCount(0);
    await expect
      .poll(() =>
        page.evaluate(() => window.proofingHarness?.latestText),
      )
      .toBe(CORRECTED_TEXT);
    await expect(page.locator(MARK)).toHaveCount(0);

    // No issue at the same logical text position: preserve ordinary actions
    // and do not resurrect the captured proofing target.
    const canvas = await page.locator("canvas").first().boundingBox();
    if (!canvas) throw new Error("canvas has no geometry");
    await page.mouse.click(canvas.x + 100, canvas.y + 100, { button: "right" });
    await expect(page.locator(MENU)).toBeVisible();
    await expect(
      page.locator("[data-testid='editor-context-menu-copy']"),
    ).toBeVisible();
    await expect(page.locator(SUGGESTION)).toHaveCount(0);
  });
}

test("Shift+F10 targets the caret, Escape restores focus, outside click dismisses", async ({
  page,
}) => {
  await openHarness(page, "document");
  const point = await markPoint(page);
  await page.mouse.click(point.x, point.y);
  const input = page.locator("[data-testid='editor-input']");
  await input.focus();
  await input.press("Shift+F10");
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.locator(SUGGESTION)).toHaveText("contestação");
  await expect(page.locator(SUGGESTION)).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(page.locator(MENU)).toHaveCount(0);
  await expect(input).toBeFocused();

  await input.press("Shift+F10");
  await expect(page.locator(MENU)).toBeVisible();
  await page.locator("#outside").click();
  await expect(page.locator(MENU)).toHaveCount(0);
});

test("closing during lazy suggestions aborts and discards the reply", async ({
  page,
}) => {
  await openHarness(page, "document");
  await rightClickIssue(page);
  await expect(
    page.locator(
      "[data-testid='editor-context-menu-proofing-suggestions-loading']",
    ),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(MENU)).toHaveCount(0);
  await page.waitForTimeout(300);
  await expect(page.locator(SUGGESTION)).toHaveCount(0);
  expect(
    await page.evaluate(() => window.proofingHarness?.suggests.length),
  ).toBe(1);
});

test("Ignore Once, Ignore All and Add to Dictionary update actual marks", async ({
  page,
}) => {
  for (const action of ["ignore-once", "ignore-all", "add-to-dictionary"] as const) {
    await openHarness(page, "document");
    await rightClickIssue(page);
    await expect(page.locator(SUGGESTION)).toBeVisible();
    await page
      .locator(`[data-testid='editor-context-menu-proofing-${action}']`)
      .click();
    await expect(page.locator(MENU)).toHaveCount(0);
    await expect(page.locator(MARK)).toHaveCount(0);
    if (action === "ignore-all") {
      expect(
        await page.evaluate(() =>
          window.proofingHarness?.ignoredWords.has("contestaçao"),
        ),
      ).toBe(true);
    }
    if (action === "add-to-dictionary") {
      expect(
        await page.evaluate(() =>
          window.proofingHarness?.addedWords.has("contestaçao"),
        ),
      ).toBe(true);
    }
  }
});

test("portalled menu inherits the dark editor theme above a Balloon shell", async ({
  page,
}, testInfo) => {
  await openHarness(page, "balloon", "dark");
  await rightClickIssue(page);
  await expect(page.locator(SUGGESTION)).toHaveText("contestação");
  const portal = page.locator(".oasis-editor-portal-theme").filter({
    has: page.locator(MENU),
  });
  await expect(portal).toHaveAttribute("data-theme", "dark");
  const zIndex = await page
    .locator(MENU)
    .evaluate((element) => Number(getComputedStyle(element).zIndex));
  expect(zIndex).toBeGreaterThan(1_000_000);
  await screenshot(page, testInfo, "balloon-dark-proofing-menu.png");
});

test("touch long-press opens proofing actions", async ({ browser, browserName }) => {
  test.skip(browserName !== "chromium", "CDP touch gesture is Chromium-only");
  const context = await browser.newContext({
    viewport: { width: 1100, height: 800 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await openHarness(page, "document");
  const point = await markPoint(page);
  const session = await context.newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: point.x, y: point.y }],
  });
  await page.waitForTimeout(650);
  await session.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await expect(page.locator(MENU)).toBeVisible();
  await expect(page.locator(SUGGESTION)).toHaveText("contestação");
  await context.close();
});

declare global {
  interface Window {
    proofingHarness?: {
      latestText: string;
      suggests: unknown[];
      ignoredWords: Set<string>;
      addedWords: Set<string>;
    };
  }
}
