import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadState(fixture: string): unknown {
  return JSON.parse(
    readFileSync(resolve("tests/e2e/fixtures", fixture), "utf8"),
  );
}

const initialState: unknown = loadState("floating-objects-header-state.json");
/** Same header image, but with `wp:anchor@locked` set. */
const lockedState: unknown = loadState(
  "floating-objects-locked-header-state.json",
);
/** Header with distinct first-page and even-page variant images. */
const headerVariantsState: unknown = loadState(
  "floating-objects-header-variants-state.json",
);
/** Same image anchored in the default footer instead of the header. */
const footerState: unknown = loadState("floating-objects-footer-state.json");

/**
 * OT-02 browser evidence for repeated instances: an image anchored in the
 * default header paints once per page with the same object identity. Clicking
 * a page-1 occurrence must place the selection overlay on that occurrence, not
 * on the first page, and dragging it must move every painted instance (one
 * underlying object, one undo entry).
 */
test.describe.configure({ timeout: 180_000 });

// The fixture paginates onto six pages; fit the first three in the viewport so
// the test can click a non-first occurrence without scrolling.
test.use({ viewport: { width: 1400, height: 3800 } });

type Occurrence = {
  paragraphId: string;
  zone: string;
  pageIndex: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

async function gotoEditor(
  page: Page,
  state: unknown = initialState,
  zone: "header" | "footer" = "header",
): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  await page.addInitScript((state: unknown) => {
    (
      window as unknown as { __oasisEditorTestProps?: unknown }
    ).__oasisEditorTestProps = {
      document: {
        initialState: state,
        persistenceEnabled: false,
      },
    };
  }, state);
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
  const pageRect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!pageRect) throw new Error("canvas editor page not found");
  await page.mouse.click(pageRect.x + 40, pageRect.y + 420);
  await expect
    .poll(() => storyOccurrences(page, zone).then((list) => list.length))
    .toBeGreaterThan(1);
}

async function poke(page: Page, x: number, y: number): Promise<void> {
  // The debug snapshot is only rebuilt during hit testing.
  await page.mouse.click(x, y);
  await page.waitForTimeout(80);
}

type PageRect = {
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
};

async function readPages(page: Page): Promise<PageRect[]> {
  return page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!layout) return [];
    return layout.pages.map((entry) => ({ ...entry }));
  });
}

async function storyOccurrences(
  page: Page,
  zone: "header" | "footer",
): Promise<Occurrence[]> {
  return page.evaluate((wantedZone) => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!layout) return [];
    return layout.floatingImages
      .filter((candidate) => candidate.zone === wantedZone)
      .map((candidate) => ({
        paragraphId: candidate.paragraphId,
        zone: candidate.zone,
        pageIndex: candidate.pageIndex,
        left: candidate.left,
        top: candidate.top,
        width: candidate.width,
        height: candidate.height,
      }));
  }, zone);
}

async function headerOccurrences(page: Page): Promise<Occurrence[]> {
  return storyOccurrences(page, "header");
}

test("selecting a repeated header image targets the clicked page instance", async ({
  page,
}) => {
  await gotoEditor(page);
  const occurrences = await headerOccurrences(page);
  expect(occurrences.length).toBeGreaterThan(1);
  expect(new Set(occurrences.map((entry) => entry.paragraphId)).size).toBe(1);
  expect(new Set(occurrences.map((entry) => entry.pageIndex)).size).toBe(
    occurrences.length,
  );

  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  const second = occurrences.find((entry) => entry.pageIndex === 1)!;
  // A single click on a header object only enters the header story; once the
  // zone switch settles, a click on the painted instance selects the image.
  await page.mouse.dblclick(
    second.left + second.width / 2,
    second.top + second.height / 2,
  );
  await page.waitForTimeout(500);
  await page.mouse.click(
    second.left + second.width / 2,
    second.top + second.height / 2,
  );
  await expect(overlay).toBeVisible();
  const box = await overlay.boundingBox();
  if (!box) throw new Error("selection overlay has no box");
  expect(Math.abs(box.x - second.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y - second.top)).toBeLessThanOrEqual(2);

  // The anchor marker points at the owning header paragraph on the same page
  // instance, never at the first page occurrence.
  const marker = page.locator(".oasis-editor-floating-anchor");
  await expect(marker).toHaveCount(1);
  const markerBox = await marker.boundingBox();
  if (!markerBox) throw new Error("anchor marker has no box");
  const pages = await readPages(page);
  const pageOne = pages.find((entry) => entry.index === 1)!;
  expect(markerBox.y).toBeGreaterThanOrEqual(pageOne.top);
  expect(markerBox.y).toBeLessThanOrEqual(pageOne.top + pageOne.height);
  expect(await marker.getAttribute("data-locked")).toBe("false");
  expect(await marker.getAttribute("data-zone")).toBe("header");
});

