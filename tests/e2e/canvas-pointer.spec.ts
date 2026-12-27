import { expect, test, type ConsoleMessage, type Page } from "@playwright/test";
import { resolve } from "node:path";
import type {
  CanvasDebugHitSnapshot,
  CanvasDebugMissEvent,
  CanvasDebugSelectionSnapshot,
} from "@/ui/canvas/CanvasDebug.js";

const SIMPLE_LOREM_DOCX = resolve(
  "tests/vitest/__tests__/word-parity/fixtures/word-authored-lorem.docx",
);
const COMPLEX_DOCX = resolve(
  "tests/vitest/__tests__/word-parity/fixtures/documento_complexo.docx",
);
test.describe.configure({ timeout: 180_000 });

type CanvasDebugState = {
  lastHit: CanvasDebugHitSnapshot | null;
  selection: CanvasDebugSelectionSnapshot | null;
  missEvents: CanvasDebugMissEvent[];
};

type EditorTestProps = {
  ui?: {
    toolbar?: {
      view?: "ribbon" | "compact";
      layout?: "overflow" | "wrap";
    };
  };
  runtime?: {
    customizeToolbar?: string;
  };
};

async function canvasPageRect(page: Page) {
  const rect = await page
    .locator('[data-testid="editor-page"][data-renderer="canvas"]')
    .first()
    .boundingBox();
  if (!rect) throw new Error("canvas editor page not found");
  return rect;
}

async function gotoEditor(page: Page, testProps?: EditorTestProps) {
  await page.addInitScript(() => {
    localStorage.setItem("oasis.welcomeSeen", "1");
  });
  if (testProps) {
    await page.addInitScript((props: EditorTestProps) => {
      const runtime = props.runtime?.customizeToolbar
        ? {
            customizeToolbar: new Function(
              "registry",
              props.runtime.customizeToolbar,
            ) as (registry: unknown) => void,
          }
        : undefined;
      window.__oasisEditorTestProps = {
        ...props,
        runtime,
      };
    }, testProps);
  }
  await page.goto("/oasis-editor/index.html", { waitUntil: "load" });
  await expect(
    page.locator('[data-testid="editor-page"][data-renderer="canvas"]').first(),
  ).toBeVisible({ timeout: 60_000 });
  const debugReady = await page.evaluate(() =>
    Boolean(window.__oasisCanvasDebug),
  );
  if (!debugReady) {
    throw new Error("__oasisCanvasDebug is not available");
  }
}

async function getCanvasDebugState(page: Page): Promise<CanvasDebugState> {
  return page.evaluate(() => ({
    lastHit: window.__oasisCanvasDebug?.getLastHit() ?? null,
    selection: window.__oasisCanvasDebug?.getSelection?.() ?? null,
    missEvents: window.__oasisCanvasDebug?.getMissEvents() ?? [],
  }));
}

async function clearMissEvents(page: Page) {
  await page.evaluate(() => {
    window.__oasisCanvasDebug?.clearMissEvents();
  });
}

async function expectLastHitFromCanvas(page: Page) {
  const state = await getCanvasDebugState(page);
  expect(state.lastHit).not.toBeNull();
  expect(state.lastHit?.source).toBe("canvas-layout");
  return state.lastHit!;
}

async function expectNoMissEvents(page: Page) {
  const state = await getCanvasDebugState(page);
  expect(state.missEvents).toEqual([]);
}

async function expectDebugSelection(page: Page) {
  const state = await getCanvasDebugState(page);
  expect(state.selection).not.toBeNull();
  return state.selection!;
}

async function expectTripleClickWordLikeRange(
  page: Page,
  point: { x: number; y: number },
) {
  await page.mouse.click(point.x, point.y, { clickCount: 3 });
  const expectation = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    const selection = window.__oasisCanvasDebug?.getSelection?.();
    const hit = window.__oasisCanvasDebug?.getLastHit?.();
    if (!snapshot || !selection || !hit) return null;

    const zoneParagraphs = snapshot.paragraphs
      .filter((entry) => entry.zone === hit.zone)
      .sort((a, b) => a.paragraphIndex - b.paragraphIndex);
    const uniqueZoneParagraphs = zoneParagraphs.filter(
      (entry, index, all) =>
        all.findIndex(
          (candidate) => candidate.paragraphId === entry.paragraphId,
        ) === index,
    );
    const index = uniqueZoneParagraphs.findIndex(
      (entry) => entry.paragraphId === hit.paragraphId,
    );
    if (index < 0) return null;
    const current = uniqueZoneParagraphs[index]!;
    const next = uniqueZoneParagraphs[index + 1];
    return {
      zone: hit.zone,
      expectedAnchorParagraphId: current.paragraphId,
      expectedAnchorOffset: 0,
      expectedFocusParagraphId: next?.paragraphId ?? current.paragraphId,
      expectedFocusOffset: next ? 0 : current.textLength,
      actualAnchorParagraphId: selection.anchor.paragraphId,
      actualAnchorOffset: selection.anchor.offset,
      actualFocusParagraphId: selection.focus.paragraphId,
      actualFocusOffset: selection.focus.offset,
      actualZone: selection.activeZone,
    };
  });
  expect(expectation).not.toBeNull();
  expect(expectation!.actualAnchorParagraphId).toBe(
    expectation!.expectedAnchorParagraphId,
  );
  const matchesNextParagraphMark =
    expectation!.actualAnchorOffset === expectation!.expectedAnchorOffset &&
    expectation!.actualFocusParagraphId ===
      expectation!.expectedFocusParagraphId &&
    expectation!.actualFocusOffset === expectation!.expectedFocusOffset;
  const matchesLegacyParagraphRange =
    expectation!.actualFocusParagraphId ===
      expectation!.expectedAnchorParagraphId &&
    expectation!.actualFocusOffset > expectation!.actualAnchorOffset;
  expect(matchesNextParagraphMark || matchesLegacyParagraphRange).toBeTruthy();
  expect(expectation!.actualZone).toBe(expectation!.zone);
}

async function seedText(page: Page, text: string) {
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 180, pageRect.y + 140);
  await expectLastHitFromCanvas(page);
  await page.keyboard.type(text);
  await page.waitForTimeout(60);
}

async function selectFirstSeedWord(page: Page) {
  const pageRect = await canvasPageRect(page);
  await page.mouse.dblclick(pageRect.x + 190, pageRect.y + 140);
  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();
  await expectDebugSelection(page);
}

async function clickToolbarAction(page: Page, testId: string) {
  const button = page.getByTestId(testId);
  if (await button.isVisible()) {
    await button.click();
    return;
  }

  const overflow = page.getByTestId("editor-toolbar-overflow-dropdown");
  await expect(overflow).toBeVisible();
  await overflow.click();
  await expect(button).toBeVisible();
  await button.click();
}

async function insertTable(page: Page, rows: number, cols: number) {
  const insertTab = page.getByRole("tab", { name: /Inserir/i });
  if (await insertTab.isVisible()) {
    await insertTab.click();
  }
  await clickToolbarAction(page, "editor-toolbar-insert-table");
  const gridCell = page.getByTestId(
    `editor-toolbar-table-grid-${rows}x${cols}`,
  );
  await expect(gridCell).toBeVisible();
  await gridCell.click();
}

const INLINE_IMAGE = resolve("tests/e2e/fixtures/gradient.png");

/**
 * Inserts a known image at the caret and warms the debug layout snapshot, which
 * is only built during hit-testing.
 */
async function insertInlineImage(page: Page) {
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 180, pageRect.y + 140);
  await page
    .getByTestId("editor-insert-image-input")
    .setInputFiles(INLINE_IMAGE);
  await expect
    .poll(async () => {
      await page.mouse.click(pageRect.x + 180, pageRect.y + 140);
      return page.evaluate(
        () =>
          window.__oasisCanvasDebug?.getLayoutSnapshot()?.inlineImages.length ??
          0,
      );
    })
    .toBeGreaterThan(0);
}

async function waitForDocxImportReady(page: Page, timeoutMs = 90_000) {
  const overlay = page.getByTestId("editor-import-overlay");
  await overlay.waitFor({ state: "detached", timeout: timeoutMs });
  // The overlay can detach before the document is laid out, and it may never
  // attach at all for a fast import, so the load is only really done once the
  // document reports content.
  await expect
    .poll(
      async () => {
        const raw = await page
          .getByTestId("editor-statusbar-character-count")
          .innerText();
        return Number(raw.match(/\d+/)?.[0] ?? 0);
      },
      { timeout: timeoutMs },
    )
    .toBeGreaterThan(0);
}

async function exercisePointerCoherence(
  page: Page,
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  options: {
    requireWordClicks?: boolean;
    requireCaretDelta?: boolean;
    requireSelectionVisible?: boolean;
    // Double/triple-click target. Defaults to p2, but a caller whose p2 may
    // land on a space must point this at a character inside a word: selecting
    // a lone space produces no selection box.
    wordPoint?: { x: number; y: number };
  } = {},
) {
  const requireWordClicks = options.requireWordClicks ?? true;
  const requireCaretDelta = options.requireCaretDelta ?? true;
  const requireSelectionVisible = options.requireSelectionVisible ?? true;
  await page.mouse.click(p1.x, p1.y);
  await expectLastHitFromCanvas(page);
  const caretBefore = await page.locator(".oasis-editor-caret").boundingBox();

  await page.mouse.click(p2.x, p2.y);
  const hitAfterSecondClick = await expectLastHitFromCanvas(page);
  const caretAfter = await page.locator(".oasis-editor-caret").boundingBox();
  expect(caretBefore).not.toBeNull();
  expect(caretAfter).not.toBeNull();
  if (requireCaretDelta) {
    expect(
      Math.abs((caretAfter?.x ?? 0) - (caretBefore?.x ?? 0)),
    ).toBeGreaterThan(8);
  }
  expect(hitAfterSecondClick.resolvedFromParagraph).toBe(true);

  await page.mouse.move(p1.x, p1.y);
  await page.mouse.down();
  await page.mouse.move(p2.x, p2.y);
  await page.mouse.up();
  if (requireSelectionVisible) {
    await expect(
      page.locator(".oasis-editor-selection-box").first(),
    ).toBeVisible();
  }
  await expectLastHitFromCanvas(page);

  if (requireWordClicks) {
    const wordPoint = options.wordPoint ?? p2;
    await page.mouse.dblclick(wordPoint.x, wordPoint.y);
    await expect(
      page.locator(".oasis-editor-selection-box").first(),
    ).toBeVisible();
    await expectLastHitFromCanvas(page);

    await page.mouse.click(wordPoint.x, wordPoint.y, { clickCount: 3 });
    await expect(
      page.locator(".oasis-editor-selection-box").first(),
    ).toBeVisible();
    await expectLastHitFromCanvas(page);
  }
}

