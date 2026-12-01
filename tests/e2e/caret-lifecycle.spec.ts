import { expect, test, type Page } from "@playwright/test";

async function gotoEditor(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.goto("/oasis-editor/index.html", { waitUntil: "domcontentloaded" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
}

async function focusCanvas(page: Page): Promise<void> {
  const canvasPage = page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first();
  const box = await canvasPage.boundingBox();
  if (!box) throw new Error("canvas editor page not found");
  await page.mouse.click(box.x + 120, box.y + 120);
  await expect(page.locator("textarea.oasis-editor-input")).toBeFocused();
}

const caret = (page: Page) => page.locator(".oasis-editor-caret").first();

test("Caret 2.0 navigates wrapped visual lines and keeps input anchored", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.insertText("word ".repeat(90));
  await page.waitForTimeout(250);
  await page.keyboard.press("Home");
  await page.waitForTimeout(200);

  const firstTop = await caret(page).evaluate((element) =>
    Number.parseFloat((element as HTMLElement).style.top),
  );
  await page.keyboard.press("ArrowDown");
  await expect
    .poll(
      async () =>
        caret(page).evaluate((element) =>
          Number.parseFloat((element as HTMLElement).style.top),
        ),
      { timeout: 10_000 },
    )
    .toBeGreaterThan(firstTop);

  // At rest the hidden IME textarea and painted caret share the logical target.
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const overlay = document.querySelector(
            ".oasis-editor-caret",
          ) as HTMLElement;
          const input = document.querySelector(
            "textarea.oasis-editor-input",
          ) as HTMLTextAreaElement;
          return Math.abs(
            Number.parseFloat(overlay.style.top) -
              Number.parseFloat(input.style.top),
          );
        }),
      { timeout: 10_000 },
    )
    .toBeLessThanOrEqual(1);
  const geometry = await page.evaluate(() => {
    const overlay = document.querySelector(
      ".oasis-editor-caret",
    ) as HTMLElement;
    const input = document.querySelector(
      "textarea.oasis-editor-input",
    ) as HTMLTextAreaElement;
    return {
      caretLeft: Number.parseFloat(overlay.style.left),
      inputLeft: Number.parseFloat(input.style.left),
      caretTop: Number.parseFloat(overlay.style.top),
      inputTop: Number.parseFloat(input.style.top),
      presentation: overlay.classList.contains("oasis-editor-caret-painted"),
      cssAnimation: getComputedStyle(overlay).animationName,
    };
  });
  expect(geometry.presentation).toBe(true);
  expect(geometry.cssAnimation).toBe("none");
  expect(Math.abs(geometry.caretLeft - geometry.inputLeft)).toBeLessThanOrEqual(1);
  expect(Math.abs(geometry.caretTop - geometry.inputTop)).toBeLessThanOrEqual(1);
});

test("Caret 2.0 glides after a real ArrowRight and lands exactly", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.type("abcdefgh");
  await page.keyboard.press("Home");
  await page.waitForTimeout(250);

  const sampling = page.evaluate(async () => {
    const overlay = document.querySelector(".oasis-editor-caret") as HTMLElement;
    const samples: Array<{ at: number; left: number }> = [];
    const started = performance.now();
    const read = (): void => {
      samples.push({
        at: performance.now() - started,
        left: Number.parseFloat(overlay.style.left),
      });
    };
    read();
    for (const delay of [16, 50, 100, 180]) {
      await new Promise<void>((resolve) => {
        setTimeout(() => {
          read();
          resolve();
        }, delay);
      });
    }
    return samples;
  });
  await page.keyboard.press("ArrowRight");
  const samples = await sampling;
  const first = samples[0]!.left;
  const last = samples[samples.length - 1]!.left;
  expect(last).toBeGreaterThan(first);
  expect(
    samples.some((sample) => sample.left > first && sample.left < last),
  ).toBe(true);
});

test("Caret 2.0 records stable and glide visual references", async ({
  page,
}, testInfo) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.type("abcdefgh");
  await page.keyboard.press("Home");
  await page.waitForTimeout(200);
  await page.screenshot({ path: testInfo.outputPath("caret-rest.png") });
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(40);
  await page.screenshot({ path: testInfo.outputPath("caret-glide-40ms.png") });
  await page.waitForTimeout(150);
  await page.screenshot({ path: testInfo.outputPath("caret-landed.png") });
  console.log("CARET_REFERENCE", JSON.stringify({
    browser: testInfo.project.name,
    zoom: "100%",
    font: "bundled Calibri/Carlito",
    keys: ["Home", "ArrowRight"],
    expectedLogicalOffset: 1,
    screenshots: ["caret-rest.png", "caret-glide-40ms.png", "caret-landed.png"],
  }));
});

test("Caret 2.0 blink advances opacity without a CSS animation", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.type("abc");
  const opacities = await page.evaluate(async () => {
    const overlay = document.querySelector(".oasis-editor-caret") as HTMLElement;
    const values: number[] = [];
    for (let index = 0; index < 16; index += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 60));
      values.push(Number.parseFloat(overlay.style.opacity || "1"));
    }
    return values;
  });
  expect(new Set(opacities).size).toBeGreaterThan(1);
  expect(opacities.some((value) => value > 0 && value < 1)).toBe(true);
});