test("dragging one repeated instance moves every page occurrence in one undo step", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await headerOccurrences(page);
  const selected = before.find((entry) => entry.pageIndex === 1)!;
  const center = {
    x: selected.left + selected.width / 2,
    y: selected.top + selected.height / 2,
  };

  // Enter the header story, then select the page-2 occurrence.
  await page.mouse.dblclick(center.x, center.y);
  await page.waitForTimeout(500);
  await page.mouse.click(center.x, center.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  // Let the click streak expire so the drag press is a plain pointerdown.
  await page.waitForTimeout(500);

  const dx = 24;
  const dy = 16;
  await page.keyboard.down("Alt");
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + dx, center.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  // Poke a blank body point so the snapshot rebuilds after the gesture.
  const pageTwo = await page.evaluate(() => {
    const layout = window.__oasisCanvasDebug?.getLayoutSnapshot();
    const entry = layout?.pages.find((candidate) => candidate.index === 1);
    return entry ? { ...entry } : null;
  });
  if (!pageTwo) throw new Error("page 2 not in layout snapshot");
  await poke(page, pageTwo.left + 40, pageTwo.top + 500);
  const moved = await headerOccurrences(page);
  expect(moved.length).toBe(before.length);
  for (const occurrence of moved) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(
      Math.abs(occurrence.left - (original.left + dx)),
    ).toBeLessThanOrEqual(2);
    expect(Math.abs(occurrence.top - (original.top + dy))).toBeLessThanOrEqual(
      2,
    );
  }

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await poke(page, pageTwo.left + 40, pageTwo.top + 500);
  const restored = await headerOccurrences(page);
  for (const occurrence of restored) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(Math.abs(occurrence.left - original.left)).toBeLessThanOrEqual(2);
    expect(Math.abs(occurrence.top - original.top)).toBeLessThanOrEqual(2);
  }
});

test("dragging a header instance across pages keeps it in the header story", async ({
  page,
}) => {
  await gotoEditor(page);
  const before = await headerOccurrences(page);
  const second = before.find((entry) => entry.pageIndex === 1)!;
  const start = {
    x: second.left + second.width / 2,
    y: second.top + second.height / 2,
  };

  // Enter the header story, then select the page-2 occurrence.
  await page.mouse.dblclick(start.x, start.y);
  await page.waitForTimeout(500);
  await page.mouse.click(start.x, start.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  await page.waitForTimeout(500);

  const pages = await readPages(page);
  const third = pages.find((entry) => entry.index === 2)!;
  const end = { x: start.x + 20, y: third.top + 700 };
  const pointerDelta = { dx: end.x - start.x, dy: end.y - start.y };

  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  // Poke a blank body point on page 3 so the snapshot rebuilds after the drag.
  await poke(page, third.left + 40, third.top + 700);
  const after = await headerOccurrences(page);

  // The anchor stays in the header story: no body paragraph claim, and every
  // page still paints an occurrence of the same object.
  expect(after.length).toBe(before.length);
  expect(new Set(after.map((entry) => entry.paragraphId)).size).toBe(1);
  expect(after.every((entry) => entry.zone === "header")).toBe(true);
  expect(after[0]!.paragraphId).toBe(before[0]!.paragraphId);
  expect(after.map((entry) => entry.pageIndex)).toEqual(
    before.map((entry) => entry.pageIndex),
  );
  // A header object keeps its offsets measured from the header's own reference
  // origins, so crossing pages must be a pure translation by the pointer delta.
  // Rebasing it onto a body anchor would add the page-to-body distance here.
  for (const occurrence of after) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(
      Math.abs(occurrence.left - original.left - pointerDelta.dx),
    ).toBeLessThanOrEqual(3);
    expect(
      Math.abs(occurrence.top - original.top - pointerDelta.dy),
    ).toBeLessThanOrEqual(3);
  }

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await poke(page, third.left + 40, third.top + 700);
  const restored = await headerOccurrences(page);
  for (const occurrence of restored) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(Math.abs(occurrence.top - original.top)).toBeLessThanOrEqual(2);
  }
});