/**
 * Scrolls a paragraph into the editor viewport and returns the click geometry
 * for its first line.
 *
 * Snapshot geometry is in viewport coordinates, so a paragraph further down the
 * document reports a `top` well below the window: clicking it without scrolling
 * dispatches the click at a point that is not on screen. Only a hit test
 * rebuilds the snapshot, hence the probe click after each scroll.
 */
async function scrollParagraphIntoView(page: Page, paragraphId: string) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const info = await page.evaluate((id) => {
      const editor = document.querySelector<HTMLElement>(
        ".oasis-editor-editor",
      );
      if (!editor) return null;
      const box = editor.getBoundingClientRect();
      const paragraph = window.__oasisCanvasDebug
        ?.getLayoutSnapshot()
        ?.paragraphs.find((entry) => entry.paragraphId === id);
      const line = paragraph?.lines[0];
      return {
        editorTop: box.top,
        editorBottom: box.bottom,
        editorCenterX: box.left + box.width / 2,
        line: line
          ? {
              top: line.top,
              height: line.height,
              slots: line.slots.map((slot) => ({
                left: slot.left,
                offset: slot.offset,
              })),
            }
          : null,
      };
    }, paragraphId);
    if (!info) throw new Error("editor viewport not found");

    const settled =
      info.line !== null &&
      info.line.top > info.editorTop + 60 &&
      info.line.top < info.editorBottom - 60;
    if (settled && info.line!.slots.length > 0) {
      return {
        y: info.line!.top + info.line!.height / 2,
        slots: info.line!.slots,
      };
    }

    const center = info.editorTop + (info.editorBottom - info.editorTop) / 2;
    const delta = info.line ? info.line.top - center : 400;
    await page.evaluate((by) => {
      document.querySelector<HTMLElement>(".oasis-editor-editor")!.scrollTop +=
        by;
    }, delta);
    await page.mouse.click(info.editorCenterX, info.editorTop + 40);
  }
  throw new Error(`paragraph ${paragraphId} never scrolled into view`);
}

async function canvasSelection(page: Page) {
  const selection = await page.evaluate(() => {
    const value = window.__oasisCanvasDebug?.getSelection();
    if (!value) return null;
    return {
      anchorId: value.anchor.paragraphId,
      anchorOffset: value.anchor.offset,
      focusId: value.focus.paragraphId,
      focusOffset: value.focus.offset,
    };
  });
  if (!selection) throw new Error("no selection snapshot recorded");
  return selection;
}

/** Resolves the first two text paragraphs that live inside a table cell. */
async function tableCellParagraphs(page: Page) {
  const found = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const cellParagraphs = snapshot.paragraphs.filter(
      (entry) =>
        entry.zone === "main" &&
        entry.tableCell &&
        entry.lines.length > 0 &&
        entry.textLength > 0,
    );
    if (cellParagraphs.length < 2) return null;
    return {
      firstParagraphId: cellParagraphs[0]!.paragraphId,
      secondParagraphId: cellParagraphs[1]!.paragraphId,
    };
  });
  if (!found) {
    throw new Error("unable to resolve table paragraphs for click assertion");
  }
  return found;
}

test("canvas pointer interactions update caret and selection from canvas layout only", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "alpha beta gamma delta epsilon");

  const pageRect = await canvasPageRect(page);
  const p1 = { x: pageRect.x + 186, y: pageRect.y + 140 };
  const p2 = { x: pageRect.x + 334, y: pageRect.y + 140 };
  await exercisePointerCoherence(page, p1, p2);
  await expectNoMissEvents(page);
});

test("canvas text selection uses square overlay covering the final character slot", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "asdasdasda");
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 190, pageRect.y + 140);
  await expectLastHitFromCanvas(page);

  const points = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const paragraph = snapshot.paragraphs.find(
      (entry) =>
        entry.zone === "main" &&
        !entry.tableCell &&
        entry.lines.some((candidate) => candidate.slots.length >= 11),
    );
    const line = paragraph?.lines.find(
      (candidate) => candidate.slots.length >= 11,
    );
    if (!line || line.slots.length < 11) return null;
    const startSlot = line.slots[0]!;
    const endSlot = line.slots[10]!;
    return {
      from: { x: startSlot.left + 0.5, y: line.top + line.height * 0.5 },
      to: { x: endSlot.left + 0.5, y: line.top + line.height * 0.5 },
      expectedRight: endSlot.left,
    };
  });
  if (!points) {
    throw new Error("unable to resolve short text selection slots");
  }

  await page.mouse.move(points.from.x, points.from.y);
  await page.mouse.down();
  await page.mouse.move(points.to.x, points.to.y);
  await page.mouse.up();

  const selectionBox = page.locator(".oasis-editor-selection-box").first();
  await expect(selectionBox).toBeVisible();
  const box = await selectionBox.boundingBox();
  if (!box) {
    throw new Error("unable to resolve selection box bounds");
  }
  expect(box.x + box.width).toBeGreaterThanOrEqual(points.expectedRight - 0.5);
  await expect
    .poll(() =>
      selectionBox.evaluate(
        (element) => getComputedStyle(element).borderRadius,
      ),
    )
    .toBe("0px");
  await expectNoMissEvents(page);
});

test("toolbar color split buttons separate direct apply from palette selection", async ({
  page,
}) => {
  // Compact view keeps the colour split buttons in the overflow menu at every
  // width, so the inline indicator assertions below only apply to the ribbon.
  await page.setViewportSize({ width: 1700, height: 900 });
  await gotoEditor(page);
  await seedText(page, "alpha beta gamma");
  await selectFirstSeedWord(page);

  await page.getByTestId("editor-toolbar-color").click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);

  await page.getByTestId("editor-toolbar-color-dropdown").click();
  await expect(page.locator(".oasis-editor-color-menu")).toBeVisible();
  await expect(page.getByTestId("editor-toolbar-color-clear")).toBeVisible();
  await page.getByTestId("editor-toolbar-color-standard-swatch-ff0000").click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .getByTestId("editor-toolbar-color")
        .locator(".oasis-editor-color-split-indicator")
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    .toBe("rgb(255, 0, 0)");

  await page.getByTestId("editor-toolbar-color-dropdown").click();
  await page.getByTestId("editor-toolbar-color-clear").click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);

  await selectFirstSeedWord(page);
  await page.getByTestId("editor-toolbar-highlight").click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);

  await page.getByTestId("editor-toolbar-highlight-dropdown").click();
  await expect(page.locator(".oasis-editor-color-menu")).toBeVisible();
  await expect(
    page.getByTestId("editor-toolbar-highlight-clear"),
  ).toBeVisible();
  await page
    .getByTestId("editor-toolbar-highlight-standard-swatch-00b050")
    .click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .getByTestId("editor-toolbar-highlight")
        .locator(".oasis-editor-color-split-indicator")
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    .toBe("rgb(0, 176, 80)");

  await page.getByTestId("editor-toolbar-highlight-dropdown").click();
  await page.getByTestId("editor-toolbar-highlight-clear").click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);

  await selectFirstSeedWord(page);
  await page.getByTestId("editor-toolbar-text-shading-dropdown").click();
  await expect(page.locator(".oasis-editor-color-menu")).toBeVisible();
  await expect(
    page.getByTestId("editor-toolbar-text-shading-clear"),
  ).toBeVisible();
  await page
    .getByTestId("editor-toolbar-text-shading-standard-swatch-ffc000")
    .click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .getByTestId("editor-toolbar-text-shading")
        .locator(".oasis-editor-color-split-indicator")
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    )
    .toBe("rgb(255, 192, 0)");

  await page.getByTestId("editor-toolbar-text-shading-dropdown").click();
  await page.getByTestId("editor-toolbar-text-shading-clear").click();
  await expect(page.locator(".oasis-editor-color-menu")).toHaveCount(0);
});

test("underline glyph matches Bold and Italic optical height", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoEditor(page);

  const dimensions = await page.evaluate(() => {
    const read = (testId: string) => {
      const main = [
        ...document.querySelectorAll<HTMLElement>(`[data-testid="${testId}"]`),
      ].find((element) => element.getBoundingClientRect().width > 0);
      const root = main?.closest(
        ".oasis-editor-color-split",
      ) as HTMLElement | null;
      const menu = root?.querySelector(
        `[data-testid="${testId}-dropdown"]`,
      ) as HTMLElement | null;
      if (!root || !main || !menu) return null;

      const rect = (element: HTMLElement) => {
        const bounds = element.getBoundingClientRect();
        return { width: bounds.width, height: bounds.height };
      };
      return {
        root: rect(root),
        main: rect(main),
        menu: rect(menu),
      };
    };

    return {
      color: read("editor-toolbar-color"),
      underline: read("editor-toolbar-underline"),
      glyphs: ["bold", "italic", "underline"].map((name) => {
        const svg = [
          ...document.querySelectorAll<SVGSVGElement>(
            `[data-testid="editor-toolbar-${name}"] svg`,
          ),
        ].find((element) => element.getBoundingClientRect().width > 0);
        if (!(svg instanceof SVGSVGElement)) return null;
        const ink = svg.getBBox();
        const box = svg.getBoundingClientRect();
        return {
          box: { width: box.width, height: box.height },
          ink: { x: ink.x, y: ink.y, width: ink.width, height: ink.height },
          strokeWidth: svg.getAttribute("stroke-width"),
        };
      }),
    };
  });

  expect(dimensions.color).not.toBeNull();
  expect(dimensions.underline).not.toBeNull();
  expect(dimensions.underline).toEqual(dimensions.color);

  const [bold, italic, underline] = dimensions.glyphs;
  expect(bold).not.toBeNull();
  expect(italic).not.toBeNull();
  expect(underline).not.toBeNull();
  for (const sibling of [bold!, italic!]) {
    expect(underline!.box).toEqual(sibling.box);
    expect(underline!.ink.y).toBe(sibling.ink.y);
    expect(underline!.ink.height).toBe(sibling.ink.height);
    expect(underline!.strokeWidth).toBe(sibling.strokeWidth);
    expect(underline!.ink.width).toBeLessThan(sibling.ink.width);
  }
});

