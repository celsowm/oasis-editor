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
  const designTab = page.getByTestId("editor-ribbon-tab-smartArtDesign");
  await expect(designTab).toHaveAttribute("aria-selected", "true");
  const nodesMenu = page.getByTestId("editor-toolbar-smartart-design-nodes");
  const colorsMenu = page.getByTestId("editor-toolbar-smartart-design-colors");
  const sizeMenu = page.getByTestId("editor-toolbar-smartart-design-size");
  await expect(
    page.getByTestId("editor-toolbar-smartart-design-layout"),
  ).toBeVisible();
  await nodesMenu.click();
  await expect(page.getByTestId("editor-smartart-node-editor")).toBeVisible();
  await expect(page.getByTestId("editor-smartart-node-text")).toHaveValue(
    "First",
  );
  const text = page.getByTestId("editor-smartart-node-text");
  await text.fill("Diretoria");
  await page.getByTestId("editor-smartart-apply-text").click();
  await expect(text).toHaveValue("Diretoria");
  await page.getByTestId("editor-smartart-move-down").click();
  const outline = page.getByTestId("editor-smartart-node-select");
  await expect(outline).toHaveValue("2");
  await expect(outline.locator("option").nth(1)).toHaveAttribute("value", "3");
  await expect(outline.locator("option").nth(2)).toHaveAttribute("value", "2");
  await expect(text).toHaveValue("Diretoria");
  await nodesMenu.click();
  await colorsMenu.click();
  const teal = page.getByTestId("editor-smartart-palette-teal");
  await teal.click();
  await expect(teal).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByTestId("editor-smartart-palette-blue"),
  ).toHaveAttribute("aria-pressed", "false");
  const reset = page.getByTestId("editor-smartart-reset-formatting");
  await reset.click();
  await expect(reset).toBeDisabled();
  await expect(page.getByTestId("editor-smartart-palette-blue")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await colorsMenu.click();
  await sizeMenu.click();
  const width = page.getByTestId("editor-smartart-width");
  await width.fill("360");
  await page.getByTestId("editor-smartart-resize").click();
  await expect(width).toHaveValue("360");
  await sizeMenu.click();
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
  await sizeMenu.click();
  await expect(page.getByTestId("editor-smartart-width")).not.toHaveValue(
    "360",
  );
  expect(errors).toEqual([]);
});

test("production exported SmartArt reimports for direct source-node selection and text editing", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2200, height: 1000 });
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
    localStorage.setItem("oasis-site-language", "pt");
  });
  await page.goto("/oasis-editor/#/editor", { waitUntil: "load" });
  const canvasPage = page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first();
  await expect(canvasPage).toBeVisible();
  await page.getByTestId("editor-ribbon-tab-insert").click();
  const menu = page.getByTestId("editor-toolbar-insert-smartart");
  await menu.click();
  await page.getByTestId("editor-toolbar-smartart-orgChart").click();
  const selection = page.locator(".oasis-editor-smartart-selection-overlay");
  await expect(selection).toBeVisible();
  const originalBox = await selection.boundingBox();
  const originalPage = await canvasPage.boundingBox();
  if (!originalBox || !originalPage)
    throw Error("Authored SmartArt placement missing");
  const relative = {
    x: originalBox.x - originalPage.x + originalBox.width * 0.1833,
    y: originalBox.y - originalPage.y + originalBox.height * 0.729,
  };

  const exportDocx = async (): Promise<Buffer> => {
    await page.getByTestId("editor-ribbon-tab-file").click();
    const pending = page.waitForEvent("download");
    await page.getByTestId("editor-toolbar-export-docx").click();
    const download = await pending;
    const path = await download.path();
    if (!path) throw Error("Missing downloaded DOCX");
    return (await import("node:fs/promises")).readFile(path);
  };
  const original = await exportDocx();
  await page.getByTestId("editor-import-docx-input").setInputFiles({
    name: "smartart-roundtrip.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: original,
  });
  await page
    .getByTestId("editor-import-overlay")
    .waitFor({ state: "detached", timeout: 60_000 });
  await page.getByTestId("editor-ribbon-tab-insert").click();
  // Click the first child in the same painted object. The original file is
  // generated through production export, so no third-party fixture is needed.
  await expect
    .poll(
      async () => {
        const bounds = await canvasPage.boundingBox();
        if (!bounds) return false;
        await page.mouse.click(bounds.x + relative.x, bounds.y + relative.y);
        return (
          (await selection.isVisible()) &&
          (await selection.locator(".oasis-editor-resize-handle").count()) === 0
        );
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  await expect(
    page.getByTestId("editor-ribbon-tab-smartArtDesign"),
  ).toHaveAttribute("aria-selected", "true");
  for (const section of ["layout", "colors", "size"])
    await expect(
      page.getByTestId(`editor-toolbar-smartart-design-${section}`),
    ).toHaveCount(0);
  await page.getByTestId("editor-toolbar-smartart-design-nodes").click();
  await expect(
    page.getByTestId("editor-smartart-source-node-editor"),
  ).toBeVisible();
  const text = page.getByTestId("editor-smartart-source-node-text");
  await expect(text).toHaveValue("First");
  await text.fill("Nó importado");
  await page.getByTestId("editor-smartart-source-apply-text").click();
  await expect(text).toHaveValue("Nó importado");
  await expect(selection.locator(".oasis-editor-resize-handle")).toHaveCount(0);
  // Verify the actual downloaded package: both label copies change and
  // the unrelated diagram definitions are retained byte-for-byte.
  const updated = await exportDocx();
  const JSZip = (await import("jszip")).default;
  const before = await JSZip.loadAsync(original);
  const after = await JSZip.loadAsync(updated);
  for (const name of ["data", "drawing", "layout", "style", "colors"]) {
    const path = `word/diagrams/${name}1.xml`;
    const oldXml = await before.file(path)!.async("string");
    const newXml = await after.file(path)!.async("string");
    expect(newXml).toBe(
      name === "data" || name === "drawing"
        ? oldXml.replace(">First<", ">Nó importado<")
        : oldXml,
    );
  }
});