test("a locked anchor blocks reassignment but not geometry movement", async ({
  page,
}) => {
  await gotoEditor(page, lockedState);
  const before = await headerOccurrences(page);
  const second = before.find((entry) => entry.pageIndex === 1)!;
  const start = {
    x: second.left + second.width / 2,
    y: second.top + second.height / 2,
  };

  await page.mouse.dblclick(start.x, start.y);
  await page.waitForTimeout(500);
  await page.mouse.click(start.x, start.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  const marker = page.locator(".oasis-editor-floating-anchor");
  await expect(marker).toHaveCount(1);
  expect(await marker.getAttribute("data-locked")).toBe("true");
  expect(await marker.getAttribute("title")).toMatch(/locked|bloqueada/i);
  await page.waitForTimeout(500);

  const pages = await readPages(page);
  const third = pages.find((entry) => entry.index === 2)!;
  const end = { x: start.x + 20, y: third.top + 700 };
  const pointerDelta = { dx: end.x - start.x, dy: end.y - start.y };

  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  await poke(page, third.left + 40, third.top + 900);
  const after = await headerOccurrences(page);
  // wp:anchor@locked freezes the owner paragraph: the run stays in the header
  // story on the same paragraph, and the drag is a pure translation.
  expect(after.length).toBe(before.length);
  expect(after.every((entry) => entry.zone === "header")).toBe(true);
  expect(after[0]!.paragraphId).toBe(before[0]!.paragraphId);
  for (const occurrence of after) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(
      Math.abs(occurrence.left - original.left - pointerDelta.dx),
    ).toBeLessThanOrEqual(3);
    expect(
      Math.abs(occurrence.top - original.top - pointerDelta.dy),
    ).toBeLessThanOrEqual(3);
  }
});

test("selecting a repeated footer image targets the clicked page instance", async ({
  page,
}) => {
  await gotoEditor(page, footerState, "footer");
  const occurrences = await storyOccurrences(page, "footer");
  expect(occurrences.length).toBeGreaterThan(1);
  expect(new Set(occurrences.map((entry) => entry.paragraphId)).size).toBe(1);
  expect(new Set(occurrences.map((entry) => entry.pageIndex)).size).toBe(
    occurrences.length,
  );

  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  const second = occurrences.find((entry) => entry.pageIndex === 1)!;
  // A single click on a footer object only enters the footer story; once the
  // zone switch settles, a click on the painted instance selects the image.
  await page.mouse.dblclick(
    second.left + second.width / 2,
    second.top + second.height / 2,
  );
  await page.waitForTimeout(500);
  await page.mouse.click(
    second.left + second.width / 2,
    second.top + second.height / 2,
  );
  await expect(overlay).toBeVisible();
  const box = await overlay.boundingBox();
  if (!box) throw new Error("selection overlay has no box");
  expect(Math.abs(box.x - second.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y - second.top)).toBeLessThanOrEqual(2);

  // The anchor marker points at the owning footer paragraph on the same page
  // instance, never at the first page occurrence.
  const marker = page.locator(".oasis-editor-floating-anchor");
  await expect(marker).toHaveCount(1);
  const markerBox = await marker.boundingBox();
  if (!markerBox) throw new Error("anchor marker has no box");
  const pages = await readPages(page);
  const pageOne = pages.find((entry) => entry.index === 1)!;
  expect(markerBox.y).toBeGreaterThanOrEqual(pageOne.top);
  expect(markerBox.y).toBeLessThanOrEqual(pageOne.top + pageOne.height);
  expect(await marker.getAttribute("data-zone")).toBe("footer");
});

test("dragging a footer instance across pages keeps it in the footer story", async ({
  page,
}) => {
  await gotoEditor(page, footerState, "footer");
  const before = await storyOccurrences(page, "footer");
  const second = before.find((entry) => entry.pageIndex === 1)!;
  const start = {
    x: second.left + second.width / 2,
    y: second.top + second.height / 2,
  };

  // Enter the footer story, then select the page-2 occurrence.
  await page.mouse.dblclick(start.x, start.y);
  await page.waitForTimeout(500);
  await page.mouse.click(start.x, start.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  await page.waitForTimeout(500);

  const pages = await readPages(page);
  const first = pages.find((entry) => entry.index === 0)!;
  const end = { x: start.x - 20, y: first.top + 300 };
  const pointerDelta = { dx: end.x - start.x, dy: end.y - start.y };

  await page.keyboard.down("Alt");
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  // Poke a blank body point on page 1 so the snapshot rebuilds after the drag.
  await poke(page, first.left + 40, first.top + 500);
  const after = await storyOccurrences(page, "footer");

  // The anchor stays in the footer story: no body paragraph claim, and every
  // page still paints an occurrence of the same object.
  expect(after.length).toBe(before.length);
  expect(new Set(after.map((entry) => entry.paragraphId)).size).toBe(1);
  expect(after.every((entry) => entry.zone === "footer")).toBe(true);
  expect(after[0]!.paragraphId).toBe(before[0]!.paragraphId);
  expect(after.map((entry) => entry.pageIndex)).toEqual(
    before.map((entry) => entry.pageIndex),
  );
  // A footer object keeps its offsets measured from the footer's own reference
  // origins, so crossing pages must be a pure translation by the pointer delta.
  // Rebasing it onto a body anchor would jump it by the page-to-body distance.
  for (const occurrence of after) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(
      Math.abs(occurrence.left - original.left - pointerDelta.dx),
    ).toBeLessThanOrEqual(3);
    expect(
      Math.abs(occurrence.top - original.top - pointerDelta.dy),
    ).toBeLessThanOrEqual(3);
  }

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await poke(page, first.left + 40, first.top + 500);
  const restored = await storyOccurrences(page, "footer");
  for (const occurrence of restored) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(Math.abs(occurrence.top - original.top)).toBeLessThanOrEqual(2);
  }
});