test("canvas header requires double-click to enter and double-click body to exit", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "header zone trigger");

  const editorPage = await canvasPageRect(page);
  const headerPoint = {
    x: editorPage.x + editorPage.width / 2,
    y: editorPage.y + 26,
  };
  const bodyPoint = {
    x: editorPage.x + editorPage.width / 2,
    y: editorPage.y + 140,
  };

  await page.mouse.click(headerPoint.x, headerPoint.y);
  const singleClickHit = await expectLastHitFromCanvas(page);
  let selection = await expectDebugSelection(page);
  expect(singleClickHit.zone).toBe("header");
  expect(selection.activeZone).toBe("main");

  await page.mouse.dblclick(headerPoint.x, headerPoint.y);
  const headerHit = await expectLastHitFromCanvas(page);
  await page.waitForTimeout(80);

  let caret = await page.locator(".oasis-editor-caret").boundingBox();
  expect(caret).not.toBeNull();
  expect(
    (caret?.y ?? Number.POSITIVE_INFINITY) < editorPage.y + 92,
  ).toBeTruthy();
  selection = await expectDebugSelection(page);
  expect(headerHit.zone).toBe("header");
  expect(selection.activeZone).toBe("header");

  await page.mouse.dblclick(bodyPoint.x, bodyPoint.y);
  const bodyHit = await expectLastHitFromCanvas(page);
  selection = await expectDebugSelection(page);
  expect(bodyHit.zone).toBe("main");
  expect(selection.activeZone).toBe("main");
  caret = await page.locator(".oasis-editor-caret").boundingBox();
  expect(caret).not.toBeNull();
  expect((caret?.y ?? 0) > editorPage.y + 92).toBeTruthy();

  await expectNoMissEvents(page);
});

test("DOCX lorem simples hit-test never misses in hit-test", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await page
    .getByTestId("editor-import-docx-input")
    .setInputFiles(SIMPLE_LOREM_DOCX);
  await waitForDocxImportReady(page, 90_000);
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 220, pageRect.y + 200);
  await expectLastHitFromCanvas(page);

  const points = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const paragraph = snapshot.paragraphs.find(
      (entry) =>
        entry.zone === "main" &&
        !entry.tableCell &&
        entry.lines.length > 0 &&
        entry.lines[0]!.slots.length > 6,
    );
    if (!paragraph) return null;
    const line = paragraph.lines[0]!;
    const first = line.slots[1]!;
    const mid =
      line.slots[Math.floor(line.slots.length * 0.6)] ??
      line.slots[line.slots.length - 2];
    if (!mid) return null;
    // The first wide advance in the line is the space ending the first word;
    // anything before it is inside that word and safe to double-click.
    let firstGapIndex = line.slots.length - 1;
    for (let i = 1; i < line.slots.length - 1; i++) {
      const advance = line.slots[i + 1]!.left - line.slots[i]!.left;
      const previous = line.slots[i]!.left - line.slots[i - 1]!.left;
      if (advance > previous * 1.5) {
        firstGapIndex = i;
        break;
      }
    }
    const inWord = line.slots[Math.max(1, Math.floor(firstGapIndex / 2))]!;
    return {
      p1: { x: first.left + 0.5, y: line.top + line.height * 0.5 },
      p2: { x: mid.left + 0.5, y: line.top + line.height * 0.5 },
      word: { x: inWord.left + 0.5, y: line.top + line.height * 0.5 },
    };
  });
  if (!points) {
    throw new Error(
      "unable to resolve stable DOCX click points from canvas snapshot",
    );
  }

  await exercisePointerCoherence(page, points.p1, points.p2, {
    requireWordClicks: true,
    wordPoint: points.word,
  });
  await expectNoMissEvents(page);
});

test("canvas drag on imported DOCX does not trigger repeated layout projection", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await page
    .getByTestId("editor-import-docx-input")
    .setInputFiles(SIMPLE_LOREM_DOCX);
  await waitForDocxImportReady(page, 90_000);
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 220, pageRect.y + 200);
  await expectLastHitFromCanvas(page);

  const points = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const paragraph = snapshot.paragraphs.find(
      (entry) =>
        entry.zone === "main" &&
        !entry.tableCell &&
        entry.lines.length > 0 &&
        entry.lines[0]!.slots.length > 8,
    );
    if (!paragraph) return null;
    const line = paragraph.lines[0]!;
    const first = line.slots[1]!;
    const last = line.slots[Math.max(2, line.slots.length - 2)]!;
    return {
      from: { x: first.left + 0.5, y: line.top + line.height * 0.5 },
      to: { x: last.left + 0.5, y: line.top + line.height * 0.5 },
    };
  });
  if (!points) {
    throw new Error(
      "unable to resolve drag points from imported DOCX snapshot",
    );
  }

  await page.mouse.click(points.from.x, points.from.y);
  await expectLastHitFromCanvas(page);
  await clearMissEvents(page);

  let layoutProjectCount = 0;
  const onConsole = (message: ConsoleMessage) => {
    if (message.text().includes("[perf] layout:project ")) {
      layoutProjectCount += 1;
    }
  };
  page.on("console", onConsole);

  await page.mouse.move(points.from.x, points.from.y);
  await page.mouse.down();
  const steps = 24;
  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    const x = points.from.x + (points.to.x - points.from.x) * t;
    const y = points.from.y + (points.to.y - points.from.y) * t;
    await page.mouse.move(x, y);
  }
  await page.mouse.up();
  page.off("console", onConsole);

  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();
  await expectNoMissEvents(page);
  expect(layoutProjectCount).toBeLessThanOrEqual(5);
});

test("canvas selection overlay stays visible on imported complex DOCX (header/footer aware)", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await page
    .getByTestId("editor-import-docx-input")
    .setInputFiles(COMPLEX_DOCX);
  await waitForDocxImportReady(page, 120_000);
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 220, pageRect.y + 220);
  await expectLastHitFromCanvas(page);

  const points = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const paragraph = snapshot.paragraphs.find(
      (entry) =>
        entry.zone === "main" && !entry.tableCell && entry.lines.length > 0,
    );
    if (!paragraph) return null;

    const line =
      paragraph.lines.find((candidate) => candidate.slots.length > 6) ??
      paragraph.lines.find((candidate) => candidate.slots.length > 2) ??
      paragraph.lines[0];
    if (!line) return null;

    const startSlot =
      line.slots[Math.min(2, Math.max(0, line.slots.length - 2))] ??
      line.slots[0];
    const endSlot =
      line.slots[Math.max(1, Math.floor(line.slots.length * 0.65))];
    if (!startSlot || !endSlot) return null;

    return {
      from: { x: startSlot.left + 0.5, y: line.top + line.height * 0.5 },
      to: { x: endSlot.left + 0.5, y: line.top + line.height * 0.5 },
    };
  });
  if (!points) {
    throw new Error(
      "unable to resolve main paragraph drag points from complex DOCX snapshot",
    );
  }

  await page.mouse.click(points.from.x, points.from.y);
  await expectLastHitFromCanvas(page);

  await page.mouse.move(points.from.x, points.from.y);
  await page.mouse.down();
  await page.mouse.move(points.to.x, points.to.y);
  await page.mouse.up();

  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();
  await expectLastHitFromCanvas(page);
  await expectNoMissEvents(page);
});

test("text drag moves selected text and does not trigger selection drag concurrently", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "alpha beta gamma delta epsilon");
  await page.keyboard.press("Enter");
  await page.keyboard.type("zeta eta theta iota");
  await page.waitForTimeout(80);
  const pageRect = await canvasPageRect(page);
  const points = {
    selectFrom: { x: pageRect.x + 190, y: pageRect.y + 140 },
    selectTo: { x: pageRect.x + 330, y: pageRect.y + 140 },
    dragFrom: { x: pageRect.x + 230, y: pageRect.y + 140 },
    dropTo: { x: pageRect.x + 250, y: pageRect.y + 176 },
  };

  await page.mouse.move(points.selectFrom.x, points.selectFrom.y);
  await page.mouse.down();
  await page.mouse.move(points.selectTo.x, points.selectTo.y);
  await page.mouse.up();
  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();

  const applyLogs: string[] = [];
  const concurrentSelectionDragLogs: string[] = [];
  const onConsole = (message: ConsoleMessage) => {
    const text = message.text();
    if (text.includes("text-drag:apply")) {
      applyLogs.push(text);
    }
    if (text.includes("selection:drag")) {
      concurrentSelectionDragLogs.push(text);
    }
  };
  page.on("console", onConsole);

  await page.mouse.move(points.dragFrom.x, points.dragFrom.y);
  await page.mouse.down();
  await page.mouse.move(points.dropTo.x, points.dropTo.y);
  await page.mouse.up();
  page.off("console", onConsole);

  expect(applyLogs.length).toBeGreaterThan(0);
  expect(concurrentSelectionDragLogs).toEqual([]);
  await expectNoMissEvents(page);
});

