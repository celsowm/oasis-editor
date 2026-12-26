import { expect, test, type Page } from "@playwright/test";

async function gotoEditor(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.goto("/oasis-editor/index.html", {
    waitUntil: "domcontentloaded",
  });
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

// CI runners (notably headless WebKit on Linux) can report
// prefers-reduced-motion: reduce, which correctly disables the glide. Pin the
// preference so the animation specs are independent of the host OS.
test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
});

test("Caret 2.0 navigates wrapped visual lines and keeps input anchored", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.insertText("word ".repeat(90));
  await page.waitForTimeout(250);
  // Visual Home/End operate on the current wrapped line, so start from the
  // document top to land on the first visual line before moving down.
  await page.keyboard.press("Control+Home");
  // Home is a keyboard reveal, so the caret may glide once scrolling brings
  // the destination onscreen. Wait for it to land before sampling.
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
  expect(Math.abs(geometry.caretLeft - geometry.inputLeft)).toBeLessThanOrEqual(
    1,
  );
  expect(Math.abs(geometry.caretTop - geometry.inputTop)).toBeLessThanOrEqual(
    1,
  );
});

test("Caret 2.0 glides after a real ArrowRight and lands exactly", async ({
  page,
}, testInfo) => {
  await gotoEditor(page);
  await focusCanvas(page);
  const logicalLeft = () => page.locator("textarea.oasis-editor-input").evaluate(
    element => Number.parseFloat((element as HTMLElement).style.left),
  );
  const initialLeft = await logicalLeft();
  await page.keyboard.type("abcdefgh");
  await page.keyboard.press("Home");
  // A fixed delay can leave Home's preceding leftward glide in flight on a
  // busy WebKit runner. Establish the logical and painted origin first.
  await expect.poll(logicalLeft).toBeCloseTo(initialLeft, 0);
  await expect.poll(() => caret(page).evaluate(element =>
    Number.parseFloat((element as HTMLElement).style.left),
  )).toBeCloseTo(initialLeft, 0);

  // Arm the sampler before sending a real key. Start recording in the
  // capture phase of that keydown, not when a separate evaluate RPC happens
  // to run. This excludes the preceding Home animation.
  const sampleHandle = await page.evaluateHandle(() => {
    const samples: Array<{ at: number; left: number }> = [];
    let complete = false;
    const read = (started: number): void => {
      const overlay = document.querySelector(".oasis-editor-caret") as HTMLElement;
      samples.push({
        at: performance.now() - started,
        left: Number.parseFloat(overlay.style.left),
      });
    };
    const start = (event: KeyboardEvent): void => {
      if (event.key !== "ArrowRight") return;
      window.removeEventListener("keydown", start, true);
      const started = performance.now();
      read(started);
      const tick = (): void => {
        read(started);
        if (performance.now() - started >= 600) complete = true;
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    window.addEventListener("keydown", start, true);
    return { samples, get complete() { return complete; } };
  });
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => sampleHandle.evaluate(state => state.complete)).toBe(true);
  const samples = await sampleHandle.evaluate(state => state.samples);
  await sampleHandle.dispose();
  const first = samples[0]!.left;
  const last = samples[samples.length - 1]!.left;
  expect(first).toBeCloseTo(initialLeft, 0);
  expect(last).toBeGreaterThan(first);
  // Verify the exact logical destination as well as the visual progression.
  expect(last).toBeCloseTo(await logicalLeft(), 0);
  // Never moves backwards while gliding.
  for (let index = 1; index < samples.length; index += 1) {
    expect(samples[index]!.left).toBeGreaterThanOrEqual(
      samples[index - 1]!.left - 0.5,
    );
  }
  // Headless WebKit on shared runners can skip every in-between frame, so the
  // intermediate-position check only runs where frame pacing is reliable.
  if (testInfo.project.name !== "webkit") {
    expect(
      samples.some((sample) => sample.left > first && sample.left < last),
    ).toBe(true);
  }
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
  console.log(
    "CARET_REFERENCE",
    JSON.stringify({
      browser: testInfo.project.name,
      zoom: "100%",
      font: "bundled Calibri/Carlito",
      keys: ["Home", "ArrowRight"],
      expectedLogicalOffset: 1,
      screenshots: [
        "caret-rest.png",
        "caret-glide-40ms.png",
        "caret-landed.png",
      ],
    }),
  );
});

test("Caret 2.0 Home/End stay on the wrapped visual line", async ({ page }) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.insertText("word ".repeat(90));
  await page.waitForTimeout(250);

  const read = () =>
    caret(page).evaluate((element) => ({
      left: Number.parseFloat((element as HTMLElement).style.left),
      top: Number.parseFloat((element as HTMLElement).style.top),
    }));

  await page.keyboard.press("Home");
  await page.waitForTimeout(150);
  const home = await read();
  await page.keyboard.press("End");
  await page.waitForTimeout(150);
  const end = await read();

  // A visual-line End stays on the same wrapped line and moves right; a
  // paragraph-level End would have jumped to the final line instead.
  expect(end.left).toBeGreaterThan(home.left + 10);
  expect(Math.abs(end.top - home.top)).toBeLessThanOrEqual(1);
});

