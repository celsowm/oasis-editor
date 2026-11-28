#!/usr/bin/env node
/** Focused cross-engine regression for the reported blank style gallery. */
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { expect } from "@playwright/test";
import { createSuite, openGroup, waitForRibbonSettled, writeVerification } from "./lib/ribbon-suite.mjs";
import { waitForRibbonReference } from "./ribbon-reference-ready.mjs";

const galleryClass = "oasis-editor-style-gallery-ribbon";
const activeStyle = '[data-style-id="GalleryRegressionHeading"]';
const expandTestId = "editor-toolbar-style-expand";
const { base, engine, output, records, browser, sha } = await createSuite("style-gallery");
try {
  for (const theme of ["light", "dark"]) {
    for (const locale of ["en", "pt-BR"]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      try {
        await page.goto(`${base}/tests/browser/ribbon/?theme=${theme}&locale=${locale}`);
        await waitForRibbonReference(page);
        await page.evaluate(async () => {
          const { getDocumentParagraphs, paragraphOffsetToPosition } = await import("/src/core/model.ts");
          const client = window.ribbonReference.client;
          const doc = client.document.get();
          doc.styles = {
            ...doc.styles,
            GalleryRegressionHeading: {
              id: "GalleryRegressionHeading",
              name: "Custom regression heading",
              type: "paragraph",
              qFormat: true,
              uiPriority: 100,
              textStyle: { bold: true, fontSize: 24 },
            },
          };
          const paragraph = getDocumentParagraphs(doc)[0];
          paragraph.style = { ...paragraph.style, styleId: "GalleryRegressionHeading" };
          client.document.load(doc);
          const pos = paragraphOffsetToPosition(paragraph, 0);
          client.selection.set({ anchor: pos, focus: pos });
          await document.fonts.ready;
        });
        await waitForRibbonSettled(page);
        const gallery = page.locator(
          `[data-testid="editor-ribbon-panel"] > [data-ribbon-group="styles"] .oasis-editor-ribbon-group-content .${galleryClass}:visible`,
        );
        await expect(gallery).toBeVisible();
        const strip = gallery.locator(".oasis-editor-style-gallery-strip");
        const active = strip.locator(activeStyle);
        const originalWidth = await gallery.evaluate((el) => el.style.width);
        for (const width of [131, 131.5, 132, 105, 86, 212, 238]) {
          await gallery.evaluate((el, width) => { el.style.width = `${width}px`; }, width);
          // Visibility alone is not sufficient: Playwright considers a card
          // clipped by its parent visible, and ResizeObserver runs asynchronously.
          // Wait for the actual slot count AND unclipped geometry to converge.
          await expect.poll(async () => strip.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const cards = [...el.querySelectorAll(".oasis-editor-style-gallery-card")];
            const expected = Math.max(1, Math.floor(r.width / 106));
            return cards.length === expected &&
              cards.every((card) => {
                const b = card.getBoundingClientRect();
                return b.left >= r.left - 0.5 && b.right <= r.right + 0.5;
              }) && cards.some((card) => {
                const sample = card.querySelector(".oasis-editor-style-gallery-sample");
                return card.dataset.styleId === "GalleryRegressionHeading" &&
                  card.getAttribute("aria-selected") === "true" &&
                  sample?.textContent?.trim() === "AaBb" &&
                  sample.getBoundingClientRect().height > 0 &&
                  card.querySelector(".oasis-editor-style-gallery-name")?.textContent === "Custom regression heading";
              });
          }), { message: `Style gallery did not settle at ${width}px in ${engine}` }).toBe(true);
          await expect(active).toBeVisible();
          await expect(active).toHaveAttribute("aria-selected", "true");
          await expect(active.locator(".oasis-editor-style-gallery-sample")).toHaveText("AaBb");
          await expect(active.locator(".oasis-editor-style-gallery-name")).toHaveText("Custom regression heading");
          await expect(strip.locator(".oasis-editor-style-gallery-placeholder")).toHaveCount(0);
          if (width === 105) {
            await page.screenshot({ path: resolve(output, `${engine}-${theme}-${locale}-compact-preview.png`) });
          }
          const geometry = await strip.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return {
              width: r.width,
              cards: [...el.querySelectorAll(".oasis-editor-style-gallery-card")].map((card) => {
                const b = card.getBoundingClientRect();
                return { id: card.dataset.styleId, left: b.left - r.left, right: b.right - r.left };
              }),
              placeholder: el.querySelector(".oasis-editor-style-gallery-placeholder")?.textContent ?? null,
            };
          });
          assert.ok(geometry.cards.length || geometry.placeholder, "Blank strip");
          for (const card of geometry.cards) {
            assert.ok(card.left >= -0.5 && card.right <= geometry.width + 0.5, JSON.stringify(geometry));
          }
          records.push({ sha, engine, theme, locale, requestedWidth: width, ...geometry });
        }
        await gallery.evaluate((el, width) => { el.style.width = width; }, originalWidth);
        // Reduce the actual embedded editor width without shrinking the browser viewport.
        const host = page.locator("#ribbon-reference-root");
        const groupMenu = page.locator(".oasis-editor-ribbon-collapsed-menu:visible");
        for (const width of [1200, 1050, 900, 750]) {
          await host.evaluate((el, width) => { el.style.width = `${width}px`; }, width);
          const expand = await openGroup(page, "styles", expandTestId);
          const preview = expand.locator("..").locator(".oasis-editor-style-gallery-strip");
          const selected = preview.locator(activeStyle);
          await expect(selected.locator(".oasis-editor-style-gallery-sample")).toBeVisible();
          await expect(selected).toHaveAttribute("aria-selected", "true");
          await expect(preview.locator(".oasis-editor-style-gallery-placeholder")).toHaveCount(0);
          if (await groupMenu.count()) {
            await page.keyboard.press("Escape");
            await expect(groupMenu).toHaveCount(0);
          }
        }
        await host.evaluate((el) => { el.style.width = "100%"; });
        await waitForRibbonSettled(page);
        await expect(gallery).toBeVisible();
        await gallery.getByTestId(expandTestId).click();
        const panel = page.getByTestId("editor-toolbar-style-panel");
        await expect(panel).toBeVisible();
        await expect(panel.locator(activeStyle)).toHaveAttribute("aria-selected", "true");
        await expect.poll(async () => {
          const rect = await panel.boundingBox();
          return !!rect && rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 1440.5 && rect.y + rect.height <= 900.5;
        }).toBe(true);
        await page.screenshot({ path: resolve(output, `${engine}-${theme}-${locale}.png`) });
        await page.keyboard.press("Escape");
        await expect(panel).toHaveCount(0);
        assert.deepEqual(errors, []);
      } finally {
        await page.close();
      }
    }
  }
  await writeVerification(output, { sha, engine, records });
} finally {
  await browser.close();
}