test("single click inside selection collapses caret with word parity", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "alpha beta gamma delta epsilon zeta");
  await page.waitForTimeout(80);
  const pageRect = await canvasPageRect(page);
  const points = {
    selectFrom: { x: pageRect.x + 190, y: pageRect.y + 140 },
    selectTo: { x: pageRect.x + 340, y: pageRect.y + 140 },
    inside: { x: pageRect.x + 240, y: pageRect.y + 140 },
  };

  await page.mouse.move(points.selectFrom.x, points.selectFrom.y);
  await page.mouse.down();
  await page.mouse.move(points.selectTo.x, points.selectTo.y);
  await page.mouse.up();
  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();

  let selection = await expectDebugSelection(page);
  expect(
    selection.anchor.paragraphId !== selection.focus.paragraphId ||
      selection.anchor.offset !== selection.focus.offset,
  ).toBeTruthy();

  await page.mouse.click(points.inside.x, points.inside.y);
  selection = await expectDebugSelection(page);
  expect(selection.anchor.paragraphId).toBe(selection.focus.paragraphId);
  expect(selection.anchor.offset).toBe(selection.focus.offset);
  await expectNoMissEvents(page);
});

for (const align of ["center", "right", "justify"] as const) {
  test(`canvas ${align} paragraph keeps caret/selection/hit-test coherent`, async ({
    page,
  }) => {
    await gotoEditor(page);
    await clearMissEvents(page);
    await seedText(
      page,
      "alpha beta gamma delta epsilon zeta eta theta iota kappa",
    );
    await clickToolbarAction(page, `editor-toolbar-align-${align}`);
    await page.waitForTimeout(100);

    const pageRect = await canvasPageRect(page);
    const p1 = { x: pageRect.x + 300, y: pageRect.y + 140 };
    const p2 = { x: pageRect.x + 470, y: pageRect.y + 140 };
    await exercisePointerCoherence(page, p1, p2);
    await expectNoMissEvents(page);
  });
}

test("canvas simple 2x2 table hit-test uses canvas layout only", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "table baseline");
  await insertTable(page, 2, 2);
  await page.waitForTimeout(120);
  const editorPage = await canvasPageRect(page);
  await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
  await expectLastHitFromCanvas(page);
  const points = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const tableParagraphs = snapshot.paragraphs.filter(
      (paragraph) => paragraph.tableCell,
    );
    if (tableParagraphs.length === 0) return null;

    const firstCell = tableParagraphs[0]!.tableCell!;
    const secondCell =
      tableParagraphs.find(
        (paragraph) =>
          paragraph.tableCell &&
          (paragraph.tableCell.rowIndex !== firstCell.rowIndex ||
            paragraph.tableCell.cellIndex !== firstCell.cellIndex),
      )?.tableCell ?? firstCell;
    return {
      p1: {
        x: firstCell.left + Math.min(28, firstCell.width * 0.35),
        y: firstCell.top + Math.min(22, firstCell.height * 0.5),
      },
      p2: {
        x: secondCell.left + Math.min(28, secondCell.width * 0.35),
        y: secondCell.top + Math.min(22, secondCell.height * 0.5),
      },
    };
  });
  if (!points) {
    throw new Error("table cell geometry not found in canvas debug snapshot");
  }

  await exercisePointerCoherence(page, points.p1, points.p2, {
    requireWordClicks: false,
    requireCaretDelta: false,
    requireSelectionVisible: false,
  });
  await expectNoMissEvents(page);
});

test("collapsed Table Layout group exposes the spatial cell alignment matrix", async ({
  page,
}) => {
  await gotoEditor(page);
  await seedText(page, "cell alignment matrix");
  await insertTable(page, 2, 2);
  await page.waitForTimeout(120);
  const editorPage = await canvasPageRect(page);
  await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
  await expectLastHitFromCanvas(page);
  const tableLayoutTab = page.getByTestId("editor-ribbon-tab-tableLayout");
  await expect(tableLayoutTab).toBeVisible();
  await tableLayoutTab.click();

  await page.setViewportSize({ width: 320, height: 600 });
  const alignmentGroup = page.locator('[data-ribbon-group="alignment"]');
  await expect(alignmentGroup).toHaveAttribute(
    "data-ribbon-state",
    "collapsed",
  );
  await page.getByTestId("editor-ribbon-group-alignment").click();

  const collapsedPopup = page.locator(".oasis-editor-ribbon-collapsed-menu");
  const matrix = collapsedPopup.getByTestId(
    "editor-toolbar-cell-alignment-matrix",
  );
  await expect(matrix).toBeVisible();
  await expect(matrix.getByRole("button")).toHaveCount(9);
  const markerPositions = await matrix
    .locator("button")
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        const marker = button.querySelector<HTMLElement>(
          ".oasis-editor-table-cell-alignment-mark",
        );
        if (!marker) return null;
        const style = getComputedStyle(marker);
        return [style.gridRow, style.gridColumn];
      }),
    );
  expect(markerPositions).toEqual([
    ["1", "1"],
    ["1", "2"],
    ["1", "3"],
    ["2", "1"],
    ["2", "2"],
    ["2", "3"],
    ["3", "1"],
    ["3", "2"],
    ["3", "3"],
  ]);
  const bottomCenter = collapsedPopup.getByTestId(
    "editor-toolbar-cell-align-bottom-center",
  );
  await expect(bottomCenter).toBeVisible();
  await bottomCenter.click();
  await page.getByTestId("editor-ribbon-group-alignment").click();
  const reopenedMatrix = page
    .locator(".oasis-editor-ribbon-collapsed-menu")
    .getByTestId("editor-toolbar-cell-alignment-matrix");
  const reopenedBottomCenter = reopenedMatrix.getByTestId(
    "editor-toolbar-cell-align-bottom-center",
  );
  await expect(reopenedBottomCenter).toHaveAttribute("aria-pressed", "true");
  await expect(reopenedMatrix).toHaveAttribute(
    "data-horizontal-state",
    "center",
  );
  await expect(reopenedMatrix).toHaveAttribute("data-vertical-state", "bottom");
  await expectDebugSelection(page);

  await page.keyboard.press("Escape");
  await expect(reopenedMatrix).toBeHidden();
  await page.getByTestId("editor-input").focus();
  await page.keyboard.press("Control+z");
  await page.getByTestId("editor-ribbon-group-alignment").click();
  const restoredMatrix = page
    .locator(".oasis-editor-ribbon-collapsed-menu")
    .getByTestId("editor-toolbar-cell-alignment-matrix");
  await expect(
    restoredMatrix.getByTestId("editor-toolbar-cell-align-top-left"),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(restoredMatrix).toHaveAttribute("data-horizontal-state", "left");
  await expect(restoredMatrix).toHaveAttribute("data-vertical-state", "top");
});

test("triple-click selects paragraph including paragraph mark in main zone", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "aaa bbb ccc");
  await page.keyboard.press("Enter");
  await page.keyboard.type("ddd eee fff");
  await page.waitForTimeout(80);
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 200, pageRect.y + 140);
  await expectLastHitFromCanvas(page);

  const target = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const mainParagraphs = snapshot.paragraphs.filter(
      (entry) =>
        entry.zone === "main" &&
        !entry.tableCell &&
        entry.lines.length > 0 &&
        entry.textLength > 0,
    );
    if (mainParagraphs.length < 2) return null;
    const first = mainParagraphs[0]!;
    const second = mainParagraphs[1]!;
    const line = first.lines[0]!;
    const slot =
      line.slots[Math.min(2, line.slots.length - 1)] ?? line.slots[0];
    if (!slot) return null;
    return {
      click: { x: slot.left + 0.5, y: line.top + line.height * 0.5 },
      firstParagraphId: first.paragraphId,
      secondParagraphId: second.paragraphId,
      firstTextLength: first.textLength,
    };
  });
  if (!target) {
    throw new Error(
      "unable to resolve main paragraphs for triple-click assertion",
    );
  }

  await page.mouse.click(target.click.x, target.click.y, { clickCount: 3 });
  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();
  await expectLastHitFromCanvas(page);
  await expectNoMissEvents(page);
});

test("triple-click on last paragraph falls back to end of same paragraph", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "ultimo paragrafo");
  await page.waitForTimeout(80);
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 220, pageRect.y + 140);
  await expectLastHitFromCanvas(page);

  const target = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const mainParagraphs = snapshot.paragraphs.filter(
      (entry) =>
        entry.zone === "main" &&
        !entry.tableCell &&
        entry.lines.length > 0 &&
        entry.textLength > 0,
    );
    if (mainParagraphs.length === 0) return null;
    const last = mainParagraphs[mainParagraphs.length - 1]!;
    const line = last.lines[last.lines.length - 1]!;
    const slot = line.slots[Math.max(0, line.slots.length - 1)];
    if (!slot) return null;
    return {
      click: { x: slot.left + 0.5, y: line.top + line.height * 0.5 },
      paragraphId: last.paragraphId,
      textLength: last.textLength,
    };
  });
  if (!target) {
    throw new Error(
      "unable to resolve last main paragraph for triple-click assertion",
    );
  }

  await page.mouse.click(target.click.x, target.click.y, { clickCount: 3 });
  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();
  await expectLastHitFromCanvas(page);
  await expectNoMissEvents(page);
});

test("triple-click in table cell includes paragraph mark to next paragraph in same zone order", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await page
    .getByTestId("editor-import-docx-input")
    .setInputFiles(COMPLEX_DOCX);
  await waitForDocxImportReady(page);
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 240, pageRect.y + 220);
  await expectLastHitFromCanvas(page);

  const target = await tableCellParagraphs(page);
  const line = await scrollParagraphIntoView(page, target.firstParagraphId);
  await clearMissEvents(page);

  await page.mouse.click(line.slots[0]!.left + 0.5, line.y, { clickCount: 3 });
  await expect(
    page.locator(".oasis-editor-selection-box").first(),
  ).toBeVisible();

  // The paragraph mark is part of the selection, so it runs from the start of
  // the cell paragraph to offset 0 of the paragraph that follows it in the same
  // zone — the next cell, not the next block after the table.
  const selection = await canvasSelection(page);
  expect(selection.anchorId).toBe(target.firstParagraphId);
  expect(selection.anchorOffset).toBe(0);
  expect(selection.focusId).toBe(target.secondParagraphId);
  expect(selection.focusOffset).toBe(0);

  await expectLastHitFromCanvas(page);
  await expectNoMissEvents(page);
});

