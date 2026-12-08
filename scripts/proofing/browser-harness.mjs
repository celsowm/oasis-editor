#!/usr/bin/env node
/**
 * PF-01 browser qualification: real module workers, real release WASM, real VERO
 * pt-BR dictionary, three browser engines.
 *
 *   node scripts/proofing/browser-harness.mjs [--browsers=chromium,firefox,webkit]
 *                                             [--out=test-results/proofing/pf01-browser.json]
 *                                             [--headed] [--no-build] [--skip-multi]
 *
 * The static server serves the repository root with COOP/COEP so optional
 * cross-origin-isolated memory measurement is available where the browser
 * supports it. Nothing about document text is ever placed in a request.
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { chromium, firefox, webkit } from "playwright";
import {
  BROWSER_BUDGETS,
  DICTIONARY_CACHE_DIR,
  PKG_DIR,
  REPO_ROOT,
  WASM_ARTIFACT_NAME,
} from "./config.mjs";
import { verifyCase } from "./fixture-checks.mjs";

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
    out: join(REPO_ROOT, "test-results/proofing/pf01-browser.json"),
    headed: false,
    build: true,
    multi: true,
  };
  for (const arg of argv) {
    if (arg === "--headed") parsed.headed = true;
    else if (arg === "--no-build") parsed.build = false;
    else if (arg === "--skip-multi") parsed.multi = false;
    else if (arg.startsWith("--browsers=")) {
      parsed.browsers = arg
        .slice("--browsers=".length)
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean);
    } else if (arg.startsWith("--out=")) parsed.out = resolve(arg.slice("--out=".length));
    else throw new Error(`unknown argument ${arg}`);
  }
  return parsed;
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, stdio: "inherit", encoding: "utf8" });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed with ${result.status}`);
  }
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
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "same-origin",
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
      resolvePromise({
        server,
        origin: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

function budgetFailures(browserName, result) {
  const failures = [];
  const budgets = BROWSER_BUDGETS;
  const cold = result.single.timings.readyMs;
  const warm =
    result.multiEditor?.warmInitMs ?? result.single.timings.totalReadyMs;
  const checkP95 = Math.max(
    result.single.latency.short.p95Ms,
    result.single.latency.long.p95Ms,
  );
  const suggestP95 = result.single.latency.suggestion?.p95Ms ?? null;
  const memoryPerWorker = result.single.memory.wasmMemoryBytes;
  const multiMemory = result.multiEditor?.totalWasmMemoryBytes ?? memoryPerWorker;

  const checks = [
    ["cold-init", cold, budgets.coldInitMs, "ms"],
    ["warm-init", warm, budgets.warmInitMs, "ms"],
    ["check-p95", checkP95, budgets.checkP95Ms, "ms"],
    ["wasm-memory-per-worker", memoryPerWorker, budgets.wasmMemoryBytesPerWorker, "bytes"],
    ["multi-editor-wasm-memory", multiMemory, budgets.multiEditorWasmMemoryBytes, "bytes"],
  ];
  if (typeof suggestP95 === "number") {
    checks.push(["suggest-p95", suggestP95, budgets.suggestP95Ms, "ms"]);
  }
  for (const [name, value, limit, unit] of checks) {
    if (value > limit) {
      failures.push(
        `${browserName}: ${name} ${Math.round(value)}${unit} exceeds ${limit}${unit}`,
      );
    }
  }
  return failures;
}

async function inspectBrowser(browserName, origin, fixtures) {
  const launcher = { chromium, firefox, webkit }[browserName];
  if (!launcher) throw new Error(`unsupported browser ${browserName}`);
  const browser = await launcher.launch({
    headless: !options.headed,
    args: browserName === "chromium" ? ["--enable-precise-memory-info"] : [],
  });
  const context = await browser.newContext();
  const requests = [];
  context.on("request", (request) => {
    requests.push({ url: request.url(), postData: request.postData() ?? null });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(240_000);
  const consoleErrors = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });
  page.on("pageerror", (error) => consoleErrors.push(String(error)));

  try {
    await page.goto(`${origin}/tests/proofing/browser/index.html`, {
      waitUntil: "load",
    });
    await page.waitForFunction(() => window.__proofingHarnessReady === true);
    const result = await page.evaluate(
      ({ dictionaryBase, editors }) =>
        window.runProofingHarness({ dictionaryBase, editors }),
      {
        dictionaryBase: "/rust/proofing/.cache/dictionaries/pt-BR/",
        editors: options.multi ? 4 : 1,
      },
    );

    const failures = [];
    if (result.mainThreadWasmCalls !== 0) {
      failures.push(`main thread compiled WASM ${result.mainThreadWasmCalls} time(s)`);
    }
    if (result.single.apiVersion?.apiVersion !== 1) {
      failures.push(`apiVersion ${JSON.stringify(result.single.apiVersion)} != 1`);
    }
    if (!result.single.engineInfo?.engines?.craftProof) {
      failures.push("engineInfo lacks craftProof");
    }
    if (result.single.statusBefore.installed !== false) {
      failures.push("dictionary reported installed before load_dictionary");
    }
    if (result.single.unavailable.status !== "unavailable") {
      failures.push(
        `missing dictionary must report unavailable, got ${result.single.unavailable.status}`,
      );
    }
    if ((result.single.unavailable.issues ?? []).length !== 0) {
      failures.push("missing dictionary reported issues");
    }
    if (result.single.loaded.installed !== true || !result.single.loaded.generation) {
      failures.push(`load_dictionary failed: ${JSON.stringify(result.single.loaded)}`);
    }
    if (
      result.single.statusAfter.installed !== true ||
      result.single.statusAfter.generation !== result.single.loaded.generation
    ) {
      failures.push(
        `readiness not confirmed: ${JSON.stringify(result.single.statusAfter)}`,
      );
    }
    if (result.single.statusFinal.installed !== true) {
      failures.push("dictionary unavailable after warm checks");
    }
    if (!(result.single.suggestions ?? []).includes("contestação")) {
      failures.push(
        `suggestion for contestaçao misses contestação: ${JSON.stringify(result.single.suggestions)}`,
      );
    }

    const byName = new Map(fixtures.cases.map((testCase) => [testCase.name, testCase]));
    for (const fixtureResponse of result.single.fixtureResponses) {
      const testCase = byName.get(fixtureResponse.name);
      if (!testCase) {
        failures.push(`unexpected fixture ${fixtureResponse.name}`);
        continue;
      }
      try {
        verifyCase(testCase, fixtureResponse.response);
      } catch (error) {
        failures.push(error.message);
      }
    }

    for (const worker of result.multiEditor.workers) {
      if (!worker.ok || worker.installed !== true) {
        failures.push(`multi-editor worker failed: ${JSON.stringify(worker)}`);
      }
    }

    // Document text must never appear in a network request URL or body.
    const documentTexts = fixtures.cases
      .map((testCase) => testCase.request.text)
      .filter((text) => text.length >= 8);
    for (const request of requests) {
      for (const text of documentTexts) {
        if (request.url.includes(encodeURIComponent(text)) || request.url.includes(text)) {
          failures.push(`document text leaked into request URL ${request.url}`);
        }
        if (request.postData && request.postData.includes(text)) {
          failures.push(`document text leaked into request body for ${request.url}`);
        }
      }
    }

    const budgets = budgetFailures(browserName, result);
    return {
      browser: browserName,
      version: browser.version(),
      userAgent: result.userAgent,
      hardwareConcurrency: result.hardwareConcurrency,
      crossOriginIsolated: result.crossOriginIsolated,
      crossOriginIsolatedMemory: result.crossOriginIsolatedMemory,
      jsHeap: result.memory,
      mainThreadWasmCalls: result.mainThreadWasmCalls,
      uiMaxGapMs: result.uiMaxGapMs,
      requestCount: requests.length,
      requests: requests.map((request) => ({
        url: request.url,
        hasBody: request.postData !== null,
      })),
      consoleErrors,
      single: result.single,
      multiEditor: result.multiEditor,
      budgetFailures: budgets,
      failures,
      pass: failures.length === 0 && budgets.length === 0 && consoleErrors.length === 0,
    };
  } finally {
    await context.close();
    await browser.close();
  }
}

async function main() {
  const affPath = join(DICTIONARY_CACHE_DIR, "pt-BR", "pt_BR.aff");
  const dicPath = join(DICTIONARY_CACHE_DIR, "pt-BR", "pt_BR.dic");
  if (!existsSync(affPath) || !existsSync(dicPath)) {
    throw new Error(
      `dictionary cache missing at ${DICTIONARY_CACHE_DIR}/pt-BR; run npm run proofing:dictionary first`,
    );
  }
  if (options.build) {
    console.log("== wasm release build");
    run(process.execPath, [join(REPO_ROOT, "scripts/proofing/build-wasm.mjs")], REPO_ROOT);
  } else if (!existsSync(join(PKG_DIR, `${WASM_ARTIFACT_NAME}.js`))) {
    throw new Error(`build artifacts missing in ${PKG_DIR}; run npm run proofing:wasm:build`);
  }

  const fixturesPath = join(REPO_ROOT, "tests/proofing/fixtures/pf01-cases.json");
  const fixturesBytes = await readFile(fixturesPath);
  const fixtures = JSON.parse(fixturesBytes.toString("utf8"));
  const buildInfo = JSON.parse(
    await readFile(join(PKG_DIR, "build-info.json"), "utf8"),
  );

  const { server, origin } = await startStaticServer(REPO_ROOT);
  const browsers = {};
  const failures = [];
  try {
    for (const browserName of options.browsers) {
      console.log(`== ${browserName}`);
      try {
        const result = await inspectBrowser(browserName, origin, fixtures);
        browsers[browserName] = result;
        if (!result.pass) {
          failures.push(...result.failures, ...result.budgetFailures);
        }
        console.log(
          `  ${result.pass ? "pass" : "FAIL"} cold=${Math.round(result.single.timings.readyMs)}ms ` +
            `warm=${Math.round(result.multiEditor?.warmInitMs ?? result.single.timings.totalReadyMs)}ms ` +
            `checkP95=${Math.round(Math.max(result.single.latency.short.p95Ms, result.single.latency.long.p95Ms))}ms ` +
            `suggestP95=${Math.round(result.single.latency.suggestion?.p95Ms ?? 0)}ms ` +
            `wasmMem=${result.single.memory.wasmMemoryBytes} multi=${result.multiEditor.totalWasmMemoryBytes}`,
        );
        for (const failure of [...result.failures, ...result.budgetFailures]) {
          console.error(`  FAIL ${failure}`);
        }
      } catch (error) {
        failures.push(`${browserName}: ${error.stack ?? error.message}`);
        browsers[browserName] = { pass: false, error: String(error.stack ?? error) };
        console.error(`  FAIL ${error.stack ?? error.message}`);
      }
    }
  } finally {
    server.close();
  }

  const report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    environment: {
      platform: process.platform,
      arch: process.arch,
      node: process.version,
      build: buildInfo,
      fixtureSha256: sha256(fixturesBytes),
      dictionary: {
        affBytes: (await readFile(affPath)).length,
        affSha256: sha256(await readFile(affPath)),
        dicBytes: (await readFile(dicPath)).length,
        dicSha256: sha256(await readFile(dicPath)),
      },
    },
    budgets: BROWSER_BUDGETS,
    browsers,
    failures,
    pass: failures.length === 0,
  };
  await mkdir(dirname(options.out), { recursive: true });
  await writeFile(options.out, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`wrote ${options.out}`);
  if (!report.pass) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`proofing browser harness failed: ${error.stack ?? error.message}`);
  process.exitCode = 1;
});
