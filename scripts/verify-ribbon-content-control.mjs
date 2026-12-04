#!/usr/bin/env node
/**
 * Browser qualification for the OX-012 slice A authoring surface:
 * insert through the Ribbon submit button, edit the typed payload through the
 * subtype panel, verify a locked control refuses text edits, and round-trip
 * the authored wrapper through DOCX.
 */
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { writeFile } from "node:fs/promises";
import { waitForRibbonReference } from "./ribbon-reference-ready.mjs";
import {
  createSuite, openGroup, waitForRibbonSettled, writeVerification,
} from "./lib/ribbon-suite.mjs";

const srcRoot = process.cwd();

async function openHarnessPage(browser, base, { theme, locale, width }) {
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    deviceScaleFactor: 1,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(
    `${base}/tests/browser/ribbon/?theme=${theme}&locale=${locale}`,
  );
  return { page, errors };
}

async function setCaret(page, index, offset) {
  await page.evaluate(async ([root, paragraphIndex, position]) => {
    const { getDocumentParagraphs, paragraphOffsetToPosition } =
      await import(`/@fs/${root}/src/core/model.ts`);
    const client = window.ribbonReference.client;
    const paragraph = getDocumentParagraphs(client.document.get())[paragraphIndex];
    const pos = paragraphOffsetToPosition(paragraph, position);
    client.selection.set({ anchor: pos, focus: pos });
  }, [srcRoot, index, offset]);
}

async function snapshot(page) {
  return page.evaluate(async (root) => {
    const { getDocumentParagraphs } = await import(`/@fs/${root}/src/core/model.ts`);
    const client = window.ribbonReference.client;
    return getDocumentParagraphs(client.document.get()).map((paragraph) =>
      paragraph.runs.map((run) => ({
        text: run.text,
        wrapper: run.sdtWrappers?.[0]
          ? {
              alias: run.sdtWrappers[0].sdtPr.alias,
              tag: run.sdtWrappers[0].sdtPr.tag,
              lock: run.sdtWrappers[0].sdtPr.lock,
              kind: run.sdtWrappers[0].sdtPr.subtype?.kind,
              items: run.sdtWrappers[0].sdtPr.subtype?.listItems?.length ?? 0,
            }
          : undefined,
      })),
    );
  }, srcRoot);
}

const { base, engine, output, sha, dirty, records, browser } =
  await createSuite("content-control");

try {
  for (const { theme, locale, width } of [
    { theme: "light", locale: "pt-BR", width: 1440 },
    { theme: "dark", locale: "en", width: 640 },
  ]) {
    const { page, errors } = await openHarnessPage(browser, base, {
      theme,
      locale,
      width,
    });
    await waitForRibbonReference(page);
    await page.evaluate(async (root) => {
      const { createEditorDocument, createEditorParagraph } =
        await import(`/@fs/${root}/src/core/editorState.ts`);
      window.ribbonReference.client.document.load(
        createEditorDocument([
          createEditorParagraph("Primeiro"),
          createEditorParagraph("Segundo"),
        ]),
      );
      window.ribbonReference.client.history.clear();
    }, srcRoot);
    await page.getByTestId("editor-ribbon-tab-insert").click();
    await setCaret(page, 0, 8);
    await waitForRibbonSettled(page);

    // 1. Main split button inserts a typed text control.
    await (
      await openGroup(page, "controls", "editor-toolbar-insert-content-control")
    ).click();
    let state = await snapshot(page);
    assert.equal(state[0][1]?.wrapper?.kind, "text");

    // 2. Panel builds a richer payload (combo box + alias/tag/list items).
    // The primary action closes its containing popup at narrow widths.
    // Resolve the dropdown again instead of clicking the hidden inline copy.
    await (
      await openGroup(page, "controls", "editor-toolbar-insert-content-control-dropdown")
    ).click();
    const panel = page.getByTestId("editor-content-control-panel");
    await panel.waitFor({ state: "visible" });
    await panel.getByTestId("editor-content-control-kind").selectOption("comboBox");
    await panel.getByTestId("editor-content-control-alias").fill("Review");
    await panel.getByTestId("editor-content-control-tag").fill("reviewTag");
    await panel.getByTestId("editor-content-control-list").fill("Yes, No");
    await panel.locator("button[type=submit]").click();
    await panel.waitFor({ state: "hidden" });
    state = await snapshot(page);
    const authored = state[0].map((run) => run.wrapper).filter(Boolean);
    assert.ok(authored.some((wrapper) => wrapper.kind === "comboBox"));
    const combo = authored.find((wrapper) => wrapper.kind === "comboBox");
    assert.equal(combo.alias, "Review");
    assert.equal(combo.tag, "reviewTag");
    assert.equal(combo.items, 2);

    // 3. A locked control refuses a direct text edit.
    await page.evaluate(async (root) => {
      const { createEditorDocument, createEditorParagraph } =
        await import(`/@fs/${root}/src/core/editorState.ts`);
      const paragraph = createEditorParagraph("Locked");
      paragraph.runs[0].sdtWrappers = [
        {
          groupId: "sdt:qualification",
          sdtPr: { subtype: { kind: "text" }, lock: "contentLocked" },
        },
      ];
      const client = window.ribbonReference.client;
      client.document.load(createEditorDocument([paragraph]));
      client.history.clear();
    }, srcRoot);
    await setCaret(page, 0, 2);
    const changed = await page.evaluate(() =>
      window.ribbonReference.client.commands.execute(
        "insertText",
        "X",
      ),
    );
    // The command layer returns success for an accepted edit; a refused edit
    // is observable as an unchanged document, which is the authoritative gate.
    const afterLocked = await snapshot(page);
    assert.equal(afterLocked[0][0].text, "Locked", `lock refused the edit (command returned ${changed})`);

    // 4. DOCX round-trip preserves the authored wrapper metadata.
    const before = await page.evaluate(async (root) => {
      const { createEditorDocument, createEditorParagraph } =
        await import(`/@fs/${root}/src/core/editorState.ts`);
      const paragraph = createEditorParagraph("Bound");
      paragraph.runs[0].sdtWrappers = [
        {
          groupId: "sdt:roundtrip",
          sdtPr: {
            subtype: { kind: "text" },
            alias: "Roundtrip",
            tag: "rt",
          },
        },
      ];
      window.ribbonReference.client.document.load(
        createEditorDocument([paragraph]),
      );
      return true;
    }, srcRoot);
    assert.equal(before, true);
    const bytes = await page.evaluate(async () => {
      const client = window.ribbonReference.client;
      const result = await client.io.export({ format: "docx" });
      if (!result.ok) throw Error(JSON.stringify(result.error));
      const blob = result.value.blob;
      const opened = await client.io.import({ format: "docx", data: blob });
      if (!opened.ok) throw Error(JSON.stringify(opened.error));
      return [...new Uint8Array(await blob.arrayBuffer())];
    });
    await writeFile(
      resolve(output, `${theme}-${width}-content-control.docx`),
      new Uint8Array(bytes),
    );
    assert.equal((await snapshot(page))[0][0].wrapper?.alias, "Roundtrip");

    assert.deepEqual(errors, []);
    records.push({
      sha,
      dirty,
      engine,
      theme,
      locale,
      width,
      checks: [
        "ribbon-insert-text-control",
        "panel-combo-alias-tag-list",
        "locked-control-refuses-edit",
        "docx-roundtrip",
      ],
    });
    await page.close();
  }
  await writeVerification(output, records);
  console.log(`Verified content-control authoring in ${records.length} Ribbon layouts.`);
} finally {
  await browser.close();
}