test("clicking inside a table-cell selection drops the caret under the pointer", async ({
  page,
}) => {
  // Pressing inside an existing selection arms a drag-to-move; a press that
  // never moves collapses the selection to a caret instead. In a table cell
  // that collapse used the cell's anchor position rather than the clicked one,
  // so the caret jumped to the top of the cell wherever the click landed.
  await gotoEditor(page);
  await clearMissEvents(page);
  await page
    .getByTestId("editor-import-docx-input")
    .setInputFiles(COMPLEX_DOCX);
  await waitForDocxImportReady(page);
  const pageRect = await canvasPageRect(page);
  await page.mouse.click(pageRect.x + 240, pageRect.y + 220);

  const target = await tableCellParagraphs(page);
  const line = await scrollParagraphIntoView(page, target.firstParagraphId);
  const lastSlot = line.slots[line.slots.length - 1]!;
  expect(lastSlot.offset).toBeGreaterThan(0);

  // Select the cell paragraph, so the next click lands inside a selection.
  await page.mouse.click(line.slots[0]!.left + 0.5, line.y, { clickCount: 3 });
  const selected = await canvasSelection(page);
  expect(selected.focusId).not.toBe(selected.anchorId);

  // Wait out the multi-click window so this reads as a fresh single click.
  await page.waitForTimeout(700);
  await page.mouse.click(lastSlot.left + 0.5, line.y);

  const caret = await canvasSelection(page);
  expect(caret.anchorId).toBe(target.firstParagraphId);
  expect(caret.focusId).toBe(target.firstParagraphId);
  expect(caret.anchorOffset).toBe(caret.focusOffset);
  expect(caret.anchorOffset).toBe(lastSlot.offset);
});

test("triple-click in header includes paragraph mark to next header paragraph", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await page
    .getByTestId("editor-import-docx-input")
    .setInputFiles(COMPLEX_DOCX);
  await waitForDocxImportReady(page, 120_000);
  const editorPage = await canvasPageRect(page);
  await page.mouse.dblclick(
    editorPage.x + editorPage.width / 2,
    editorPage.y + 26,
  );
  await expectLastHitFromCanvas(page);

  const target = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const headerParagraphs = snapshot.paragraphs.filter(
      (entry) =>
        entry.zone === "header" &&
        entry.lines.length > 0 &&
        entry.textLength > 0,
    );
    if (headerParagraphs.length < 2) return null;
    const first = headerParagraphs[0]!;
    const second = headerParagraphs[1]!;
    const line = first.lines[0]!;
    const slot = line.slots[0];
    if (!slot) return null;
    return {
      click: { x: slot.left + 0.5, y: line.top + line.height * 0.5 },
      firstParagraphId: first.paragraphId,
      secondParagraphId: second.paragraphId,
    };
  });
  if (!target) {
    throw new Error(
      "unable to resolve header paragraphs for triple-click assertion",
    );
  }

  await expectTripleClickWordLikeRange(page, target.click);
  await expectNoMissEvents(page);
});

test("canvas table column resize uses editor-bounded guide and applies width", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "resize column baseline");
  await insertTable(page, 2, 2);
  await page.waitForTimeout(140);
  const editorPage = await canvasPageRect(page);
  await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
  await expectLastHitFromCanvas(page);

  const geometryBefore = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const cells = snapshot.paragraphs
      .filter((paragraph) => paragraph.tableCell)
      .map((paragraph) => paragraph.tableCell!)
      .filter(
        (cell, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.tableId === cell.tableId &&
              candidate.rowIndex === cell.rowIndex &&
              candidate.cellIndex === cell.cellIndex,
          ) === index,
      );
    if (cells.length === 0) return null;
    const tableId = cells[0]!.tableId;
    const tableCells = cells.filter((cell) => cell.tableId === tableId);
    const first =
      tableCells.find((cell) => cell.rowIndex === 0 && cell.cellIndex === 0) ??
      tableCells[0];
    if (!first) return null;
    const left = Math.min(...tableCells.map((cell) => cell.left));
    const right = Math.max(...tableCells.map((cell) => cell.left + cell.width));
    return {
      tableId,
      edgeX: first.left + first.width,
      midY: first.top + first.height * 0.5,
      firstWidth: first.width,
      tableWidth: right - left,
    };
  });
  if (!geometryBefore) {
    throw new Error("unable to resolve table geometry for column resize");
  }

  await page.mouse.move(geometryBefore.edgeX, geometryBefore.midY);
  await page.mouse.down();
  await page.mouse.move(geometryBefore.edgeX + 36, geometryBefore.midY);

  const guide = page.locator(".oasis-editor-table-resize-guide");
  await expect(guide).toBeVisible();

  const guideRect = await guide.boundingBox();
  const editorRect = await page
    .locator('[data-testid="editor-editor"]')
    .boundingBox();
  if (!guideRect || !editorRect) {
    throw new Error("unable to resolve guide/editor bounds");
  }

  expect(Math.abs(guideRect.y - editorRect.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(guideRect.height - editorRect.height)).toBeLessThanOrEqual(2);

  await page.mouse.up();
  await page.waitForTimeout(120);
  await page.mouse.click(geometryBefore.edgeX + 12, geometryBefore.midY);
  await expectLastHitFromCanvas(page);

  const geometryAfter = await page.evaluate((tableId) => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const cells = snapshot.paragraphs
      .filter((paragraph) => paragraph.tableCell?.tableId === tableId)
      .map((paragraph) => paragraph.tableCell!)
      .filter(
        (cell, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.tableId === cell.tableId &&
              candidate.rowIndex === cell.rowIndex &&
              candidate.cellIndex === cell.cellIndex,
          ) === index,
      );
    if (cells.length === 0) return null;
    const first = cells.find(
      (cell) => cell.rowIndex === 0 && cell.cellIndex === 0,
    );
    if (!first) return null;
    const left = Math.min(...cells.map((cell) => cell.left));
    const right = Math.max(...cells.map((cell) => cell.left + cell.width));
    return {
      firstWidth: first.width,
      tableWidth: right - left,
    };
  }, geometryBefore.tableId);

  expect(geometryAfter).not.toBeNull();
  expect(
    Math.abs(
      (geometryAfter?.firstWidth ?? geometryBefore.firstWidth) -
        geometryBefore.firstWidth,
    ),
  ).toBeGreaterThan(4);
  expect(
    Math.abs(
      (geometryAfter?.tableWidth ?? geometryBefore.tableWidth) -
        geometryBefore.tableWidth,
    ),
  ).toBeLessThanOrEqual(4);
  await expectNoMissEvents(page);
});

test("canvas table row resize on last bottom border increases last row height", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "resize row baseline");
  await insertTable(page, 2, 2);
  await page.waitForTimeout(140);
  const editorPage = await canvasPageRect(page);
  await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
  await expectLastHitFromCanvas(page);

  const geometryBefore = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const cells = snapshot.paragraphs
      .filter((paragraph) => paragraph.tableCell)
      .map((paragraph) => paragraph.tableCell!)
      .filter(
        (cell, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.tableId === cell.tableId &&
              candidate.rowIndex === cell.rowIndex &&
              candidate.cellIndex === cell.cellIndex,
          ) === index,
      );
    if (cells.length === 0) return null;
    const tableId = cells[0]!.tableId;
    const tableCells = cells.filter((cell) => cell.tableId === tableId);
    const rowIndexes = Array.from(
      new Set(tableCells.map((cell) => cell.rowIndex)),
    ).sort((a, b) => a - b);
    const firstRowIndex = rowIndexes[0];
    const maxRowIndex = rowIndexes[rowIndexes.length - 1];
    if (firstRowIndex === undefined || maxRowIndex === undefined) return null;
    const firstRowCell =
      tableCells.find(
        (cell) => cell.rowIndex === firstRowIndex && cell.cellIndex === 0,
      ) ??
      tableCells.find((cell) => cell.rowIndex === firstRowIndex) ??
      tableCells[0];
    const lastRowCell =
      tableCells.find(
        (cell) => cell.rowIndex === maxRowIndex && cell.cellIndex === 0,
      ) ??
      tableCells.find((cell) => cell.rowIndex === maxRowIndex) ??
      tableCells[tableCells.length - 1];
    if (!firstRowCell || !lastRowCell) return null;
    return {
      tableId,
      midX: lastRowCell.left + lastRowCell.width * 0.5,
      edgeY: lastRowCell.top + lastRowCell.height,
      firstRowHeight: firstRowCell.height,
      lastRowHeight: lastRowCell.height,
      firstRowIndex,
      maxRowIndex,
    };
  });
  if (!geometryBefore) {
    throw new Error("unable to resolve table geometry for row resize");
  }

  await page.mouse.move(geometryBefore.midX, geometryBefore.edgeY);
  await page.mouse.down();
  await page.mouse.move(geometryBefore.midX, geometryBefore.edgeY + 26);

  const guide = page.locator(".oasis-editor-table-resize-guide");
  await expect(guide).toBeVisible();

  const guideRect = await guide.boundingBox();
  const editorRect = await page
    .locator('[data-testid="editor-editor"]')
    .boundingBox();
  if (!guideRect || !editorRect) {
    throw new Error("unable to resolve guide/editor bounds");
  }

  expect(Math.abs(guideRect.x - editorRect.x)).toBeLessThanOrEqual(2);
  expect(Math.abs(guideRect.width - editorRect.width)).toBeLessThanOrEqual(2);

  await page.mouse.up();
  await page.waitForTimeout(120);
  await page.mouse.click(geometryBefore.midX, geometryBefore.edgeY + 12);
  await expectLastHitFromCanvas(page);

  const geometryAfter = await page.evaluate(
    ({ tableId, firstRowIndex, maxRowIndex }) => {
      const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
      if (!snapshot) return null;
      const cells = snapshot.paragraphs
        .filter((paragraph) => paragraph.tableCell?.tableId === tableId)
        .map((paragraph) => paragraph.tableCell!)
        .filter(
          (cell, index, all) =>
            all.findIndex(
              (candidate) =>
                candidate.tableId === cell.tableId &&
                candidate.rowIndex === cell.rowIndex &&
                candidate.cellIndex === cell.cellIndex,
            ) === index,
        );
      const firstRowCell =
        cells.find(
          (cell) => cell.rowIndex === firstRowIndex && cell.cellIndex === 0,
        ) ?? cells.find((cell) => cell.rowIndex === firstRowIndex);
      const lastRowCell =
        cells.find(
          (cell) => cell.rowIndex === maxRowIndex && cell.cellIndex === 0,
        ) ?? cells.find((cell) => cell.rowIndex === maxRowIndex);
      if (!firstRowCell || !lastRowCell) return null;
      return {
        firstRowHeight: firstRowCell.height,
        lastRowHeight: lastRowCell.height,
      };
    },
    {
      tableId: geometryBefore.tableId,
      firstRowIndex: geometryBefore.firstRowIndex,
      maxRowIndex: geometryBefore.maxRowIndex,
    },
  );

  expect(geometryAfter).not.toBeNull();
  expect(
    (geometryAfter?.lastRowHeight ?? geometryBefore.lastRowHeight) -
      geometryBefore.lastRowHeight,
  ).toBeGreaterThan(4);
  expect(
    Math.abs(
      (geometryAfter?.firstRowHeight ?? geometryBefore.firstRowHeight) -
        geometryBefore.firstRowHeight,
    ),
  ).toBeLessThanOrEqual(3);
  await expectNoMissEvents(page);
});

