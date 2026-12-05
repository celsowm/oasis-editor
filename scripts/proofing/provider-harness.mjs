#!/usr/bin/env node
/**
 * PF-03 browser qualification: drive the production ESM bundle through the real
 * worker, real WASM artifact and the pinned VERO dictionary.
 *
 *   node scripts/proofing/provider-harness.mjs [--browsers=chromium,firefox,webkit]
 *                                              [--out=docs/proofing-benchmarks/pf03-browser.json]
 *                                              [--headed]
 *
 * Requires `npm run build:lib` to have produced dist/ and the dictionary
 * cache from `npm run proofing:dictionary`. No document text is ever placed on
 * the network; the harness fails if any request URL carries it.
 */
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import {
  DICTIONARY_CACHE_DIR,
  PKG_DIR,
  REPO_ROOT,
  WASM_ARTIFACT_NAME,
} from "./config.mjs";

const DOCUMENT_TEXT = "O autor apresentou a contestaçao.";

const options = parseArgs(process.argv.slice(2));
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".aff": "application/octet-stream",
  ".dic": "application/octet-stream",
  ".map": "application/json; charset=utf-8",
};

function parseArgs(argv) {
  const parsed = {
    browsers: ["chromium", "firefox", "webkit"],
    out: join(REPO_ROOT, "docs/proofing-benchmarks/pf03-browser.json"),
    headed: false,
  };
  for (const arg of argv) {
    if (arg === "--headed") parsed.headed = true;
    else if (arg.startsWith("--browsers=")) {
      parsed.browsers = arg
        .slice("--browsers=".length)
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--out="))
      parsed.out = resolve(arg.slice("--out=".length));
    else throw new Error(`unknown argument ${arg}`);
  }
  return parsed;
}

function startStaticServer(root) {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://127.0.0.1");
      let pathname = decodeURIComponent(url.pathname);
      if (pathname.endsWith("/")) pathname += "index.html";
      const candidate = resolve(root, `.${normalize(pathname)}`);
      if (candidate !== root && !candidate.startsWith(root + sep)) {
        response.writeHead(403).end("forbidden");
        return;
      }
      if (!existsSync(candidate)) {
        response.writeHead(404).end(`not found: ${pathname}`);
        return;
      }
      const body = await readFile(candidate);
      response.writeHead(200, {
        "Content-Type": MIME[extname(candidate)] ?? "application/octet-stream",
        "Content-Length": body.length,
        "Cache-Control": "no-store",
      });
      response.end(body);
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  });
  return new Promise((resolvePromise, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolvePromise({ server, origin: `http://127.0.0.1:${address.port}` });
    });
  });
}

async function runPhase(context, origin, phase) {
  const page = await context.newPage();
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    const location = message.location();
    consoleErrors.push({
      text: message.text(),
      url: location?.url ?? "",
    });
  });
  page.on("pageerror", (error) =>
    consoleErrors.push({ text: String(error), url: "" }),
  );
  try {
    await page.goto(
      `${origin}/tests/proofing/browser/provider.html?phase=${phase}`,
      { waitUntil: "load" },
    );
    await page.waitForFunction(() => window.__proofingProviderReady === true);
    const result = await page.evaluate(() =>
      window.__proofingProviderTest.run(),
    );
    return { consoleErrors, result };
  } finally {
    await page.close();
  }
}

function requestLeaksText(requests) {
  const leaks = [];
  for (const request of requests ?? []) {
    for (const haystack of [request.url, request.body ?? ""]) {
      let decoded = haystack;
      try {
        decoded = decodeURIComponent(haystack);
      } catch {
        // Leave the raw string; it cannot contain an encoded document string if it does not decode.
      }
      if (decoded.includes(DOCUMENT_TEXT) || decoded.includes("contestaçao")) {
        leaks.push(request.url);
      }
    }
  }
  return leaks;
}

