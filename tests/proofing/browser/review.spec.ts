import { expect, test, type Page, type TestInfo } from "@playwright/test";

const MARK = "[data-testid='editor-proofing-mark']";
const PANEL = "[data-testid='proofing-panel']";
const INPUT = "[data-testid='editor-input']";
const LANGUAGE = "[data-testid='editor-toolbar-proofing-language']";
const NO_PROOF = "[data-testid='editor-toolbar-no-proof']";

type Shell = "document" | "inline" | "balloon";

async function openHarness(
  page: Page,
  shell: Shell,
  options: { readOnly?: boolean; unavailable?: boolean } = {},
): Promise<void> {
  const query = new URLSearchParams({ shell });
  if (options.readOnly) query.set("readOnly", "true");
  if (options.unavailable) query.set("unavailable", "true");
  await page.goto(`/tests/proofing/browser/review.html?${query}`);
  await page.locator("canvas").first().waitFor();
  if (!options.unavailable) await expect(page.locator(MARK)).toHaveCount(2);
  const dismissWelcome = page.getByRole("button", {
    name: /Not now|Agora não/i,
  });
  await dismissWelcome.click({ timeout: 2_000 }).catch(() => undefined);
}

async function screenshot(
  page: Page,
  info: TestInfo,
  name: string,
): Promise<void> {
  await page.screenshot({ path: info.outputPath(name), fullPage: true });
}

async function openProofingControls(page: Page, shell: Shell): Promise<void> {
  const input = page.locator(INPUT);
  await input.focus();
  await input.press("F7");
  await expect(page.locator(PANEL)).toBeVisible();
  await page.locator("[data-testid='proofing-panel-close']").click();
  if (shell === "balloon") {
    await expect(page.locator("[data-testid='editor-balloon-more']")).toBeVisible();
    await page.locator("[data-testid='editor-balloon-more']").click();
  } else {
    const reviewTab = page.locator("[data-testid='editor-ribbon-tab-review']");
    if (await reviewTab.count()) await reviewTab.click();
  }
  await expect(page.locator(LANGUAGE)).toBeVisible();
  await expect(page.locator(NO_PROOF)).toBeVisible();
}

for (const shell of ["document", "inline", "balloon"] as const) {
  test(`F7 navigation is finite and story ordered: ${shell}`, async ({
    page,
  }, testInfo) => {
    await openHarness(page, shell);
    const input = page.locator(INPUT);
    await input.focus();
    await input.press("F7");
    await expect(page.locator(PANEL)).toBeVisible();
    await expect(page.locator(".oasis-proofing-word")).toHaveText("contestaçao");
    await input.press("F7");
    await expect(page.locator(".oasis-proofing-word")).toHaveText("saude");
    await input.press("F7");
    await expect(page.locator(".oasis-proofing-word")).toHaveText("contestaçao");
    await expect(page.locator("[data-testid='proofing-panel-wrapped']")).toBeVisible();
    await input.press("Shift+F7");
    await expect(page.locator(".oasis-proofing-word")).toHaveText("saude");
    await screenshot(page, testInfo, `${shell}-proofing-review.png`);
  });

  test(`language and noProof controls mutate real run metadata: ${shell}`, async ({
    page,
  }) => {
    await openHarness(page, shell);
    await openProofingControls(page, shell);
    await page.locator(LANGUAGE).selectOption("en-US");
    await expect
      .poll(() =>
        page.evaluate(() =>
          window.reviewHarness?.languageTags.some(
            (tag) =>
              tag?.value === "en-US" &&
              tag.eastAsia === "ja-JP" &&
              tag.bidi === "ar-SA",
          ),
        ),
      )
      .toBe(true);

    await page.locator(NO_PROOF).click();
    await expect(page.locator(MARK)).toHaveCount(1);
    await expect
      .poll(() => page.evaluate(() => window.reviewHarness?.noProofValues))
      .toContain(true);
    if (shell === "balloon" && !(await page.locator(NO_PROOF).isVisible())) {
      await page.locator("[data-testid='editor-balloon-more']").click();
    }
    await page.locator(NO_PROOF).click();
    await expect(page.locator(MARK)).toHaveCount(2);
    await expect
      .poll(() => page.evaluate(() => window.reviewHarness?.noProofValues))
      .not.toContain(true);
  });
}