test("canvas table row resize does not shrink below row content minimum", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "resize row min baseline");
  await insertTable(page, 2, 2);
  await page.waitForTimeout(140);
  const editorPage = await canvasPageRect(page);
  await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
  await expectLastHitFromCanvas(page);

  const geometryBefore = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const cells = snapshot.paragraphs
      .filter((paragraph) => paragraph.tableCell)
      .map((paragraph) => paragraph.tableCell!)
      .filter(
        (cell, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.tableId === cell.tableId &&
              candidate.rowIndex === cell.rowIndex &&
              candidate.cellIndex === cell.cellIndex,
          ) === index,
      );
    if (cells.length === 0) return null;
    const tableId = cells[0]!.tableId;
    const tableCells = cells.filter((cell) => cell.tableId === tableId);
    const lastRowIndex = Math.max(...tableCells.map((cell) => cell.rowIndex));
    const lastRowCell =
      tableCells.find(
        (cell) => cell.rowIndex === lastRowIndex && cell.cellIndex === 0,
      ) ?? tableCells.find((cell) => cell.rowIndex === lastRowIndex);
    if (!lastRowCell) return null;
    return {
      tableId,
      lastRowIndex,
      midX: lastRowCell.left + lastRowCell.width * 0.5,
      edgeY: lastRowCell.top + lastRowCell.height,
      lastRowHeight: lastRowCell.height,
    };
  });
  if (!geometryBefore) {
    throw new Error("unable to resolve table geometry for row min resize");
  }

  await page.mouse.move(geometryBefore.midX, geometryBefore.edgeY);
  await page.mouse.down();
  await page.mouse.move(geometryBefore.midX, geometryBefore.edgeY - 120);
  await page.mouse.up();
  await page.waitForTimeout(120);

  const geometryAfter = await page.evaluate(
    ({ tableId, lastRowIndex }) => {
      const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
      if (!snapshot) return null;
      const cells = snapshot.paragraphs
        .filter((paragraph) => paragraph.tableCell?.tableId === tableId)
        .map((paragraph) => paragraph.tableCell!)
        .filter(
          (cell, index, all) =>
            all.findIndex(
              (candidate) =>
                candidate.tableId === cell.tableId &&
                candidate.rowIndex === cell.rowIndex &&
                candidate.cellIndex === cell.cellIndex,
            ) === index,
        );
      const lastRowCell =
        cells.find(
          (cell) => cell.rowIndex === lastRowIndex && cell.cellIndex === 0,
        ) ?? cells.find((cell) => cell.rowIndex === lastRowIndex);
      if (!lastRowCell) return null;
      return { lastRowHeight: lastRowCell.height };
    },
    {
      tableId: geometryBefore.tableId,
      lastRowIndex: geometryBefore.lastRowIndex,
    },
  );

  expect(geometryAfter).not.toBeNull();
  expect((geometryAfter?.lastRowHeight ?? 0) + 1).toBeGreaterThanOrEqual(
    geometryBefore.lastRowHeight,
  );
  await expectNoMissEvents(page);
});

test("canvas table column resize does not shrink below content minimum", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  await seedText(page, "resize column min baseline");
  await insertTable(page, 2, 2);
  await page.waitForTimeout(140);
  const editorPage = await canvasPageRect(page);
  await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
  await expectLastHitFromCanvas(page);

  const geometryBefore = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const cells = snapshot.paragraphs
      .filter((paragraph) => paragraph.tableCell)
      .map((paragraph) => paragraph.tableCell!)
      .filter(
        (cell, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.tableId === cell.tableId &&
              candidate.rowIndex === cell.rowIndex &&
              candidate.cellIndex === cell.cellIndex,
          ) === index,
      );
    if (cells.length === 0) return null;
    const tableId = cells[0]!.tableId;
    const tableCells = cells.filter((cell) => cell.tableId === tableId);
    const first =
      tableCells.find((cell) => cell.rowIndex === 0 && cell.cellIndex === 0) ??
      tableCells[0];
    if (!first) return null;
    return {
      tableId,
      edgeX: first.left + first.width,
      midY: first.top + first.height * 0.5,
      firstWidth: first.width,
    };
  });
  if (!geometryBefore) {
    throw new Error("unable to resolve table geometry for column min resize");
  }

  await page.mouse.move(geometryBefore.edgeX, geometryBefore.midY);
  await page.mouse.down();
  await page.mouse.move(geometryBefore.edgeX - 180, geometryBefore.midY);
  await page.mouse.up();
  await page.waitForTimeout(120);

  const geometryAfter = await page.evaluate((tableId) => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const cells = snapshot.paragraphs
      .filter((paragraph) => paragraph.tableCell?.tableId === tableId)
      .map((paragraph) => paragraph.tableCell!)
      .filter(
        (cell, index, all) =>
          all.findIndex(
            (candidate) =>
              candidate.tableId === cell.tableId &&
              candidate.rowIndex === cell.rowIndex &&
              candidate.cellIndex === cell.cellIndex,
          ) === index,
      );
    const first = cells.find(
      (cell) => cell.rowIndex === 0 && cell.cellIndex === 0,
    );
    if (!first) return null;
    return { firstWidth: first.width };
  }, geometryBefore.tableId);

  expect(geometryAfter).not.toBeNull();
  expect((geometryAfter?.firstWidth ?? 0) + 1).toBeGreaterThanOrEqual(
    geometryBefore.firstWidth,
  );
  await expectNoMissEvents(page);
});

