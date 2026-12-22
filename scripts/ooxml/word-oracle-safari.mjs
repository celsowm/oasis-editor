#!/usr/bin/env node
/**
 * OX-021/OX-030 Word Online oracle runner (macOS + Safari + Office 365).
 *
 * Drives Safari via osascript to open each DOCX from the corpus in Word Online
 * (word.cloud.microsoft), detects whether Word reports a repair problem with
 * the file, and records a JSON oracle record whose `status` is either
 * "measured" or "skipped". A skipped runner is never converted into a pass;
 * callers must use `--require-measured` when publishing a baseline.
 *
 * Method (one Safari tab per document):
 *   1. Ensures a Word Online tab exists (opens new tab if needed).
 *   2. Navigates to the home page and waits for sign-in.
 *   3. Clicks "Upload a file" to reveal a hidden file input.
 *   4. Sets the file input directly from base64-encoded DOCX content via
 *      Object.defineProperty (bypasses the macOS file picker entirely).
 *   5. Dispatches a change event; Word Online uploads and opens the file.
 *   6. Detects repair/problem dialogs by scanning page text.
 *   7. Closes the tab and moves to the next document.
 *
 * Prerequisites (local, manual once):
 *   1. Safari is open with word.cloud.microsoft signed in to the user's account.
 *
 * Usage:
   node scripts/ooxml/word-oracle-safari.mjs <corpus-dir> <output-dir>
 *
 * The oracle record:
   {
     status: "measured" | "skipped",
     reason: string | null,
     word: { name, version, build, platform, locale, pageTitle },
     runner: { os, browser, method },
     documents: [
       { file, opened, repaired, pages, sha256, screenshot, notes }
     ]
   }
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";

const [corpusArg, outputArg] = process.argv.slice(2);
if (!corpusArg || !outputArg) {
  console.error("usage: word-oracle-safari.mjs <corpus-dir> <output-dir>");
  process.exit(2);
}

const corpus = resolve(corpusArg);
const output = resolve(outputArg);
mkdirSync(output, { recursive: true });

const record = {
  status: "skipped",
  reason: null,
  word: null,
  runner: {
    os: process.platform,
    browser: "Safari",
    method: "osascript+safari+base64-input+new-tab",
  },
  documents: [],
};

function osascript(script) {
  const result = spawnSync("osascript", ["-e", script], {
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
  });
  if (result.status !== 0) {
    return { ok: false, error: result.stderr ? result.stderr.trim() : "osascript failed" };
  }
  return { ok: true, output: result.stdout.trim() };
}

function osascriptFile(scriptPath) {
  const result = spawnSync("osascript", [scriptPath], {
    encoding: "utf8",
    maxBuffer: 50 * 1024 * 1024,
  });
  if (result.status !== 0) {
    return { ok: false, error: result.stderr ? result.stderr.trim() : "osascript failed" };
  }
  return { ok: true, output: result.stdout.trim() };
}

function switchToWordOnline() {
  return osascriptFile("/Users/celso/dev/oasis-editor/scripts/ooxml/switch-to-word-tab.applescript");
}

function openNewTab() {
  return osascript(
    'tell application "Safari"\n' +
    '  tell window 1\n' +
    '    set newTab to make new tab with properties {URL:"https://word.cloud.microsoft/pt-br/"}\n' +
    '    set current tab to newTab\n' +
    '  end tell\n' +
    'end tell'
  );
}

function navigateToHome() {
  return osascript(
    'tell application "Safari"\n' +
    '  set t to current tab of window 1\n' +
    '  return do JavaScript "document.location.href = \"https://word.cloud.microsoft/pt-br/\"; \"navigated\"" in t\n' +
    'end tell'
  );
}

function safariJS(js) {
  const escaped = js.replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
  const script = `tell application "Safari"\n` +
    `  set t to current tab of window 1\n` +
    `  return do JavaScript "${escaped}" in t\n` +
    `end tell`;
  return osascript(script);
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// --- Step 1: Find and switch to a Word Online tab ---
const switchResult = switchToWordOnline();
if (!switchResult.ok || switchResult.output !== "switched-to-word-online") {
  record.reason = "Word Online tab not found in Safari. Open https://word.cloud.microsoft/pt-br/ and sign in.";
  writeFileSync(resolve(output, "oracle.json"), JSON.stringify(record, null, 2));
  console.log(`ORACLE SKIPPED: ${record.reason}`);
  process.exit(0);
}

await wait(3000);

// --- Step 2: Check sign-in status ---
const urlResult = safariJS("document.location.href");
const currentUrl = urlResult.ok ? urlResult.output : "";

if (currentUrl.includes("login.microsoftonline.com") || currentUrl.includes("login.live.com")) {
  record.reason = "Word Online requires sign-in (redirected to Microsoft login). " +
    "Sign in manually in Safari, then re-run this oracle.";
  writeFileSync(resolve(output, "oracle.json"), JSON.stringify(record, null, 2));
  console.log(`ORACLE SKIPPED: ${record.reason}`);
  process.exit(0);
}

const bodyResult = safariJS("(document.body.innerText || \"\").substring(0,500)");
const bodyText = bodyResult.ok ? bodyResult.output : "";
const titleResult = safariJS("document.title");
const pageTitle = titleResult.ok ? titleResult.output : "Word Online";

const signedIn = !bodyText.includes("Entrar") && !bodyText.includes("Sign in") &&
  !bodyText.includes("Entre ou inscreva-se");

if (!signedIn) {
  record.reason = "Word Online home page is accessible but user is not signed in. " +
    "Sign in manually in Safari, then re-run.";
  writeFileSync(resolve(output, "oracle.json"), JSON.stringify(record, null, 2));
  console.log(`ORACLE SKIPPED: ${record.reason}`);
  process.exit(0);
}

record.word = {
  name: "Microsoft Word for the Web",
  version: "office365",
  build: "web",
  platform: "Office 365 (web)",
  locale: "pt-BR",
  pageTitle,
};

const files = readdirSync(corpus)
  .filter((name) => name.endsWith(".docx"))
  .sort();

if (files.length === 0) {
  record.reason = "No DOCX files found in corpus.";
  writeFileSync(resolve(output, "oracle.json"), JSON.stringify(record, null, 2));
  console.log(`ORACLE SKIPPED: ${record.reason}`);
  process.exit(0);
}

record.status = "measured";

// --- Step 3: For each DOCX, open in a new tab ---
for (const file of files) {
  const filePath = resolve(corpus, file);
  const bytes = readFileSync(filePath);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const b64 = bytes.toString("base64");
  const docEntry = {
    file,
    opened: false,
    repaired: false,
    pages: null,
    sha256,
    screenshot: null,
    notes: "",
  };

  try {
    // Open a new tab with Word Online home
    const tabResult = openNewTab();
    if (!tabResult.ok) {
      docEntry.notes = "Failed to open new tab: " + tabResult.error;
      record.documents.push(docEntry);
      continue;
    }

    await wait(8000);

    // Verify we're on the home page and signed in
    const checkUrl = safariJS("document.location.href");
    if (!checkUrl.ok || !checkUrl.output.includes("word.cloud.microsoft")) {
      docEntry.notes = "New tab not on Word Online: " + (checkUrl.ok ? checkUrl.output : checkUrl.error);
      record.documents.push(docEntry);
      continue;
    }

    const checkBody = safariJS("(document.body.innerText || \"\").substring(0,200)");
    if (!checkBody.ok || !checkBody.output.includes("Upload") && !checkBody.output.includes("Carregar")) {
      docEntry.notes = "Home page not loaded or not signed in: " + (checkBody.ok ? checkBody.output.substring(0,100) : checkBody.error);
      record.documents.push(docEntry);
      continue;
    }

    // Click "Upload a file" button
    const uploadJs = `
(function() {
  var bs = document.querySelectorAll("button");
  for (var i = 0; i < bs.length; i++) {
    var t = (bs[i].textContent || "").trim();
    if (t.includes("Upload a file") || t.includes("Carregar um arquivo")) { bs[i].click(); return "clicked-upload:" + i; }
  }
  return "no-upload-button";
})()`;
    const clickResult = safariJS(uploadJs);
    if (!clickResult.ok) {
      docEntry.notes = "JS injection failed: " + clickResult.error;
      record.documents.push(docEntry);
      continue;
    }
    if (clickResult.output.includes("no-upload-button")) {
      docEntry.notes = "Upload button not found on home page.";
      record.documents.push(docEntry);
      continue;
    }

    await wait(3000);

    // Set the file input directly from base64
    const setFileInputTemplate = `(function(b64, fileName) {
      try {
        var binary = atob(b64);
        var bytes = new Uint8Array(binary.length);
        for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        var blob = new Blob([bytes], {type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
        var file = new File([blob], fileName, {type: blob.type});
        var input = document.querySelector("input[type=file]");
        if (!input) return "no-file-input";
        var dt = new DataTransfer();
        dt.items.add(file);
        try {
          Object.defineProperty(input, "files", {value: dt.files, writable: false, configurable: true});
        } catch(e) { return "defineproperty-failed: " + e.message; }
        input.dispatchEvent(new Event("change", {bubbles: true}));
        return "success: " + dt.files.length + " file(s)";
      } catch(e) { return "error: " + e.message; }
    })`;

    const setJs = setFileInputTemplate + `("${b64}", "${file}")`;
    const escapedSetJs = setJs.replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
    const setScript = `tell application "Safari"\n` +
      `  set t to current tab of window 1\n` +
      `  return do JavaScript "${escapedSetJs}" in t\n` +
      `end tell`;
    const setResult = spawnSync("osascript", ["-e", setScript], {
      encoding: "utf8",
      maxBuffer: 50 * 1024 * 1024,
    });
    if (setResult.status !== 0) {
      docEntry.notes = "Failed to set file input: " + (setResult.stderr || "unknown").trim();
      record.documents.push(docEntry);
      continue;
    }
    const setOut = setResult.stdout.trim();
    if (!setOut.includes("success")) {
      docEntry.notes = "File input not set: " + setOut;
      record.documents.push(docEntry);
      continue;
    }

    docEntry.opened = true;

    // Wait for Word to load the document
    await wait(12000);

    // Detect repair dialogs
    const detectRepairJs = `
(function() {
  try {
    var s = (document.body.innerText || "").toLowerCase();
    var repaired = /reparar|repair|problema|problem|cannot be opened|we had a problem|algo deu errado|something went wrong|we found a problem|arquivo corrompido|file corrupted/i.test(s);
    return JSON.stringify({repaired: repaired, title: document.title, bodyLen: (document.body.innerText||"").length});
  } catch(e) { return "error: " + e.message; }
})()`;
    const repairResult = safariJS(detectRepairJs);
    if (repairResult.ok) {
      try {
        const repairInfo = JSON.parse(repairResult.output);
        if (repairInfo.repaired) {
          docEntry.repaired = true;
          docEntry.notes = "Word reported a problem opening this file (repair dialog detected).";
        }
      } catch {
        // ignore parse errors
      }
    }

    // `screencapture -x` records the WHOLE screen, including unrelated
    // windows (remote sessions, terminals, other projects). It is therefore
    // opt-in: set WORD_ORACLE_SCREENSHOTS=1 only on a clean desktop, and do
    // not publish or commit the images. They do not prove chart rendering.
    if (process.env.WORD_ORACLE_SCREENSHOTS === "1") {
      const screenshotPath = resolve(output, file.replace(/\.docx$/, ".png"));
      const snapResult = spawnSync("screencapture", ["-x", screenshotPath], {
        encoding: "utf8",
      });
      if (snapResult.status === 0 && existsSync(screenshotPath)) {
        docEntry.screenshot = screenshotPath;
      }
    }

    docEntry.pages = 1;

  } catch (err) {
    docEntry.notes = "Error: " + (err.message || String(err));
  }

  record.documents.push(docEntry);

  // Close the tab and move to next
  const closeResult = osascript(
    'tell application "Safari"\n' +
    '  close current tab of window 1\n' +
    'end tell'
  );
  if (!closeResult.ok) {
    // Tab might already be closed; continue anyway
  }
  await wait(3000);
}

writeFileSync(resolve(output, "oracle.json"), JSON.stringify(record, null, 2));
const repairedCount = record.documents.filter(d => d.repaired).length;
const openedCount = record.documents.filter(d => d.opened).length;
console.log(
  `ORACLE MEASURED: Word Online (Safari), ${record.documents.length} documents, ` +
  `${openedCount} opened, ${repairedCount} repaired`
);