test("first/even header variants paint as distinct objects per page", async ({
  page,
}) => {
  await gotoEditor(page, headerVariantsState);
  const occurrences = await headerOccurrences(page);
  const byPage = new Map(
    occurrences.map((entry) => [entry.pageIndex, entry.paragraphId]),
  );
  // Page 1 uses the first-page story, even pages the even-page story, and
  // odd pages (after the first) the default story.
  expect(byPage.get(0)).toBe("paragraph:first-header-image");
  expect(byPage.get(1)).toBe("paragraph:even-header-image");
  expect(byPage.get(2)).toBe("paragraph:header-image");
  expect(byPage.get(3)).toBe("paragraph:even-header-image");
  expect(byPage.get(4)).toBe("paragraph:header-image");
});

test("selecting and dragging an even-page header variant moves only that variant", async ({
  page,
}) => {
  await gotoEditor(page, headerVariantsState);
  const before = await headerOccurrences(page);
  const even = before.find((entry) => entry.pageIndex === 1)!;
  expect(even.paragraphId).toBe("paragraph:even-header-image");
  const center = {
    x: even.left + even.width / 2,
    y: even.top + even.height / 2,
  };

  // Enter the header story, then select the page-2 (even) occurrence.
  await page.mouse.dblclick(center.x, center.y);
  await page.waitForTimeout(500);
  await page.mouse.click(center.x, center.y);
  const overlay = page.locator(".oasis-editor-image-selection-overlay");
  await expect(overlay).toBeVisible();
  const box = await overlay.boundingBox();
  if (!box) throw new Error("selection overlay has no box");
  expect(Math.abs(box.x - even.left)).toBeLessThanOrEqual(2);
  expect(Math.abs(box.y - even.top)).toBeLessThanOrEqual(2);
  await page.waitForTimeout(500);

  const dx = 24;
  const dy = 16;
  await page.keyboard.down("Alt");
  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(center.x + dx, center.y + dy, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.up("Alt");
  await page.waitForTimeout(120);

  const pages = await readPages(page);
  const pageTwo = pages.find((entry) => entry.index === 1)!;
  await poke(page, pageTwo.left + 40, pageTwo.top + 500);
  const after = await headerOccurrences(page);
  expect(after.length).toBe(before.length);
  for (const occurrence of after) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    if (occurrence.paragraphId === "paragraph:even-header-image") {
      expect(
        Math.abs(occurrence.left - (original.left + dx)),
      ).toBeLessThanOrEqual(2);
      expect(
        Math.abs(occurrence.top - (original.top + dy)),
      ).toBeLessThanOrEqual(2);
    } else {
      // Other variants are different objects: untouched by this drag.
      expect(Math.abs(occurrence.left - original.left)).toBeLessThanOrEqual(2);
      expect(Math.abs(occurrence.top - original.top)).toBeLessThanOrEqual(2);
    }
  }

  await page.keyboard.press("ControlOrMeta+z");
  await page.waitForTimeout(120);
  await poke(page, pageTwo.left + 40, pageTwo.top + 500);
  const restored = await headerOccurrences(page);
  for (const occurrence of restored) {
    const original = before.find(
      (entry) => entry.pageIndex === occurrence.pageIndex,
    )!;
    expect(Math.abs(occurrence.left - original.left)).toBeLessThanOrEqual(2);
    expect(Math.abs(occurrence.top - original.top)).toBeLessThanOrEqual(2);
  }
});