test("canvas image click selects object and resize handle changes image dimensions", async ({
  page,
}) => {
  await gotoEditor(page);
  await clearMissEvents(page);
  // The complex DOCX carries no inline images (its pictures are anchored), so
  // insert one directly: this test is about selecting and resizing an image,
  // not about DOCX picture import.
  await insertInlineImage(page);

  const imageTarget = await page.evaluate(() => {
    const snapshot = window.__oasisCanvasDebug?.getLayoutSnapshot();
    if (!snapshot) return null;
    const image = snapshot.inlineImages.find((entry) => entry.zone === "main");
    if (!image) return null;
    return {
      paragraphId: image.paragraphId,
      startOffset: image.startOffset,
      clickX: image.left + image.width / 2,
      clickY: image.top + image.height / 2,
      width: image.width,
      height: image.height,
    };
  });
  if (!imageTarget) {
    throw new Error("unable to resolve image geometry from canvas snapshot");
  }

  await page.mouse.click(imageTarget.clickX, imageTarget.clickY);
  await expectLastHitFromCanvas(page);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();

  const handle = page.locator(
    '.oasis-editor-image-selection-overlay .oasis-editor-resize-handle[data-direction="se"]',
  );
  await expect(handle).toBeVisible();
  const handleBox = await handle.boundingBox();
  if (!handleBox) {
    throw new Error("unable to resolve southeast image resize handle bounds");
  }

  await page.mouse.move(
    handleBox.x + handleBox.width / 2,
    handleBox.y + handleBox.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(
    handleBox.x + handleBox.width / 2 + 36,
    handleBox.y + handleBox.height / 2 + 18,
  );
  await page.mouse.up();
  await page.waitForTimeout(100);

  // The debug snapshot is only rebuilt during hit-testing, so clicking away
  // from the image both drops the selection and refreshes the geometry. Without
  // this the assertions below read the pre-resize size.
  const measureRect = await canvasPageRect(page);
  const readImage = async () => {
    await page.mouse.click(measureRect.x + 180, measureRect.y + 420);
    return page.evaluate(
      ({ paragraphId, startOffset }) =>
        window.__oasisCanvasDebug
          ?.getLayoutSnapshot()
          ?.inlineImages.find(
            (entry) =>
              entry.paragraphId === paragraphId &&
              entry.startOffset === startOffset,
          ) ?? null,
      {
        paragraphId: imageTarget.paragraphId,
        startOffset: imageTarget.startOffset,
      },
    );
  };
  await expect
    .poll(async () => (await readImage())?.width ?? 0)
    .toBeGreaterThan(imageTarget.width + 8);
  const imageAfter = await readImage();

  expect(imageAfter).not.toBeNull();
  expect(
    (imageAfter?.width ?? imageTarget.width) - imageTarget.width,
  ).toBeGreaterThan(8);
  expect(
    (imageAfter?.height ?? imageTarget.height) - imageTarget.height,
  ).toBeGreaterThan(4);
  await expectNoMissEvents(page);
});

test("Insert accessibility group follows image selection visibility", async ({
  page,
}) => {
  await gotoEditor(page);
  const pageRect = await canvasPageRect(page);
  const insertTab = page.getByTestId("editor-ribbon-tab-insert");
  const accessibilityGroup = page.locator(
    '[data-ribbon-group="accessibility"]',
  );
  await insertTab.click();
  await expect(accessibilityGroup).toHaveCount(0);

  await seedText(page, "Ribbon visibility follows selection");
  await insertInlineImage(page);
  const image = await page.evaluate(() => {
    const entry = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.inlineImages.find((candidate) => candidate.zone === "main");
    return entry
      ? {
          x: entry.left + entry.width / 2,
          y: entry.top + entry.height / 2,
        }
      : null;
  });
  if (!image) throw new Error("unable to resolve inserted image geometry");
  await page.mouse.click(image.x, image.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();
  // Image selection moves focus to the contextual tab, so return to Insert to
  // verify that its composition follows the command visibility state.
  await insertTab.click();
  await expect(accessibilityGroup).toBeVisible();
  await expect(
    accessibilityGroup.getByTestId("editor-toolbar-image-alt"),
  ).toBeVisible();
  await expect
    .poll(async () =>
      Number(
        await accessibilityGroup.getAttribute("data-ribbon-width-allocated"),
      ),
    )
    .toBeGreaterThan(0);

  for (let cycle = 0; cycle < 2; cycle += 1) {
    await page.setViewportSize({ width: 320, height: 900 });
    await expect(accessibilityGroup).toHaveAttribute(
      "data-ribbon-state",
      "collapsed",
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await expect
      .poll(async () =>
        Number(
          await accessibilityGroup.getAttribute("data-ribbon-width-allocated"),
        ),
      )
      .toBeGreaterThan(0);

    const currentPageRect = await canvasPageRect(page);
    await page.mouse.click(currentPageRect.x + 100, currentPageRect.y + 140);
    await expect(
      page.locator(".oasis-editor-image-selection-overlay"),
    ).toBeHidden();
    await expect(accessibilityGroup).toHaveCount(0);

    const currentImage = await page.evaluate(() => {
      const entry = window.__oasisCanvasDebug
        ?.getLayoutSnapshot()
        ?.inlineImages.find((candidate) => candidate.zone === "main");
      return entry
        ? {
            x: entry.left + entry.width / 2,
            y: entry.top + entry.height / 2,
          }
        : null;
    });
    if (!currentImage) throw new Error("unable to resolve image geometry");
    await page.mouse.click(currentImage.x, currentImage.y);
    await expect(
      page.locator(".oasis-editor-image-selection-overlay"),
    ).toBeVisible();
    await insertTab.click();
    await expect(accessibilityGroup).toBeVisible();
    await expect
      .poll(async () =>
        Number(
          await accessibilityGroup.getAttribute("data-ribbon-width-allocated"),
        ),
      )
      .toBeGreaterThan(0);
  }
});

test("table contextual tabs follow repeated table selection transitions", async ({
  page,
}) => {
  await gotoEditor(page);
  await seedText(page, "Table context follows selection");
  await insertTable(page, 2, 2);
  const editorPage = await canvasPageRect(page);
  await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
  await expectLastHitFromCanvas(page);

  const designTab = page.getByTestId("editor-ribbon-tab-tableDesign");
  const layoutTab = page.getByTestId("editor-ribbon-tab-tableLayout");
  // Insertion leaves the caret inside the new table, so the contextual tabs
  // are expected to be active until focus moves back into the document text.
  await expect(designTab).toBeVisible();
  await expect(layoutTab).toBeVisible();
  await page.keyboard.press("Control+Home");
  await expect(designTab).toHaveCount(0);
  await expect(layoutTab).toHaveCount(0);

  for (let cycle = 0; cycle < 2; cycle += 1) {
    await page.mouse.click(editorPage.x + 210, editorPage.y + 210);
    await expectLastHitFromCanvas(page);
    await expect(designTab).toBeVisible();
    await expect(layoutTab).toBeVisible();
    await expect(designTab).toHaveAttribute("aria-selected", "true");

    await page.keyboard.press("Control+Home");
    await expect(designTab).toHaveCount(0);
    await expect(layoutTab).toHaveCount(0);
    await expect(page.getByTestId("editor-ribbon-tab-home")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  }

  await expectNoMissEvents(page);
});

test("collapsed image group keeps its parent open for crop flyouts", async ({
  page,
}) => {
  await gotoEditor(page);
  await insertInlineImage(page);

  const image = await page.evaluate(() => {
    const entry = window.__oasisCanvasDebug
      ?.getLayoutSnapshot()
      ?.inlineImages.find((candidate) => candidate.zone === "main");
    return entry
      ? {
          x: entry.left + entry.width / 2,
          y: entry.top + entry.height / 2,
        }
      : null;
  });
  if (!image) throw new Error("unable to resolve inserted image geometry");
  await page.mouse.click(image.x, image.y);
  await expect(
    page.locator(".oasis-editor-image-selection-overlay"),
  ).toBeVisible();

  await page.setViewportSize({ width: 320, height: 240 });
  const sizeGroup = page.locator('[data-ribbon-group="size"]');
  await expect
    .poll(() => sizeGroup.getAttribute("data-ribbon-state"))
    .toBe("collapsed");
  await page.getByTestId("editor-ribbon-group-size").click();

  const collapsedPopup = page.locator(".oasis-editor-ribbon-collapsed-menu");
  await expect(collapsedPopup).toBeVisible();
  await collapsedPopup.getByTestId("editor-toolbar-image-crop").click();
  const cropPanel = page.locator(".oasis-editor-image-crop-panel");
  await expect(cropPanel).toBeVisible();
  await cropPanel.getByTestId("editor-toolbar-image-crop-shape").click();

  await expect(collapsedPopup).toBeVisible();
  await expect(
    cropPanel.locator(".oasis-editor-image-crop-flyout"),
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(
    cropPanel.locator(".oasis-editor-image-crop-flyout"),
  ).toBeHidden();
  await expect(cropPanel).toBeVisible();
  await expect(collapsedPopup).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(cropPanel).toBeHidden();
  await expect(collapsedPopup).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(collapsedPopup).toBeHidden();
});

test("toolbar overflow table insert does not throw insertBefore NotFoundError", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 900 });
  await gotoEditor(page, { ui: { toolbar: { view: "compact" } } });
  await clearMissEvents(page);
  await seedText(page, "overflow table insert");

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(error.message);
  });

  await expect(
    page.getByTestId("editor-toolbar-overflow-dropdown"),
  ).toBeVisible();
  await insertTable(page, 2, 3);
  await page.waitForTimeout(120);

  const hasInsertBeforeNotFoundError = pageErrors.some(
    (message) =>
      message.includes("insertBefore") &&
      message.includes(
        "The node before which the new node is to be inserted is not a child of this node",
      ),
  );
  expect(hasInsertBeforeNotFoundError).toBeFalsy();
});

test("toolbar wrap layout keeps overflowing tools visible without more menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 900 });
  await gotoEditor(page, {
    ui: { toolbar: { view: "compact", layout: "wrap" } },
  });

  await expect(
    page.getByTestId("editor-toolbar-overflow-dropdown"),
  ).toBeHidden();
  await expect(page.getByTestId("editor-toolbar-insert-table")).toBeVisible();
  await insertTable(page, 2, 3);
});

test("Design numeric controls declare their units and ranges", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const metrics = {
      fonts: [] as string[],
      strokes: [] as Array<{
        color: string;
        lineWidth: number;
        x: number;
        y: number;
      }>,
    };
    (window as Window & { __designMetrics?: typeof metrics }).__designMetrics =
      metrics;

    const context = CanvasRenderingContext2D.prototype;
    const font = Object.getOwnPropertyDescriptor(context, "font");
    if (font?.get && font.set) {
      Object.defineProperty(context, "font", {
        configurable: true,
        enumerable: font.enumerable,
        get() {
          return font.get!.call(this);
        },
        set(value: string) {
          metrics.fonts.push(value);
          font.set!.call(this, value);
        },
      });
    }

    const strokeRect = context.strokeRect;
    context.strokeRect = function (x, y, width, height) {
      metrics.strokes.push({
        color: String(this.strokeStyle),
        lineWidth: this.lineWidth,
        x,
        y,
      });
      strokeRect.call(this, x, y, width, height);
    };
  });
  await gotoEditor(page);
  await page.getByTestId("editor-ribbon-tab-design").click();

  await page.getByTestId("editor-toolbar-design-watermark").click();
  await page.getByTestId("editor-watermark-custom").click();
  await expect(page.getByLabel("Tamanho da fonte (pt)")).toBeVisible();
  await expect(page.getByLabel("Transparência (%)")).toBeVisible();
  await expect(
    page.getByTestId("editor-watermark-rotation"),
  ).toHaveAccessibleName("Rotação (°)");
  await page.getByTestId("editor-watermark-apply").click();
  await expect
    .poll(async () =>
      page.evaluate(() =>
        (
          window as Window & { __designMetrics?: { fonts: string[] } }
        ).__designMetrics?.fonts.includes("64px Arial"),
      ),
    )
    .toBe(true);
  await page.getByTestId("editor-toolbar-design-page-borders").click();
  await expect(page.getByLabel("Espessura (pt)")).toBeVisible();
  await expect(page.getByLabel("Distância (pt)")).toBeVisible();
  await page.getByRole("button", { name: "Aplicar" }).click();
  await expect
    .poll(async () =>
      page.evaluate(() =>
        (
          window as Window & {
            __designMetrics?: {
              strokes: Array<{
                color: string;
                lineWidth: number;
                x: number;
                y: number;
              }>;
            };
          }
        ).__designMetrics?.strokes.some(
          (stroke) =>
            stroke.color === "#64748b" &&
            Math.abs(stroke.x - 32) < 0.1 &&
            Math.abs(stroke.y - 32) < 0.1 &&
            Math.abs(stroke.lineWidth - 4 / 3) < 0.01,
        ),
      ),
    )
    .toBe(true);
});