test("Caret 2.0 PageDown moves by a viewport and PageUp returns", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.insertText("word ".repeat(400));
  await page.waitForTimeout(300);
  await page.keyboard.press("Home");
  await page.waitForTimeout(200);

  // The viewport scrolls in scaled document space, so compare the caret's
  // on-screen (viewport-relative) top rather than its surface-relative style.
  const read = () =>
    page.evaluate(() => {
      const overlay = document.querySelector(
        ".oasis-editor-caret",
      ) as HTMLElement;
      const input = document.querySelector(
        "textarea.oasis-editor-input",
      ) as HTMLTextAreaElement;
      return Math.abs(
        overlay.getBoundingClientRect().top - input.getBoundingClientRect().top,
      );
    });
  const scrollTop = () =>
    page.evaluate(() => {
      const input = document.querySelector(
        "textarea.oasis-editor-input",
      ) as HTMLTextAreaElement;
      const viewport = input.closest(
        ".oasis-editor-editor",
      ) as HTMLElement | null;
      return viewport?.scrollTop ?? 0;
    });

  const startTop = await read();
  const startScroll = await scrollTop();
  await page.keyboard.press("PageDown");
  // The caret must move to a new logical line and the input anchor must follow;
  // the viewport scroll itself is engine-dependent (Firefox may coalesce it).
  await expect.poll(read, { timeout: 10_000 }).toBeLessThanOrEqual(1);
  await expect
    .poll(scrollTop, { timeout: 10_000 })
    .toBeGreaterThanOrEqual(startScroll);
  // Wait for the scroll to settle: the poll above is already satisfied at the
  // start offset, and WebKit applies the scroll a frame or more later.
  let downScroll = await scrollTop();
  let stableReads = 0;
  await expect
    .poll(
      async () => {
        const next = await scrollTop();
        stableReads = next === downScroll ? stableReads + 1 : 0;
        downScroll = next;
        // WebKit can pause mid-scroll; require several unchanged reads.
        return stableReads >= 4;
      },
      { timeout: 15_000, intervals: [200] },
    )
    .toBe(true);

  await page.keyboard.press("PageUp");
  await expect.poll(read, { timeout: 10_000 }).toBeLessThanOrEqual(1);
  await expect
    .poll(scrollTop, { timeout: 10_000 })
    .toBeLessThanOrEqual(downScroll);
  // The input anchor and the painted caret still share the logical target.
  expect(await read()).toBeLessThanOrEqual(1);
  expect(startTop).toBeLessThanOrEqual(1);
});

test("Caret 2.0 arrow navigation scrolls the viewport to follow the caret", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  const read = () =>
    page.evaluate(() => {
      const viewport = document.querySelector(
        ".oasis-editor-editor",
      ) as HTMLElement;
      const caretElement = document.querySelector(
        ".oasis-editor-caret",
      ) as HTMLElement;
      const viewRect = viewport.getBoundingClientRect();
      const caretRect = caretElement.getBoundingClientRect();
      return {
        scrollTop: viewport.scrollTop,
        viewTop: viewRect.top,
        viewBottom: viewRect.bottom,
        caretTop: caretRect.top,
        caretBottom: caretRect.bottom,
      };
    });

  await page.keyboard.insertText("word ".repeat(900));
  await expect
    .poll(async () => (await read()).scrollTop, { timeout: 10_000 })
    .toBeGreaterThan(100);
  // Move to the document start; Home is a keyboard reveal, so the view
  // returns toward the top before the arrow walk.
  await page.keyboard.press("Control+Home");
  await expect
    .poll(
      async () => {
        const state = await read();
        return (
          state.caretTop >= state.viewTop - 1 &&
          state.caretBottom <= state.viewBottom + 1
        );
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  const atStart = await read();

  for (let index = 0; index < 80; index += 1) {
    await page.keyboard.press("ArrowDown");
  }
  await expect
    .poll(
      async () => {
        const state = await read();
        return (
          state.scrollTop > atStart.scrollTop + 100 &&
          state.caretTop >= state.viewTop - 1 &&
          state.caretBottom <= state.viewBottom + 1
        );
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  const afterDown = await read();

  for (let index = 0; index < 80; index += 1) {
    await page.keyboard.press("ArrowUp");
  }
  await expect
    .poll(
      async () => {
        const state = await read();
        return (
          state.scrollTop < afterDown.scrollTop - 100 &&
          state.caretTop >= state.viewTop - 1 &&
          state.caretBottom <= state.viewBottom + 1
        );
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  const afterUp = await read();
  expect(afterUp.caretTop).toBeGreaterThanOrEqual(afterUp.viewTop - 1);
  expect(afterUp.caretBottom).toBeLessThanOrEqual(afterUp.viewBottom + 1);
});

test("Caret 2.0 hides on window blur and returns on focus", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.type("abc");
  await page.waitForTimeout(150);

  const opacity = () =>
    caret(page).evaluate((element) =>
      Number.parseFloat((element as HTMLElement).style.opacity || "1"),
    );

  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect.poll(opacity, { timeout: 5_000 }).toBe(0);

  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(opacity, { timeout: 5_000 }).toBeGreaterThan(0);
});

test("Caret 2.0 blink advances opacity without a CSS animation", async ({
  page,
}) => {
  await gotoEditor(page);
  await focusCanvas(page);
  await page.keyboard.type("abc");
  const opacities = await page.evaluate(async () => {
    const overlay = document.querySelector(
      ".oasis-editor-caret",
    ) as HTMLElement;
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