test("Ignore Once advances and Check Again explicitly revives the occurrence", async ({
  page,
}) => {
  await openHarness(page, "document");
  const input = page.locator(INPUT);
  await input.focus();
  await input.press("F7");
  await input.press("F7");
  await expect(page.locator(".oasis-proofing-word")).toHaveText("saude");
  await page.locator("[data-testid='proofing-panel-ignore-once']").click();
  await expect(page.locator(".oasis-proofing-word")).toHaveText("contestaçao");
  await expect(page.locator(MARK)).toHaveCount(1);

  await input.press("F7");
  await expect(page.locator(".oasis-proofing-word")).toHaveText("contestaçao");
  await expect(page.locator(MARK)).toHaveCount(1);
  await page.locator("[data-testid='proofing-panel-check-again']").click();
  await expect(page.locator(MARK)).toHaveCount(2);
  await input.press("F7");
  await expect(page.locator(".oasis-proofing-word")).toHaveText("saude");
});

test("pane suggestion applies a real correction", async ({ page }) => {
  await openHarness(page, "document");
  const input = page.locator(INPUT);
  await input.focus();
  await input.press("F7");
  const suggestion = page.locator("[data-testid='proofing-panel-suggestion-0']");
  await expect(suggestion).toHaveText("contestação");
  await suggestion.click();
  await expect
    .poll(() => page.evaluate(() => window.reviewHarness?.latestTexts[0]))
    .toBe("O autor apresentou a contestação.");
  await expect(page.locator(MARK)).toHaveCount(1);
});

test("read-only F7 inspects issues but disables corrections", async ({ page }) => {
  await openHarness(page, "document", { readOnly: true });
  const input = page.locator(INPUT);
  await input.focus();
  await input.press("F7");
  await expect(page.locator(PANEL)).toBeVisible();
  await expect(page.locator("[data-testid='proofing-panel-suggestion-0']")).toBeDisabled();
  await input.press("F7");
  await expect(page.locator(".oasis-proofing-word")).toHaveText("saude");
  expect(
    await page.evaluate(() =>
      window.reviewHarness?.client.commands.canExecute("setProofingLanguage"),
    ),
  ).toBe(false);
  expect(
    await page.evaluate(() =>
      window.reviewHarness?.client.commands.canExecute("noProof"),
    ),
  ).toBe(false);
});

test("missing language data is not reported as a clean result", async ({ page }) => {
  await openHarness(page, "document", { unavailable: true });
  const input = page.locator(INPUT);
  await input.focus();
  await input.press("F7");
  await expect(page.locator("[data-testid='proofing-panel-status']")).toContainText(
    "Language data unavailable",
  );
  await expect(page.locator("[data-testid='proofing-panel-status']")).not.toContainText(
    "No spelling or grammar issues",
  );
});

test("F7 is editor-local and does not hijack outside focus", async ({ page }) => {
  await openHarness(page, "document");
  const outside = page.locator("#outside");
  await outside.focus();
  await outside.press("F7");
  await expect(page.locator(PANEL)).toHaveCount(0);
  const input = page.locator(INPUT);
  await input.focus();
  await input.press("F7");
  await expect(page.locator(PANEL)).toBeVisible();
});

declare global {
  interface Window {
    reviewHarness?: {
      client: {
        commands: {
          canExecute: (command: string) => boolean;
        };
      };
      latestTexts: string[];
      languageTags: Array<{
        value?: string | null;
        eastAsia?: string | null;
        bidi?: string | null;
      } | null>;
      noProofValues: Array<boolean | null>;
    };
  }
}