async function runBrowser(browserName, origin) {
  const engine = { chromium, firefox, webkit }[browserName];
  if (!engine) throw new Error(`unknown browser ${browserName}`);
  const browser = await engine.launch({ headless: !options.headed });
  const context = await browser.newContext();
  try {
    const full = await runPhase(context, origin, "full");
    // A fresh context has an empty IndexedDB, so the missing-dictionary phase
    // cannot accidentally reuse a cached install.
    const missingContext = await browser.newContext();
    let missing;
    try {
      missing = await runPhase(missingContext, origin, "missing");
    } finally {
      await missingContext.close();
    }

    const failures = [];
    const fullResult = full.result;
    if (fullResult.first?.status !== "ok") {
      failures.push(`first check status ${JSON.stringify(fullResult.first)}`);
    }
    if (!fullResult.first?.issue?.suggestions?.includes("contestação")) {
      failures.push(
        `expected contestação suggestion: ${JSON.stringify(fullResult.first)}`,
      );
    }
    if (!fullResult.suggestions?.includes("contestação")) {
      failures.push(
        `suggest endpoint missed contestação: ${JSON.stringify(fullResult.suggestions)}`,
      );
    }
    if (fullResult.afterAdd?.issueCount !== 0) {
      failures.push(
        `after add-word expected no issues: ${JSON.stringify(fullResult.afterAdd)}`,
      );
    }
    if (!(fullResult.afterRemove?.issueCount > 0)) {
      failures.push(
        `after remove-word expected the typo to return: ${JSON.stringify(fullResult.afterRemove)}`,
      );
    }
    if (fullResult.warm?.status !== "ok") {
      failures.push(`warm check status ${JSON.stringify(fullResult.warm)}`);
    }
    if (fullResult.cacheFetchesAdded !== 0) {
      failures.push(
        `second provider performed ${fullResult.cacheFetchesAdded} dictionary fetch(es); IndexedDB cache was not reused`,
      );
    }
    if (!fullResult.providerStates?.includes("booting")) {
      failures.push("provider never reported the booting state");
    }
    if (!fullResult.providerStates?.includes("ready")) {
      failures.push("provider never reported the ready state");
    }
    if (missing.result?.unavailable?.status !== "unavailable") {
      failures.push(
        `missing dictionary must report unavailable: ${JSON.stringify(missing.result?.unavailable)}`,
      );
    }
    if ((missing.result?.unavailable?.issueCount ?? -1) !== 0) {
      failures.push(
        `missing dictionary must report zero issues: ${JSON.stringify(missing.result?.unavailable)}`,
      );
    }
    for (const leak of [
      ...requestLeaksText(fullResult.requests),
      ...requestLeaksText(missing.result?.requests),
    ]) {
      failures.push(`document text leaked into ${leak}`);
    }
    // The missing-dictionary phase intentionally fetches non-existent files;
    // browsers log a network resource error for those 404s. Anything else is a
    // real failure.
    const missingNoise = (entry) =>
      /Failed to load resource/.test(entry.text) &&
      /\.(aff|dic)(\?|$|$)/.test(entry.url) &&
      entry.url.includes("proofing-missing-dictionary");
    const consoleErrors = [
      ...full.consoleErrors,
      ...missing.consoleErrors.filter((entry) => !missingNoise(entry)),
    ].map((entry) => `${entry.url ? `${entry.url}: ` : ""}${entry.text}`);
    if (consoleErrors.length > 0) {
      failures.push(`console errors: ${consoleErrors.join(" | ")}`);
    }

    return {
      browser: browserName,
      version: browser.version(),
      consoleErrors,
      failures,
      pass: failures.length === 0,
      ...fullResult,
      missing: missing.result?.unavailable,
      missingConsoleErrors: missing.consoleErrors,
    };
  } finally {
    await context.close();
    await browser.close();
  }
}

async function main() {
  for (const required of [
    join(REPO_ROOT, "dist/oasis-editor.js"),
    join(PKG_DIR, WASM_ARTIFACT_NAME + ".js"),
    join(PKG_DIR, WASM_ARTIFACT_NAME + ".js").replace(/\.js$/, "_bg.wasm"),
    join(DICTIONARY_CACHE_DIR, "pt-BR", "pt_BR.aff"),
    join(DICTIONARY_CACHE_DIR, "pt-BR", "pt_BR.dic"),
  ]) {
    if (!existsSync(required)) {
      throw new Error(
        `missing ${required}; run npm run build:lib and npm run proofing:dictionary`,
      );
    }
  }

  const { server, origin } = await startStaticServer(REPO_ROOT);
  try {
    const results = [];
    for (const browserName of options.browsers) {
      console.log(`== ${browserName}`);
      const result = await runBrowser(browserName, origin);
      results.push(result);
      console.log(
        `${result.pass ? "PASS" : "FAIL"} ${browserName}: cold=${result.coldCheckMs?.toFixed(0)}ms ` +
          `warm=${result.warmCheckMs?.toFixed(0)}ms cacheFetches=${result.cacheFetchesAdded}`,
      );
      for (const failure of result.failures) console.error(`  - ${failure}`);
    }
    const report = {
      generated: new Date().toISOString(),
      note: "PF-03 provider qualification against the production ESM bundle; document text never leaves the page.",
      results,
    };
    await mkdir(dirname(options.out), { recursive: true });
    await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`wrote ${options.out}`);
    if (results.some((result) => !result.pass)) process.exitCode = 1;
  } finally {
    server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
