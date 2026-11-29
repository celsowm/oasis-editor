#!/usr/bin/env node
/**
 * Rich comment bodies: author formatting in the composer, edit it again, and
 * survive a DOCX export/reimport through the production client pipeline.
 */
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { waitForRibbonReference } from "./ribbon-reference-ready.mjs";
import {
  createSuite,
  openGroup,
  openRibbonPage,
  selectRangeInParagraph,
  waitForRibbonSettled,
} from "./lib/ribbon-suite.mjs";

const { base, engine, output, sha, dirty, records, browser } = await createSuite(
  "rich-comments",
);

async function richComment(page) {
  return page.evaluate(() => {
    const state = window.ribbonReference.client.getState();
    const order = state.document.comments?.order ?? [];
    const items = state.document.comments?.items ?? {};
    const id = order[0];
    const comment = id ? items[id] : undefined;
    const first = comment?.blocks?.[0];
    return {
      id: id ?? null,
      text: comment?.text ?? null,
      blockCount: comment?.blocks?.length ?? 0,
      firstRuns:
        first?.type === "paragraph"
          ? first.runs.map((run) => ({
              text: run.text,
              bold: run.styles?.bold === true,
            }))
          : [],
    };
  });
}

async function setRichBody(page, html) {
  const editor = page.getByTestId("comment-composer-rich-body");
  await editor.evaluate((el, value) => {
    el.innerHTML = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }, html);
  return editor;
}

try {
  for (const { theme, locale, width } of [
    { theme: "light", locale: "en", width: 1440 },
    { theme: "dark", locale: "pt-BR", width: 1440 },
    { theme: "light", locale: "pt-BR", width: 640 },
  ]) {
    const { page, errors } = await openRibbonPage(browser, base, {
      theme,
      locale,
      width,
    });
    await waitForRibbonReference(page);
    await page.getByTestId("editor-ribbon-tab-review").click();
    await page.evaluate(async () => {
      const client = window.ribbonReference.client;
      await client.import.html("<p>alpha beta</p>");
    });
    await waitForRibbonSettled(page);
    await selectRangeInParagraph(page, 0, 0, 5);

    await (await openGroup(page, "comments", "editor-toolbar-new-comment")).click();
    await page.getByTestId("editor-dialog").waitFor({ state: "visible" });
    await page.getByTestId("comment-composer-author").fill("Reviewer");
    await page.getByTestId("comment-composer-rich-toggle").click();
    const editor = await setRichBody(page, "<p>Formatted note</p>");
    await editor.evaluate((el) => {
      const node = el.querySelector("p")?.firstChild;
      if (!node) throw new Error("Missing editable text node");
      const range = document.createRange();
      range.setStart(node, 0);
      range.setEnd(node, 9);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      el.focus();
    });
    await page.getByTestId("comment-composer-bold").click();
    const formattedHtml = await editor.evaluate((el) => el.innerHTML);
    assert.match(formattedHtml, /<(b|strong)>/, "Bold button must format the selection");
    await page.getByTestId("comment-composer-submit").click();
    await page.getByTestId("editor-dialog").waitFor({ state: "detached" });

    let comment = await richComment(page);
    assert.equal(comment.text, "Formatted note");
    assert.equal(comment.blockCount, 1);
    assert.ok(comment.firstRuns.some((run) => run.bold && run.text.includes("Formatted")));

    await (await openGroup(page, "comments", "editor-toolbar-comments-panel")).click();
    await page.getByTestId("review-comments-panel").waitFor({ state: "visible" });
    await page.getByTestId("review-comment-edit").first().click();
    await page.getByTestId("editor-dialog").waitFor({ state: "visible" });
    const editEditor = page.getByTestId("comment-composer-rich-body");
    assert.match(await editEditor.evaluate((el) => el.innerHTML), /<(b|strong)>/);
    await setRichBody(page, "<p><strong>Edited</strong> note</p>");
    await page.getByTestId("comment-composer-submit").click();
    await page.getByTestId("editor-dialog").waitFor({ state: "detached" });

    comment = await richComment(page);
    assert.equal(comment.text, "Edited note");
    assert.equal(comment.blockCount, 1);
    assert.ok(comment.firstRuns.some((run) => run.bold && run.text === "Edited"));

    const bytes = await page.evaluate(async () => {
      const client = window.ribbonReference.client;
      const exported = await client.io.export({ format: "docx" });
      if (!exported.ok) throw new Error(JSON.stringify(exported.error));
      return [...new Uint8Array(await exported.value.blob.arrayBuffer())];
    });
    const filename = `${theme}-${locale}-${width}.docx`;
    await writeFile(resolve(output, filename), new Uint8Array(bytes));
    const reopened = await page.evaluate(async (data) => {
      const client = window.ribbonReference.client;
      const loaded = await client.io.import({
        format: "docx",
        data: new Blob([new Uint8Array(data)], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        }),
      });
      if (!loaded.ok) throw new Error(JSON.stringify(loaded.error));
      const state = client.getState();
      const id = state.document.comments?.order[0];
      const comment = id ? state.document.comments?.items[id] : undefined;
      const first = comment?.blocks?.[0];
      return {
        text: comment?.text,
        bold:
          first?.type === "paragraph"
            ? first.runs.some((run) => run.styles?.bold === true)
            : false,
      };
    }, bytes);
    assert.deepEqual(reopened, { text: "Edited note", bold: true });
    assert.deepEqual(errors, []);
    records.push({
      sha,
      dirty,
      engine,
      theme,
      locale,
      width,
      document: filename,
      checks: [
        "formatted-composer",
        "bold-button",
        "rich-edit",
        "DOCX-self-reimport",
      ],
    });
    await page.close();
  }
  await writeFile(
    resolve(output, "verification.json"),
    JSON.stringify(records, null, 2) + "\n",
  );
  console.log(
    `Verified ${records.length} rich comment workflows in ${engine}: formatted authoring, editing and DOCX reimport.`,
  );
} finally {
  await browser.close();
}