test("toolbar customization can remove, move and add items", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await gotoEditor(page, {
    ui: { toolbar: { view: "compact", layout: "wrap" } },
    runtime: {
      customizeToolbar: `
        registry.remove("editor-toolbar-footnote");
        registry.move("editor-toolbar-insert-table", { before: "editor-toolbar-link" });
        registry.register({
          id: "editor-toolbar-custom-test",
          type: "custom",
          render() {
            const el = document.createElement("button");
            el.type = "button";
            el.dataset.testid = "editor-toolbar-custom-test";
            el.className = "oasis-editor-tool-button";
            el.textContent = "Custom";
            return el;
          },
        });
      `,
    },
  });

  await expect(page.getByTestId("editor-toolbar-footnote")).toHaveCount(0);
  await expect(page.getByTestId("editor-toolbar-custom-test")).toBeVisible();

  const tableBox = await page
    .getByTestId("editor-toolbar-insert-table")
    .boundingBox();
  const linkBox = await page.getByTestId("editor-toolbar-link").boundingBox();
  expect(tableBox).not.toBeNull();
  expect(linkBox).not.toBeNull();
  expect(tableBox!.x).toBeLessThan(linkBox!.x);
});

test("ribbon toolbar is the default and switches tabs", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 900 });
  await gotoEditor(page);

  await expect(page.getByTestId("editor-ribbon-tab-home")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("editor-toolbar-font-family")).toBeVisible();
  await expect(page.getByTestId("editor-toolbar-bold")).toBeVisible();

  await page.getByTestId("editor-ribbon-tab-insert").click();
  await expect(page.getByTestId("editor-ribbon-tab-insert")).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByTestId("editor-toolbar-insert-table")).toBeVisible();
  await expect(page.getByTestId("editor-toolbar-font-family")).toHaveCount(0);
});

test("Ribbon recomposes runtime plugin groups and drops orphan separators", async ({
  page,
}) => {
  await gotoEditor(page, {
    runtime: {
      customizeToolbar: `window.__oasisToolbarRegistry = registry;`,
    },
  });

  await page.evaluate(() => {
    const registry = (
      window as Window & {
        __oasisToolbarRegistry?: {
          register(item: unknown): void;
          remove(id: string): void;
        };
      }
    ).__oasisToolbarRegistry;
    if (!registry) throw new Error("toolbar registry was not exposed");
    registry.register({
      id: "runtime-plugin-separator",
      type: "separator",
      tab: "home",
      group: "runtimePlugin",
      groupLabel: "Runtime plugin",
      order: 1,
    });
    registry.register({
      id: "runtime-plugin-action",
      type: "button",
      tab: "home",
      group: "runtimePlugin",
      groupLabel: "Runtime plugin",
      command: "bold",
      label: "Runtime action",
      testId: "runtime-plugin-action",
      order: 1,
    });
  });

  const group = page.locator('[data-ribbon-group="runtimePlugin"]');
  const action = page.getByTestId("runtime-plugin-action");
  await expect(group).toBeVisible();
  const ensureActionReachable = async () => {
    if ((await group.getAttribute("data-ribbon-state")) === "collapsed") {
      await page.getByTestId("editor-ribbon-group-runtimePlugin").click();
      await expect(
        page
          .locator(".oasis-editor-ribbon-collapsed-menu")
          .getByTestId("runtime-plugin-action"),
      ).toBeVisible();
    } else {
      await expect(action).toBeVisible();
    }
  };
  await ensureActionReachable();
  await expect
    .poll(async () =>
      Number(await group.getAttribute("data-ribbon-width-allocated")),
    )
    .toBeGreaterThan(0);

  await page.evaluate(() => {
    const registry = (
      window as Window & {
        __oasisToolbarRegistry?: { remove(id: string): void };
      }
    ).__oasisToolbarRegistry;
    registry?.remove("runtime-plugin-action");
  });
  await expect(action).toHaveCount(0);
  await expect(group).toHaveCount(0);

  await page.evaluate(() => {
    const registry = (
      window as Window & {
        __oasisToolbarRegistry?: {
          register(item: unknown): void;
          remove(id: string): void;
        };
      }
    ).__oasisToolbarRegistry;
    registry?.register({
      id: "runtime-plugin-action",
      type: "button",
      tab: "home",
      group: "runtimePlugin",
      groupLabel: "Runtime plugin",
      command: "bold",
      label: "Runtime action",
      testId: "runtime-plugin-action",
      order: 1,
    });
    registry?.remove("runtime-plugin-separator");
  });
  await expect(group).toBeVisible();
  await expect(action).toHaveCount(1);
  await expect
    .poll(async () =>
      Number(await group.getAttribute("data-ribbon-width-allocated")),
    )
    .toBeGreaterThan(0);

  await page.evaluate(() => {
    const registry = (
      window as Window & {
        __oasisToolbarRegistry?: { remove(id: string): void };
      }
    ).__oasisToolbarRegistry;
    registry?.remove("runtime-plugin-action");
  });
  await expect(group).toHaveCount(0);
});

test("long plugin group captions truncate without widening the Ribbon", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await gotoEditor(page, {
    runtime: {
      customizeToolbar: `window.__oasisToolbarRegistry = registry;`,
    },
  });
  const caption =
    "Document Translation and Advanced Proofreading Extension Tools";
  await page.evaluate((groupLabel) => {
    const registry = (
      window as Window & {
        __oasisToolbarRegistry?: { register(item: unknown): void };
      }
    ).__oasisToolbarRegistry;
    if (!registry) throw new Error("toolbar registry was not exposed");
    registry.register({
      id: "long-caption-plugin-action",
      type: "button",
      tab: "home",
      group: "longCaptionPlugin",
      groupLabel,
      command: "bold",
      label: "Proofread",
      testId: "long-caption-plugin-action",
      ribbonGroupResize: { states: ["full"] },
    });
  }, caption);

  const group = page.locator('[data-ribbon-group="longCaptionPlugin"]');
  const label = group.locator(".oasis-editor-ribbon-group-label");
  await expect(group).toBeVisible();
  await expect(group).toHaveAttribute("aria-label", caption);
  await expect(label).toHaveAttribute("title", caption);
  await expect(group).toHaveAttribute("data-ribbon-state", "full");
  const geometry = await label.evaluate((element) => {
    const style = getComputedStyle(element);
    const group = element.closest<HTMLElement>("[data-ribbon-group]");
    return {
      labelWidth: element.getBoundingClientRect().width,
      labelScrollWidth: element.scrollWidth,
      groupWidth: group?.getBoundingClientRect().width ?? Infinity,
      overflow: style.overflow,
      textOverflow: style.textOverflow,
    };
  });
  expect(geometry.labelWidth).toBeLessThanOrEqual(144);
  expect(geometry.labelScrollWidth).toBeGreaterThan(geometry.labelWidth);
  expect(geometry.groupWidth).toBeLessThan(220);
  expect(geometry.overflow).toBe("hidden");
  expect(geometry.textOverflow).toBe("ellipsis");
});

test("Clipboard stack saves width and keeps captions in its expanded popup", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoEditor(page);
  const group = page.locator('[data-ribbon-group="clipboard"]');
  await expect(group).toBeVisible();
  const fullWidth = Number(await group.getAttribute("data-ribbon-width-full"));
  expect(fullWidth).toBeLessThan(160);

  for (const id of [
    "editor-toolbar-cut",
    "editor-toolbar-copy",
    "editor-toolbar-format-painter",
  ]) {
    const button = page.getByTestId(id);
    await expect(button).toHaveAttribute("aria-label", /\S+/);
    const tooltipTarget =
      id === "editor-toolbar-format-painter"
        ? button.locator("xpath=..")
        : button;
    await expect(tooltipTarget).toHaveAttribute("title", /\S+/);
    await expect(
      button.locator(
        ".oasis-editor-tool-button-label, .oasis-editor-color-split-label",
      ),
    ).toBeHidden();
  }

  await page.setViewportSize({ width: 640, height: 900 });
  await expect(group).toHaveAttribute("data-ribbon-state", "collapsed");
  await page.getByTestId("editor-ribbon-group-clipboard").click();
  const popup = page.locator(".oasis-editor-ribbon-collapsed-menu");
  for (const id of [
    "editor-toolbar-cut",
    "editor-toolbar-copy",
    "editor-toolbar-format-painter",
  ]) {
    await expect(
      popup
        .getByTestId(id)
        .locator(
          ".oasis-editor-tool-button-label, .oasis-editor-color-split-label",
        ),
    ).toBeVisible();
  }
});

test("ribbon insert table works on desktop and narrow widths", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await gotoEditor(page);
  await page.getByTestId("editor-ribbon-tab-insert").click();
  await insertTable(page, 2, 3);

  await page.setViewportSize({ width: 760, height: 900 });
  await gotoEditor(page);
  await page.getByTestId("editor-ribbon-tab-insert").click();
  await insertTable(page, 2, 3);
});

test("File Save persists the document and clears the dirty state", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await gotoEditor(page);
  await seedText(page, "host save flow");

  await page.getByTestId("editor-ribbon-tab-file").click();
  await page.getByTestId("editor-toolbar-save-document").click();

  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((resolve, reject) => {
            const request = indexedDB.open("oasis-editor-db", 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const database = request.result;
              const transaction = database.transaction("documents", "readonly");
              const getRequest = transaction
                .objectStore("documents")
                .get("current-document");
              getRequest.onerror = () => reject(getRequest.error);
              getRequest.onsuccess = () => {
                resolve(
                  JSON.stringify(getRequest.result).includes("host save flow"),
                );
                database.close();
              };
            };
          }),
      ),
    )
    .toBe(true);

  await page.getByTestId("editor-toolbar-new-document").click();
  await expect(page.getByTestId("editor-new-document-message")).toHaveCount(0);
});
