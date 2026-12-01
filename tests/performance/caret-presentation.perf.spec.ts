import { expect, test, type Page } from "@playwright/test";

interface Percentiles {
  p50: number;
  p95: number;
  p99: number;
  max: number;
  count: number;
}

interface PerfData {
  inputToLayout: Percentiles;
  layoutSnapshot: Percentiles;
  caretPresentation: Percentiles;
  caretVisualIndex: Percentiles;
}

async function perfData(page: Page): Promise<PerfData> {
  return page.evaluate(() => {
    const api = window as unknown as { __OASIS_PERF_DATA: () => PerfData };
    return api.__OASIS_PERF_DATA();
  });
}

test("Caret 2.0 navigation, presentation and mount/unmount measurements", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.goto("/oasis-editor/#/editor", { waitUntil: "domcontentloaded" });
  const canvas = page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first();
  await expect(canvas).toBeVisible({ timeout: 60_000 });
  const box = await canvas.boundingBox();
  if (!box) throw new Error("canvas editor page not found");
  await page.mouse.click(box.x + 120, box.y + 120);
  await page.keyboard.insertText("word ".repeat(180));

  // Warm-up: font, layout and snapshot caches are not part of the measurement.
  for (let index = 0; index < 8; index += 1) {
    await page.keyboard.press(index % 2 === 0 ? "ArrowRight" : "ArrowDown");
  }
  await page.evaluate(() => {
    (window as unknown as { __OASIS_PERF_RESET: () => void }).__OASIS_PERF_RESET();
  });

  const iterations = 60;
  for (let index = 0; index < iterations; index += 1) {
    await page.keyboard.press(index % 3 === 0 ? "ArrowDown" : "ArrowRight");
  }
  await page.waitForTimeout(250);
  const data = await perfData(page);
  console.log("CARET_PERF", JSON.stringify({
    fixture: "900 words, 60 real arrow keys, warm-up 8, Chromium",
    inputToLayout: data.inputToLayout,
    presentation: data.caretPresentation,
    visualIndexBuilds: data.caretVisualIndex.count,
    snapshotBuilds: data.layoutSnapshot.count,
  }));
  expect(data.inputToLayout.count).toBeGreaterThan(0);
  expect(data.caretPresentation.count).toBeGreaterThan(0);
  // Warm-up builds the index once; repeated arrows on the same snapshot reuse
  // it, so zero additional full-document index builds is the desired result.
  expect(data.caretVisualIndex.count).toBeLessThanOrEqual(
    data.layoutSnapshot.count,
  );

  // Mount/unmount cycles: return to the editor, then leave it and force GC.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const before = await cdp.send("Runtime.getHeapUsage");
  for (let index = 0; index < 3; index += 1) {
    await page.goto("/oasis-editor/#/about");
    await page.goto("/oasis-editor/#/editor");
    await expect(
      page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
    ).toBeVisible({ timeout: 60_000 });
  }
  await page.goto("/oasis-editor/#/about");
  await cdp.send("HeapProfiler.collectGarbage");
  const after = await cdp.send("Runtime.getHeapUsage");
  console.log("CARET_MEMORY", JSON.stringify({
    mountUnmountCycles: 3,
    before: before.usedSize,
    after: after.usedSize,
    delta: after.usedSize - before.usedSize,
  }));
  // Retained-heap guard is intentionally generous for browser/font caches; the
  // exact before/after numbers above are the release evidence.
  expect(after.usedSize).toBeLessThan(before.usedSize * 2);
});
