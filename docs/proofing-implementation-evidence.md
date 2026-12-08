# Proofing implementation evidence

This document records what was actually executed for the proofing work, the exact
environment, and the raw results. It does not restate proposed behaviour.

- **Plan:** [proofing-wasm-implementation-plan.md](proofing-wasm-implementation-plan.md) (revision `4a71bb14`, 2026-12-05).
- **ADR:** [proofing-adr.md](proofing-adr.md).
- **Provenance:** [proofing-dictionary-provenance.md](proofing-dictionary-provenance.md).

## Environment (PF-00/PF-01 runs)

| Field | Value |
| --- | --- |
| Host | macOS 27.0.1 (build 26A434), Apple M5, 24 GB |
| Node / npm | `26.11.1` / `11.20.0` |
| Rust (pinned) | `rustc 1.95.0 (59807616e 2026-04-14)` |
| Target | `wasm32-unknown-unknown` |
| wasm-bindgen CLI | `0.2.130` |
| craft-libs | `ad10c35ae545f0fb816364381a1a8154012b2359` |
| VERO `pt_BR` | LibreOffice dictionaries `79195b017e6d70151337856c59e7d13d311d6630`, VERO 3.2 |

---

## PF-00 — inventory, licensing, structural ADR

### Baseline and path audit

Baseline HEAD at the start of PF-00: `4a71bb14` ("Refine WASM proofing plan after
independent technical review").

Every existing source path named by the plan's integration map was checked on
disk. All exist except the plan's former `src/core/model.js` reference, which the
revised plan now states as `src/core/model.ts`. Verified paths include:

`src/core/model/types/styles.ts`, `src/core/textStyle/`, `src/import/docx/runStyle.ts`,
`src/export/docx/text/runPropertiesXml.ts`, `src/app/controllers/useEditorTextInput.ts`,
`src/core/commands/history.ts`, `src/app/controllers/useEditorHistoryActions.ts`,
`src/ui/canvas/CanvasLayoutSnapshot.ts`, `src/ui/canvas/canvasSnapshotTypes.ts`,
`src/ui/canvas/CanvasSelectionGeometry.ts`, `src/ui/canvas/canvasPageRenderer.ts`,
`src/ui/canvas/canvasParagraphPainter.ts`, `src/ui/components/ContextMenu/ContextMenu.tsx`,
`src/ui/components/ReviewingPane.tsx`, `src/ui/components/ReviewCommentsPanel.tsx`,
`src/app/client/OasisEditorClient.ts`, `docs/client-api.md`,
`src/core/commands/publicCommandTypes.ts`, `src/plugins/internal/essentialsCommandGroups/`,
`docs/plugin-api.md`, `src/import/docx/importDocxInWorker.ts`,
`src/import/docx/importDocxWorker.ts`, `src/ui/textMeasurement/hyphenation.ts`,
`src/core/commands/hyphenation.ts`.

`hideSpellingErrors`, `hideGrammaticalErrors` and `proofState` have no authoring
support in the current source (grep over `src/`), matching the revised plan; their
preservation behaviour still needs PF-08/PF-09 fixtures.

### Legacy script consumers

Searched the tracked tree (excluding `node_modules`, `package-lock.json`) for
`wasm:build`, `dev:rust` and `build:all`:

```
$ grep -rn "wasm:build\|dev:rust\|build:all" --include=*.md --include=*.json \
    --include=*.yml --include=*.yaml --include=*.mjs --include=*.js . \
    | grep -v node_modules | grep -v package-lock
```

Result: only `package.json` and the plan document. No workflow, README, script,
sample host or site entry consumes them. They were removed in this slice.

### Toolchain

```
$ rustup toolchain install 1.95.0 --profile minimal --target wasm32-unknown-unknown
  1.95.0-aarch64-apple-darwin installed - rustc 1.95.0 (59807616e 2026-04-14)

$ wasm-bindgen --version
wasm-bindgen 0.2.130
```

The wasm-bindgen CLI is the matching `0.2.130` release; `proofing:wasm:build`
refuses any other rustc/wasm-bindgen version unless the documented override
variables are set.

### Dictionary pin and fetch

```
$ npm run proofing:dictionary
  fetched  pt_BR.aff (979792 bytes, sha256 21d8ad2a769a60e17e2b5ea4ef11d4d593a58b9e2a82d642ef82d6a4c5523865)
  fetched  pt_BR.dic (4477695 bytes, sha256 a38bfb26b68ece2834e79fe83e48d5792652970ace12db89d1b9674bf9933183)
  fetched  README_pt_BR.txt (16348 bytes, sha256 9974ce691fdc1fe731717d7a2dc668244405fdc2bf9bf3367eb9b29e85177c88)
  fetched  README_en.txt (1461 bytes, sha256 bb064f3db7ba5f5536da7d079773f692c5f928822e8aebc3d78259ff6cceb9e5)
  fetched  package-description.txt (345 bytes, sha256 6a5222e27772752bae7c5508414cd1a0ef10abb2e5362ebaae35fede37c0db4a)
  fetched  description.xml (1030 bytes, sha256 5b8a783cb5d6db9ad7c2a88de9bacde8f264fdbf8c9233f32f3c094f02eb37d5)
  valid    SET UTF-8, 312368 declared entries
```

A second run reported every file as cached with the same sizes; no network write
occurs when a verified file is present. The cache lives in
`rust/proofing/.cache/dictionaries/pt-BR/` and is gitignored.

### PF-00 gate results

| Check | Result |
| --- | --- |
| `npm run typecheck` | pass |
| `node --check` on every `scripts/proofing/*.mjs` | pass |
| Obsolete script references remaining | none |
| Dictionary hashes/sizes | match the manifest |
| Redistribution approval | **pending** (documented blocker) |

PF-00 acceptance criteria from plan §16 are resolved in
[proofing-adr.md](proofing-adr.md#pf-00-acceptance-checklist).

---

## PF-01 — Rust/WASM pt-BR proof of concept

**Engine commit:** `32eafbb46b12e477c7f20c0d2e778906f5642656` (crate, fixtures,
CI and initial harness). **Evidence commit:** the commit containing this document
and `proofing-benchmarks/pf01-browser.json`; the report was regenerated after the
failed-install browser scenario and the warm-start measurement were added. All
runs used the pinned toolchain and a clean rebuild.

**Status: GO for the isolated engine.** Real Portuguese spelling, suggestions
and conservative grammar run locally in dedicated module workers in Chromium,
Firefox and WebKit with the pinned VERO data. The engine remains unintegrated
into the editor; PF-02 and later slices are still required.

### Implementation surface

The standalone crate is `rust/proofing/` (own `Cargo.toml`, `Cargo.lock`,
`rust-toolchain.toml` and `README.md`). It is a thin JSON-in/JSON-out
`wasm-bindgen` adapter over `craft-proof`; no Oasis document model, layout,
selection, history or OOXML code is present.

| File | Purpose |
| --- | --- |
| `src/lib.rs` | wasm-bindgen exports; panic hook; no business logic. |
| `src/engine.rs` | validation, full-span partition, locale dispatch, checking, suggestions, user words, generations. |
| `src/locale.rs` | closed allowlist: `pt-BR`, `en-US`, `en-GB`; unknown tags never reach `ProofLang::from_tag(None)`. |
| `src/utf16.rs` | UTF-16 half-open ↔ UTF-8 byte boundary map; rejects surrogate halves and non-boundaries. |
| `src/bin/native_probe.rs` | native differential runner over the shared fixtures. |
| `tests/dictionary.rs` | dictionary-backed native fixtures. |
| `../../tests/proofing/fixtures/pf01-cases.json` | 14 shared Node/native/browser cases. |
| `../../tests/proofing/browser/` | page and module worker used by the browser harness. |

Exports: `api_version`, `engine_info`, `load_dictionary`, `dictionary_status`,
`check_paragraph`, `suggest`, `add_word`, `remove_word`, `ignore_word`,
`reset_session`, `init_panic_hook`. Payload errors return
`{"ok":false,"error":{"code","message"}}`; they do not trap.

Contract highlights:

- Non-empty text requires a sorted, contiguous, non-overlapping UTF-16 partition
  covering 100% of the text. Gaps, overlaps, empty spans, out-of-bounds spans and
  surrogate splits return `invalid_spans`.
- Adjacent spans of the same language and state are merged into one logical
  segment, so a word split between two formatting runs remains one word. Issues
  crossing a checked/skipped or checked/unsupported boundary are dropped.
- Skip regions (`w:noProof` projection) and unsupported locales are reported as
  `skipped`/`unavailable` with a reason; they are never reported as checked.
- `pt-BR` requires an explicit `load_dictionary` and a matching generation.
  A missing dictionary produces `status: unavailable`, zero issues and no
  false all-clear. `en-US`/`en-GB` use the crate fallback and are marked
  unqualified.
- Grammar-only requests filter spelling issues; the native and WASM fixtures
  assert that only grammar kinds appear.
- Suggestions are explicit. `check_paragraph` returns suggestions only when the
  request sets `"suggestions":true`; `suggest` is the bounded on-demand path
  (maximum six). This keeps ordinary checking independent of suggestion cost.

### Build and reproducibility

Build command (`CRAFT_I18N_DIR` and `CRAFT_I18N_REQUIRED` unset):

```
$ npm run proofing:wasm:build
Rust:          rustc 1.95.0 (59807616e 2026-04-14)
wasm-bindgen:  wasm-bindgen 0.2.130

WASM: 1580263 bytes (785176 gzip)
JS:   13789 bytes
SHA:  d399369745dc85fdd1ca241cf7a8f44a1879d61ffa336f9512ce6b73f1dd83e9
```

The compiled module imports only four wasm-bindgen glue functions
(`__wbg_error`, `__wbg_stack`, `__wbg_new` and `__wbindgen_init_externref_table`).
It has no WASI, filesystem, network, clock, randomness or threading imports. A
unit test decodes both BOM-prefixed UTF-8 and a declared ISO-8859-1 dictionary.

Artifacts (gitignored) are `rust/proofing/pkg/oasis_proofing_wasm.js`,
`.d.ts`, `_bg.wasm` and `build-info.json`. Two consecutive builds and a
`cargo clean` rebuild all produced the same WASM SHA-256. Generated artifacts are
not committed; consumers are not required to install Rust.

`Cargo.lock` pins 35 packages (including the local crate) and craft-libs
`ad10c35ae545f0fb816364381a1a8154012b2359`. The crate is built without
`CRAFT_I18N_DIR`, so no craft-i18n checkout or embedded SCOWL data participates.

### Node contract and native/WASM differential

```
$ npm run proofing:wasm:test
== cargo test (native)            19 passed
== wasm build                     SHA-256 d3993697…
== Node wasm contract
  unavailable path: ok (status=unavailable, 0 issues)
  loading pinned pt-BR dictionary
  fixtures: 14 ok
== native/WASM differential
  differential: 14 case(s) identical
```

The Node run instantiates the exact `--target web` artifact through
`init({ module_or_path: bytes })`. Native and WASM responses are compared on
status, issue range/kind/language/message/suggestions, coverage and dictionary
generation; typed error responses compare on error code.

Fixture SHA-256:
`489927fc0780aab1265eebbdca4cd4491cc05335b23764c0a1d8506512e6ce9f`.
Cases cover empty text, missing cedilla/accent with suggestions, correct legal
vocabulary, hyphenated compounds, `w:noProof` partial coverage, `pt-PT`
unavailability, emoji offsets, a word split by formatting, grammar-only mode,
mixed enabled features, and rejected gap/surrogate partitions.

### Browser qualification

```
$ npm run proofing:dictionary
$ npm run proofing:wasm:browser
== chromium   pass
== firefox    pass
== webkit     pass
```

Raw report: [proofing-benchmarks/pf01-browser.json](proofing-benchmarks/pf01-browser.json).
Environment: macOS 27.0.1, Apple M5, 24 GB; Node 26.11.1; Playwright 1.63.0;
Chromium 153.0.8010.12, Firefox 155.0, WebKit 26.6 (Playwright builds). WebKit
here is the macOS Playwright build, not Safari desktop; Linux headless WebKit in
CI is not evidence of Safari parity.

| Metric | Chromium | Firefox | WebKit | POC budget |
| --- | ---: | ---: | ---: | ---: |
| Cold engine + dictionary ready | 228 ms | 242 ms | 186 ms | 3,000 ms |
| Warm second-editor start | 164 ms | 233 ms | 183 ms | 2,000 ms |
| Dictionary install | 204 ms | 220 ms | 169 ms | — |
| Short check p95 (21 UTF-16) | 0.02 ms | 0.04 ms | 0.04 ms | 25 ms |
| Long check p95 (1,730 UTF-16) | 0.30 ms | 0.34 ms | 0.44 ms | 25 ms |
| Suggestion p95 (6 results) | 29.4 ms | 33.1 ms | 24.7 ms | 150 ms |
| Main-thread longest frame gap | 17.6 ms | 17.6 ms | 18.5 ms | measured |
| WASM linear memory per worker | 54,984,704 B | 54,984,704 B | 54,984,704 B | 134,217,728 B |
| 4-editor WASM linear memory | 219,938,816 B | 219,938,816 B | 219,938,816 B | 536,870,912 B |

Cold time includes WASM fetch/compile, 5.5 MB dictionary fetch and in-memory
install. Warm start measures opening a second editor while the first worker
stays alive and warm: 164 ms (Chromium), 233 ms (Firefox) and 183 ms (WebKit).
Four simultaneous workers remain a memory/isolation stress check; their timings
are no longer used as the warm budget, because timing four concurrent cold
installs measured CI CPU contention rather than warm startup. The main thread
kept a 60 Hz tick while workers installed and checked; the longest frame gap was
17.6 ms (Chromium), 17.6 ms (Firefox) and 18.5 ms (WebKit). These are POC
budgets, not production targets; they must be rebaselined with the real editor
controller, UI and larger documents.

Each browser run asserted:

- exactly one WASM instance per worker and one worker per editor scenario;
- `mainThreadWasmCalls == 0` (the harness page never imports or instantiates WASM);
- no fixture text appeared in any request URL or request body (22–28 static
  asset requests per run; document text only crossed `postMessage`);
- no worker trap: worker errors would reject the scenario, and console error
  count was zero in all three engines;
- dictionary readiness was false before install, true after install, and the
  generation matched at the final status check;
- an invalid dictionary payload returned `dictionary_decode_error`, left
  `installed:false`, and the next check stayed `unavailable` with zero issues in
  all three engines;
- all 14 fixtures passed in each browser and the suggestion list included
  `contestação`;
- four concurrent workers each installed the dictionary and returned one issue
  for `A saude é um direito.`

### PF-01 gate results

| Plan requirement | Result |
| --- | --- |
| Minimal build without `CRAFT_I18N_DIR` | pass |
| Explicit dictionary installation and generation readiness | pass |
| Full-span/noProof/Unicode boundary fixtures | pass (native, Node/WASM, browser) |
| Real browser worker with pinned VERO in Chromium/Firefox/WebKit | pass |
| Native/WASM differential | 14/14 identical |
| Per-worker and multi-editor memory | 52.4 MiB per worker; 209.8 MiB for 4 editors |
| Reproducible build | identical SHA-256 after two builds and a clean rebuild |
| License strategy | VERO redistribution **not approved**; local gitignored cache only |
| Measured budgets | pass under the documented POC budgets |

### Decision and open conditions

**Go** for `craft-proof` as the isolated proofing engine: the engine works in all
three browser engines with the real Brazilian Portuguese dictionary, the wrapper
is reproducible, and the native/WASM results are identical.

This is not approval to ship dictionaries or editor UI:

1. VERO redistribution remains unapproved. Shipping requires an explicit legal
   decision or a different licensed dictionary distribution.
2. English uses the crate fallback and is unqualified; production English needs
   its own data and benchmark decision.
3. PF-01 budgets are POC-scale. PF-04/PF-06 must re-measure with the editor
   controller, UI, incremental invalidation and large documents.
4. The worker provider, issue store and editor controller integration remain in
   PF-03–PF-04; PF-02 supplies the typed contract and snapshot adapter.
5. The CI job `.github/workflows/proofing-wasm.yml` runs format, clippy, native
   tests, the locked release build, the Node differential and three-browser
   qualification. It downloads (never commits) and hash-verifies the pinned
   dictionary on each run.

---

## PF-02 — Typed contracts and offset/snapshot adapter

**Status: complete (pure TypeScript; no UI or worker wiring).**

The integration seam lives in `src/core/proofing/` and imports neither Solid,
DOM, the worker provider nor WASM. It mirrors the Rust JSON boundary from
`rust/proofing/src/engine.rs` and independently re-validates both directions.

| File | Purpose |
| --- | --- |
| `contracts.ts` | Protocol `1`, request/response types, typed errors, 100,000-byte and six-suggestion caps, locale allowlist. |
| `locale.ts` | BCP-47 canonicalization (`pt-br`/`PT_BR` → `pt-BR`), allowlist classification and qualified/unqualified flags. |
| `projection.ts` | Editor paragraph adapter: run kinds, tracked deletions, direct `w:noProof`/hidden formatting, injectable effective-style resolver. |
| `request.ts` | Full-partition construction, UTF-16 boundary checks, language fallback, offset-preserving masking and independent request validation. |
| `response.ts` | Response parsing and independent validation of coverage, issue ranges, languages, status, generation and suggestion bounds. |
| `index.ts` | Public surface for PF-03/PF-04. |

Contract decisions:

- Transport ranges remain half-open UTF-16. Run boundaries inside a surrogate
  pair are rejected unless the adjacent runs merge first (same language and skip
  state); a word or emoji split by formatting therefore stays intact.
- Every non-empty paragraph is sent as a sorted, contiguous partition from `0` to
  `text.length`. Empty text requires an empty span list.
- Adjacent runs merge only when their canonical language and skip state match.
  `pt-BR` / `pt-br` formatting runs merge; a `w:noProof` or language change keeps
  the boundary.
- Objects, tracked deletions, field instructions and hidden text are replaced by
  one U+FFFC per UTF-16 unit. Offsets never move, and non-prose bytes are not
  sent as checkable text.
- A checked run without an explicit language uses the paragraph's explicit
  document fallback. Without a fallback the adapter fails with
  `missing_language`; it never silently calls the upstream `from_tag(None)`.
- Structurally valid but unsupported tags (`pt-PT`, `fr-FR`) pass through
  canonically so the engine can report `unavailable`; malformed tags fail with
  `invalid_language`.
- The JS response validator rejects out-of-bounds or surrogate-splitting issues,
  issues in skipped/unavailable coverage, language mismatches, non-canonical
  tags, checked or qualified claims for unqualified locales, more than six
  suggestions, coverage gaps, stale generations and a status that does not match
  the reported coverage.

Pure verification (no browser or Rust required):

```
$ npx vitest run tests/vitest/__tests__/core/proofing
 Test Files  2 passed (2)
      Tests  36 passed (36)
```

Coverage includes mixed formatting runs, a word split across runs, `noProof`
boundaries, `pt-PT` unavailability, fallback resolution, object/deletion/field/
hidden masking with stable offsets, emoji and lone-surrogate boundaries, the
UTF-8 cap, malformed partitions, stale generations, skipped-region issues and
suggestion bounds.

Gate results: `npm run typecheck`, `npm run lint`, the focused PF-02 suites and
the full non-UI `npm test` pass. No UI files, worker protocol or WASM artifacts
changed in this milestone.

---

## PF-03 — Worker provider, dictionary manager and storage

**Status: complete (no UI, no controller wiring).**

### What was added

| File | Purpose |
| --- | --- |
| `src/core/proofing/worker-protocol.ts` | Typed request/response envelope, boot config, worker-like interface, runtime guards. |
| `src/core/proofing/worker-handler.ts` | Engine-facing dispatcher; re-validates every message before calling WASM. |
| `src/core/proofing/proofing-worker.ts` | Module worker entry: fetches the WASM binary, initialises wasm-bindgen, owns one instance. |
| `src/core/proofing/worker-factory.ts` | `createModuleProofingWorker()` (ESM/Vite) and `createUrlProofingWorker()` (UMD/self-hosted URLs). |
| `src/core/proofing/provider.ts` | Lazy provider: boot, request/timeout/abort, crash recovery, generation tracking, status subscription, disposal. |
| `src/core/proofing/create-provider.ts` | One-call setup for hosts (worker factory + pinned or explicit manifest). |
| `src/core/proofing/dictionary-manifest.ts` | Manifest schema validation (canonical locales, URL, size/SHA-256, license block). |
| `src/core/proofing/dictionary-preset.ts` | Pinned VERO pt-BR manifest metadata (hashes only; no redistributed bytes). |
| `src/core/proofing/dictionary-manager.ts` | Verified download, IndexedDB/memory cache, install + readiness confirmation, cooldown/backoff, per-file retry. |
| `src/core/proofing/dictionary-idb-store.ts` | Lazily opened IndexedDB store with in-memory fallback path. |
| `src/core/proofing/dictionary-store.ts` | Store interface and in-memory/fallback implementations. |
| `src/core/proofing/engine-responses.ts` | Typed parsers for every engine response; protocol and context checks. |
| `src/index.ts` | Exports the `Proofing` namespace (no import-time side effects). |

### Behaviour verified by unit tests (`tests/vitest/__tests__/core/proofing/`)

- Lazy start: no Worker, IndexedDB or fetch until the first `check`/`suggest`.
- Boot → dictionary status → verified install → confirmed readiness → check, with
  the engine-reported generation echoed into the request.
- Cache hit skips the network; corrupt cache entry is deleted and re-downloaded;
  install is committed to the cache only after engine confirmation.
- Frozen failure modes: 404 (no retry), 500 (per-file retry), hash/size mismatch
  (no retry), unconfirmed readiness (no cache write), unsupported locale,
  post-error cooldown and `forceRetry`.
- Timeout terminates and recreates the worker once; a stale generation is
  rejected; a crash triggers recreation on the next call; abort before send
  never boots the worker; disposal rejects pending work.
- Suggestion, word add/ignore/remove and session reset propagate the generation,
  so a subsequent check uses the new one.
- Worker-handler validation: malformed spans never reach the engine, non-boot
  messages before boot are rejected, and engine exceptions become typed errors.

Test counts: proofing suites 73 tests across 6 files; full non-UI suite
3154 passed, 4 skipped (import-graph check clean; `npm run build` passes; the
library emits `dist/assets/proofing-worker-*.js`).

### Not done in PF-03 (by design)

- No editor integration, issue store, annotations, UI, or server round trip.
- No redistributed VERO bytes; hosts supply `dictionaryBaseUrl` and serve files
  they are licensed to serve. Redistribution approval is still pending.
- The UMD build needs `createUrlProofingWorker`; `import.meta.url` is empty in
  `umd` output (same limitation as the existing DOCX importer worker), so the
  default factory is ESM/Vite-only. No runtime path pretends otherwise.
- Browser qualification of the production provider path **is** recorded in
  `docs/proofing-benchmarks/pf03-browser.json` (2026-12-05, three engines).

### Browser qualification (`npm run proofing:provider:browser`)

`scripts/proofing/provider-harness.mjs` serves the repo root, loads the real
ESM bundle (`dist/oasis-editor.js`), and drives the public `Proofing`
namespace against the release WASM artifact and the pinned VERO files. Each
browser runs two scenarios:

- **full** — cold check (issue reported with six suggestions for
  `contestaçao`), warm check, `suggest`, `addWord`/`removeWord` generation
  bump, disposal, then a second provider on the same origin to prove the
  IndexedDB cache is reused (zero dictionary fetches).
- **missing** — fresh browser context with no IndexedDB and a non-existent
  dictionary host: the provider degrades to `unavailable` with zero issues and
  no throw.

| Browser | Version | Cold check | Warm check | Cache fetches (warm provider) | Missing dict |
| --- | --- | --- | --- | --- | --- |
| Chromium | 153.0.8010.12 | 290 ms | 267 ms | 0 | unavailable, 0 issues |
| Firefox | 155.0 | 306 ms | 305 ms | 0 | unavailable, 0 issues |
| WebKit | 26.6 | 242 ms | 224 ms | 0 | unavailable, 0 issues |

No request carried document text; the harness scans every URL and body for the
fixture string. IndexedDB itself was not instrumented — cache reuse is proven
by the zero additional dictionary fetches from a fresh provider.

The harness is intentionally not part of CI yet: it depends on local VERO
artifacts that are not redistributable, so it stays an opt-in local check like
`proofing:wasm:browser`.

---

## PF-04 — Per-editor controller, document snapshot and IssueStore

**Status: complete (core only; no UI, canvas or editor-state wiring).**

Depends on PF-02 (contracts/projection) and PF-03 (provider). Everything here is
pure TypeScript in `src/core/proofing/`: no DOM, no Solid, no direct worker
access — the controller talks to the engine through the structural
`ProofingControllerProvider` interface that the PF-03 `ProofingProvider` already
satisfies.

### What was added

| File | Purpose |
| --- | --- |
| `document-snapshot.ts` | `buildProofingSnapshot(document)`: walks sections, all header/footer variants, footnotes/endnotes and descends into tables; adapts every paragraph with *effective* styles (named-style chain + local overrides), so inherited `w:lang`/`w:noProof`/hidden are honoured; reports zone, section index and list participation per logical paragraph key. |
| `issue-store.ts` | `ProofingIssueStore`: transient observable store of current issues + coverage per paragraph key, with stable issue ids, listener notification, a monotonic revision, IME suppression flags and LRU eviction (bounded at 500 entries by default; queued/in-flight entries are never evicted). Never serialized into the document. |
| `controller.ts` | `ProofingController`: per-editor orchestration — snapshot diffing, dirty queue with 250 ms debounce, bounded in-flight requests (default 4, abortable), stale-reply rejection, document epoch, options generation, dictionary-generation invalidation, priority (F7-style) requests, disposal. |
| `index.ts` | Exports the three modules. |

### Contract decisions

- Checking keys on the stable logical paragraph id, never a page/screen index.
  `updateDocument` fingerprints each paragraph over the proofing-relevant
  projection only (text, per-run language/noProof/hidden/kind, list flag,
  fallback language), so pure styling edits do not re-check and only edited
  paragraphs are re-queued.
- A document id change bumps the epoch, clears the store and rejects every
  reply from the previous epoch. The first document is not a swap.
- Queue entries coalesce by key; dispatch is latest-version-wins. An in-flight
  paragraph is never dispatched twice — the queued entry waits for the reply,
  and a stale reply leaves it queued so the new version is checked immediately
  when capacity frees. A fresh reply supersedes any queued duplicate.
- Replies are additionally rejected when the engine dictionary generation moved
  between dispatch and reply; the paragraph is re-queued against the current
  generation instead of trusting the stale result.
- Requests refused before dispatch (100,000 UTF-8 byte cap, missing language
  without a fallback) are recorded as `skipped` with the sanitized code and
  never reach the provider. Engine error responses and thrown provider errors
  are recorded as `error`; prior issues are preserved.
- IME composition (`setCompositionActive`) drops queued work for the affected
  paragraphs, suppresses their markers in `listIssues` and re-queues them when
  composition ends.
- `requestCheck(key, { priority: true })` bypasses the debounce for explicit
  review actions; `setFeatures` bumps the options generation and re-checks
  everything; `invalidateForDictionaryGeneration` re-checks paragraphs whose
  stored generation differs from the provider's.

### Behaviour verified by unit tests (`tests/vitest/__tests__/core/proofing/`)

- Snapshot order/zones across sections, header/footer variants, tables,
  footnotes and endnotes; effective language/noProof inheritance through named
  styles with explicit `false` override; hidden/webHidden/specVanish; list
  detection direct and inherited; fallback plumbing.
- Store: result storage with stable deduped ids, listener/revision semantics,
  throwing-listener isolation, queued/checking/failure transitions preserving
  prior issues, suppression visibility, LRU eviction protecting queued and
  in-flight entries, capacity clamping.
- Controller (fake provider + fake timers): debounce dispatch with full-partition
  requests, update coalescing, incremental re-check of changed paragraphs only,
  issue storage, stale-reply discard + re-dispatch, epoch swap semantics,
  pre-dispatch refusals (`paragraph_too_large`, `missing_language`), IME
  suppression/resume, feature changes, max-in-flight bounding, priority
  dispatch, error response/throw recording, dictionary-generation mismatch
  re-check and invalidation, disposal inertness.

Test counts: proofing suites 104 tests across 9 files; full non-UI suite
2659 passed, 4 skipped (`npx vitest run --project core`); `npm run typecheck`
and `eslint` on the changed files are clean.

### Review hardening (post-slice)

- The options generation is now part of the in-flight request identity: a
  `setFeatures` after dispatch makes the reply stale, so the queued re-check
  with the new options can no longer be superseded by the old reply.
- `flush` no longer head-of-line blocks: an in-flight paragraph's queued
  duplicate (including a priority/F7 request) stays queued without starving
  other paragraphs while in-flight capacity is free.
- The paragraph fingerprint is structured JSON (no concatenated-field
  collisions, no control characters in source), and the dispatch captures the
  dictionary generation exactly once.
- `proofingMarkY` takes the wave amplitude, so the clamp is correct for custom
  painter options instead of hardcoding the default.
- Known, documented gaps left for later slices: `updateDocument` rebuilds the
  whole snapshot per call (O(document) per edit; needs an incremental API
  before the PF-11 large-document budget), and `listIssues` is insertion
  ordered — F7 navigation must sort by document order and use
  `(paragraphKey, id)` as issue identity.

### Not done in PF-04 (by design)

- No canvas geometry, annotations, context menu, review pane, F7 handler or
  ribbon entries (PF-05–PF-08).
- No correction transactions, ignore/personal-dictionary actions (PF-06).
- No viewport-first prioritization of offscreen paragraphs; the queue is FIFO
  with explicit priority only.
- The host must call `updateDocument` on committed document changes and
  `setCompositionActive` from the IME lifecycle; that editor-state wiring is
  the integration slice after this core commit.
- Performance budgets from PF-01 remain POC-scale; they must be re-measured
  with this controller, the real UI and large documents in PF-11.

---

## PF-05 — Editor-only annotation geometry and mark painter

**Status: core complete (geometry + painter, pure functions). Renderer/overlay
wiring and cross-browser pixel evidence are the integration follow-up.**

### What was added

| File | Purpose |
| --- | --- |
| `src/ui/proofing/proofingGeometry.ts` | `computeProofingAnnotations(snapshot, issues, { visiblePages? })`: maps half-open UTF-16 issue ranges (projected == source offsets, because the projection masks non-prose with one U+FFFC per UTF-16 unit) onto snapshot line slots. One segment per (issue, line) intersection, per occurrence (repeated headers/page/column fragments each painted), clamped to fragment and line ranges, RTL-aware x-extent, interpolation for compressed display offsets, vertical text reported as `unsupported-layout`, unknown paragraphs as `not-in-snapshot`. |
| `src/ui/proofing/proofingPainter.ts` | `paintProofingAnnotations(ctx, segments, { colors?, amplitude?, wavelength? })`: strokes one wavy underline per segment, red `#d13438` spelling / blue `#2b6cb0` grammar by default, wave clamped inside the line box (`y + amplitude <= top + height`). Structural `ProofingPaintContext`, so a real `CanvasRenderingContext2D` satisfies it and tests use a mock. |

### Geometry decisions

- Snapshot slot offsets are source paragraph offsets after
  `displayOffsetToSource`, so issue ranges need no remapping; the 1:1 mapping
  relies on the projection's length-preserving U+FFFC masking (PF-02).
- Segment x-extent uses the per-character boundary slots: LTR takes
  `slot[segEnd].left` as the right edge; RTL (slot lefts decreasing) takes
  `slot[segStart].left + advance`. Mixed-direction bidi lines use the line's
  overall direction — an accepted 1.0 approximation, flagged for PF-11
  qualification.
- Segments are emitted in the snapshot's surface-anchored space; the future
  overlay subtracts the surface origin exactly like selection boxes do, so
  zoom/DPR are accounted for once by the existing snapshot contract.
- Nothing here touches layout, hit testing, selection, export, print or the
  document model; marks are presentation-only by construction.

### Behaviour verified by unit tests (`tests/vitest/__tests__/ui/proofing/`)

- Exact slot-boundary segment for a single-line issue (left/width/baseline/
  descent), wrapped issues split per line, fragment clamping, out-of-bounds
  clamping, repeated headers on multiple pages, `visiblePages` filtering
  (filtered pages are not reported skipped), table-cell occurrences, vertical
  text → `unsupported-layout`, unknown paragraph → `not-in-snapshot`, RTL
  extents, empty ranges ignored, multiple issues per paragraph, sparse-slot
  interpolation.
- Painter: one path per segment, kind→color mapping, custom colors, exact
  right-edge landing, wave clamped inside the line box for low baselines,
  empty input paints nothing.

Test counts: new proofing UI suites 19 tests across 2 files; full UI project
545 passed (`npx vitest run --project ui`), core project 2659 passed /
4 skipped; `npm run typecheck` and `eslint` on changed files clean.

### Not done in this slice (by design)

- No hookup into `canvasPageRenderer`/overlay yet — that is the PF-05
  integration commit (paint only visible pages, repaint coalescing, theme
  tokens instead of hardcoded defaults, dark-theme colors).
- No cross-browser pixel/geometry evidence yet; that lands with the renderer
  integration (assert actual pixels/geometry, retain screenshots per plan §15).
- No context-menu hit testing of marks, no F7 navigation (PF-07/PF-08).
- Bidi mixed-direction lines and rotated text remain approximations/skips.

---

## PF-06 — Typed correction and lexicon actions

**Status: core complete (no UI; context menu and pane arrive in PF-07/PF-08).**

### What was added

| File | Purpose |
| --- | --- |
| `src/core/proofing/correction.ts` | `applyProofingCorrection(state, input)`: validates the issue range against the *current* paragraph (bounds, order, surrogate boundaries), requires the exact `expectedText` the issue was computed against (`stale_text` otherwise), and applies one immutable EditorState transition through `setSelection` → `syncActiveSectionToSelection` → `insertTextAtSelection`/`deleteSelectionRange`. |
| `controller.ts` (additions) | `ignoreOnce`, `ignoreAll`, `addWordToDictionary`, `removeWordFromDictionary`. Lexicon actions go through optional provider methods (`addWord`/`removeWord`/`ignoreWord`), typed `unsupported_operation` when absent, then `invalidateForDictionaryGeneration` re-checks stale results. |
| `issue-store.ts` (additions) | Ignore Once suppressions per (paragraph, issue id): filtered from `listIssues`/`issueCount` by default (`includeIgnoredOnce` opt-in), observable via the normal revision/listener path, dropped by `remove`/`clear`. |

### Contract decisions

- **Formatting inheritance is deterministic:** the replacement adopts the direct
  style of the run containing the range start. The editing primitive alone
  samples the deletion *boundary* style, which dropped bold from corrected
  words (caught by a test, fixed by passing `styleOverride`). Replacements
  spanning differently-styled runs collapse to that one style.
- **Editor refusals become typed errors:** when the document does not change
  (lock, field or content-control protection) the correction fails with
  `protected_range` and the input state is untouched. With tracking off, an
  exact resulting-text postcondition double-checks the edit.
- **Tracked changes are honoured:** deletion/insertion is revision-marked, not
  physically removed; the exact-text postcondition only applies untracked.
- **Undo/redo:** the returned state is one ordinary immutable transition; the
  host's apply/history path records a single undoable transaction, and the
  resulting document change re-queues the paragraph for checking.
- **Ignore Once** is cleared when the paragraph version changes or on an
  explicit (priority) recheck — including `requestCheckAll({ priority })`.
- **Ignore All / user dictionary** are scoped to the controller's provider
  (per-editor worker/session), never global. Durable persistence and host/user
  permission for Add to Dictionary remain the host's responsibility; nothing
  is written to storage here.

### Behaviour verified by unit tests

- Correction: exact replacement, empty-replacement deletion, formatting
  preserved on the corrected run, stale text, missing paragraph, invalid
  ranges incl. emoji surrogate splits, lone-surrogate replacement, document
  lock → `protected_range`, tracked-changes insert/delete revisions.
- Store: ignore-once filtering, idempotent and missing-issue handling,
  per-key and global clearing, `remove`/`clear` dropping suppressions.
- Controller: Ignore Once lifecycle (hide → revive on explicit recheck →
  drop on text change), lexicon calls propagating the generation into
  re-checks, `unsupported_operation` and `provider_disposed` rejections.

Test counts: proofing suites 120 tests across 10 files; full non-UI suite
2675 passed, 4 skipped; UI project 545 passed; `npm run typecheck` and
`eslint` on changed files clean.

### Not done in PF-06 (by design)

- No Replace All (needs preview + per-occurrence validation in one atomic
  transaction), no UI surface, no host-side personal-dictionary persistence
  or import/export UI.
- Corrections in stories whose selection the editor cannot represent are
  conservatively refused as `protected_range` until individually qualified.

---

## PF-05 — Renderer wiring (editor overlay + IME)

**Status: wired behind an opt-in flag, unit/UI tested. Cross-browser pixel and
geometry evidence is still pending — it needs the local (non-redistributable)
VERO assets and a demo opt-in run, and is not claimed here.**

### What was added

| File | Purpose |
| --- | --- |
| `src/app/controllers/useEditorProofing.ts` | Per-editor session: lazy provider + controller creation on `document.proofing.enabled`, document-reference sync via `on(() => state.document)` (selection-only updates never re-check), coalesced microtask repaints on store revisions, `annotations`/`issueCount` signals, IME suppression, cleanup on owner dispose. |
| `src/ui/proofing/proofingWavePath.ts` | Shared wave math: `proofingWavePoints` feeds both the canvas painter and the SVG overlay so the two layers cannot diverge. |
| `src/ui/components/ProofingOverlay.tsx` | Decorative SVG underlines in the scaled document layer (zoom/DPR inherited from the existing transform), `aria-hidden`, `pointer-events: none`, CSS-variable colors (`--oasis-proofing-spelling-color` / `--oasis-proofing-grammar-color`) for theme overrides. |
| Wiring | `useEditorLayout` forwards every snapshot sync (including null on missing surface/snapshot and on resolved review modes, which hide inline decorations); `createEditorDocumentRuntime` owns the session; `buildEditorViewProps`/`OasisEditorEditor` render the overlay; `useEditorTextInput` suppresses the composing paragraph from `compositionstart` to `compositionend`. |
| Config | `OasisEditorAppDocumentProps.proofing`: `enabled` (default false), `fallbackLanguage`, `dictionaryBaseUrl`/`manifest`, `wasmModuleUrl`/`wasmBinaryUrl`, `providerFactory`, `debounceMs`. |

### Decisions

- Page virtualization already bounds painting: the snapshot only contains pages
  present in the DOM, so no extra visible-page filter is needed at this layer.
- Marks are hidden in resolved review views (final/original/simple), matching
  selection/inline-decoration behavior; Simple Markup's change bars are
  unaffected.
- The app state proxy (signal + live `Proxy`) is what makes `state.document`
  reactive; the session tests use `createEditorAppState` itself rather than
  `createStore`, which merges nested objects instead of replacing them.
- Feature-off behavior is total: no provider, worker, dictionary or controller
  is created, `annotations`/`issueCount` stay empty, and no proofing work
  happens on keystrokes.

### Behaviour verified by unit/UI tests

- Wave points/path: exact edges, alternation, clamping, rounding.
- Overlay: one decorative SVG per segment, kind/paragraph/issue metadata,
  positioning and viewBox, grammar color variable, empty input.
- Session (with `createEditorAppState` and a fake provider): disabled does
  nothing; lazy check + annotation mapping; IME suppression/resume; re-check on
  document reference change; cleanup stops all work.

Test counts: proofing UI suites 33 tests across 5 files; full UI project
559 passed, core project 2675 passed / 4 skipped; `npm run typecheck`,
`eslint` on changed files and `npm run audit:ribbon` clean.

### Not done in this slice

- Cross-browser pixel/geometry evidence (Playwright, three engines, light/dark
  and three shells) with retained screenshots — required before PF-05 can be
  called fully qualified.
- No context menu, F7, review pane, language commands or correction dispatch
  from the UI yet (PF-07/PF-08).
- The demo app does not yet expose the opt-in flag or serve dictionary assets.

---

## PF-07 — Context menu and three-shell access

**Status: complete with deterministic real-browser evidence. Engine/WASM
correctness remains covered separately by PF-01/PF-03 harnesses; this slice
uses a local fake provider so no dictionary bytes or network are required.**

### Core targeting and suggestions (`265dd6ad`)

- `ProofingController.findIssueAtOffset` resolves a current, visible issue by
  logical paragraph id and UTF-16 offset. A caret at a word's right edge finds
  the issue ending there; adjacent issues prefer the one starting at the
  offset. Ignored, suppressed, missing and invalid hits return null.
- `getIssue` observes the same visibility rules. `suggest` slices the exact
  checked projection range, asks the optional provider operation for at most
  six suggestions, and rejects replies as `stale_issue` if the paragraph
  version or issue changes while waiting. Missing provider support is typed
  `unsupported_operation`.
- Four core tests cover right-edge and missed hits, request word/language/max,
  result bounding, stale replies and unsupported providers.

### Menu wiring and interaction (`4373261b`)

| Area | Behavior |
| --- | --- |
| Pointer | The existing canvas hit resolver supplies the actual logical hit. Right click does not reuse the caret/native selection; misses preserve the exact clipboard/table menu. |
| Keyboard | Shift+F10 and the Menu key target the logical caret, including a word's right edge. Arrow/Home/End navigation skips disabled rows and wraps; Escape restores editor focus; outside dismissal remains non-modal. |
| Touch | The existing long-press word-selection gesture invokes the same logical hit path. It opens only when a proofing issue is hit, so ordinary touch selection behavior is unchanged and no native `contextmenu` event is required. |
| Suggestions/actions | Cached suggestions render immediately; lazy loading never delays opening. Close/retarget aborts and invalidates pending replies. Suggestions use `applyProofingCorrection` and the `proofingCorrection` history merge key. Ignore Once/All and Add to Dictionary use the PF-06 APIs; read-only disables corrections but not transient ignore actions. |
| Presentation | The shared menu is portalled above all shells, inherits the owning editor's theme/CSS tokens (including pointer-opened dark Balloon), clamps/scrolls within the viewport, and recovers focus when async suggestions replace the loading row. Suggestions/messages are text, never HTML. |
| Localization | Loading/no/unavailable suggestions, Ignore Once, Ignore All and Add to Dictionary have English and pt-BR strings. |

### PF-05 integration regression found by browser evidence

The first real-browser run showed the painted mark hundreds of pixels away from
its word, so a right click on the underline resolved a different offset. The
PF-05 geometry core deliberately returns client/surface-anchored coordinates,
but `useEditorProofing` inserted them directly into the surface-local overlay.
The session now subtracts `snapshot.surfaceRect.left/top`, exactly as selection
and caret geometry do. A unit regression test covers the conversion; the
Playwright correction tests fail without it. This also completes the previously
pending PF-05 cross-browser geometry/pixel evidence for the three shells and a
dark Balloon menu (not a claim of real-dictionary engine coverage).

### Verification

- Focused proofing UI suites: 46 tests across 7 files.
- Full non-UI suite: **2679 passed, 4 skipped**; full UI suite: **572 passed**.
- `npm run typecheck`, ESLint on changed files and `npm run audit:ribbon` clean.
- `npm run proofing:ui:browser`: **22 passed, 2 intentionally skipped** across
  Chromium, Firefox and WebKit. The skips are Firefox/WebKit copies of the
  Chromium-only CDP touch test.
- Browser assertions cover real mark bounding boxes and pointer hit-testing,
  correction text and mark removal, six-item suggestion bound, ordinary-menu
  fallback, Shift+F10 focus/Escape/outside dismissal, abort-on-close, all three
  ignore/dictionary actions, dark portal theme/stacking, and an actual Chromium
  touchStart/long-press/touchEnd sequence.
- The Playwright run retains `test-results/proofing-browser.json` and menu
  screenshots for Document/Inline/Balloon in each engine plus dark Balloon.
  These generated artifacts are intentionally gitignored and reproducible with
  the command above.

### Not done in PF-07 (by design)

- No F7/review pane, language/noProof commands or personal-dictionary manager
  (PF-08 and later slices).
- No real-WASM dictionary claim in the UI matrix; the deterministic provider
  isolates menu/geometry behavior from engine availability and licensing.
- Touch long-press has explicit Chromium device evidence; Firefox/WebKit run
  the shared pointer and keyboard paths, not the CDP-specific gesture.

---

## PF-08 — Review pane, F7 navigation, language/noProof commands

**Wiring commit:** `c475f667` ("feat(proofing): PF-08 review pane, F7 navigation,
language/noProof wiring"). **Browser commit:** this document's companion commit.
No push. Core/tests separated from wiring per the slice convention (core commit
`73964a1f` and F7 Ignore Once fix `f571cf32` predate this slice).

### Scope verified here

This slice uses a local deterministic provider (no real-dictionary bytes, no
network), so it exercises editor-local review behavior only:

- `createEditorProofingReview` shares the existing PF-07 proofing controller; the
  PF-07 context-menu controller is unchanged.
- `requestCheck` accepts `reviveIgnoredOnce: false` for F7; Check Again retains
  the default explicit revival behavior.
- Review status has its own reactive revision, so pending/unavailable/error
  transitions are reflected without relying on issue counts.
- F7 is editor-local and story-aware, wraps at most once, distinguishes
  incomplete coverage from "no issues," and never revives Ignore Once.
- Language UI authors primary `w:lang` independently of UI locale; mixed
  selections show a mixed state; collapsed carets merge pending typing style.
  Redundant direct `noProof=false` is removed when nothing inherits `true`;
  explicit-false inheritance remains covered by core tests.
- Read-only F7 inspects issues but disables corrections and language/noProof.

### Files

New:
- `src/app/controllers/useEditorProofingReview.ts` — review/F7 session.
- `src/ui/components/ProofingPane.tsx` — accessible review drawer (native
  `<div role="group">`, replacing a raw `<section>` that failed the native-UI
  guardrail).
- `tests/proofing/browser/review.html`, `review.js`, `review.spec.ts`
- `tests/vitest/__tests__/app/proofingLanguageStyle.test.ts`
- `tests/vitest/__tests__/core/proofing/reviewController.test.ts`

Modified (wiring only): `useEditorProofing.ts`, `useEditorStyle.ts`,
`useEditorKeyboard.ts`, `EditorCommandRegistry.ts`, `OasisEditorApp.tsx`,
`BalloonShell.tsx`, `coreFormatting.ts`, `formatting.ts`, `gate.ts`, `types.ts`,
`createEditorCommandRuntime.ts`, `builtinCommands.ts`, `publicCommandTypes.ts`,
`essentialsCapabilities.ts`, `toolbarStyleState.ts`, `Menubar/defaultMenuItems.ts`,
`Toolbar.tsx`, `defaultToolbar.ts`, `ribbonPlacements.ts`, `ribbonModel.ts`,
`chrome.css`, `en.ts`, `pt-BR.ts`,
`tests/vitest/__tests__/app/keyboardCommandGate.test.ts`,
`tests/vitest/__tests__/ui/defaultRibbonParity.test.ts`.

Generated/parity:
- `scripts/ribbon-parity/features.json` — `review.spelling` and `review.language`
  crosswalk entries moved to `partial`.
- `scripts/ribbon-parity/icons.json` — regenerated icon inventory.
- `docs/ribbon-parity-matrix.md` — updated.

### Gate results (HEAD `c475f667`, before the evidence commit)

```
$ npx vitest run --project core
  Test Files  406 passed | 4 skipped (410)
      Tests  2695 passed | 4 skipped (2699)
$ npx vitest run --project ui
  Test Files  101 passed (101)
      Tests  573 passed (573)
$ npm run typecheck   # clean
$ npx eslint <changed files>   # 0 errors (config-scope warnings only)
$ npm run audit:ribbon   # pass: 551 Oasis crosswalk features / 522 WordCraft entries
$ npm run audit:ribbon:icons   # pass: 149 literal names, no unresolved literals
$ npx vitest run --project ui tests/vitest/__tests__/ui/defaultRibbonParity.test.ts
  Test Files  1 passed (40)
      Tests  40 passed (40)
```

The responsive test was split: the legacy compacting assertion is isolated to
`tracking`/`changes`/`comments`, with a separate narrow-width assertion that the
proofing group collapses (language/noProof keep their own responsive policy).

### Real-browser evidence — `npm run proofing:ui:browser` equivalent

Command:
```
$ npx playwright test --config=playwright.proofing.config.ts review.spec.ts
$ npx playwright test --config=playwright.proofing.config.ts context-menu.spec.ts
```

Deterministic provider: two issues (`contestaçao` → `contestação`,
`saude` → `saúde`), `pt-BR`, `debounceMs: 0`, generation tracked via
`ignoreWord`/`addWord`/`removeWord`. Harness span offsets project checked text
with `request.text.slice(span.start, span.end)`; `span.skip` is ignored.

`review.spec.ts` — **33 passed (11 per engine × Chromium, Firefox, WebKit)**,
across Document, Inline and Balloon shells:

| Scenario | Shells | Engines |
| --- | --- | --- |
| F7 navigation finite and story ordered (one bounded wrap) | document, inline, balloon | 3/3 |
| language/noProof mutate real run metadata via command bus | document, inline, balloon | 3/3 |
| Ignore Once advances; Check Again explicitly revives | document | 3 |
| Pane suggestion applies a real correction | document | 3 |
| Read-only F7 inspects but disables corrections | document | 3 |
| Missing language data ≠ clean result | document | 3 |
| F7 editor-local; outside focus does not open panel | document | 3 |

Note: the language/noProof test drives mutations through
`client.commands.execute("setProofingLanguage", …)` / `execute("noProof")`
rather than clicking ribbon controls, because the new proofing/language ribbon
groups carry the lowest responsive-collapse priority and can be
visibility-hidden at narrow viewports in Document/Inline. Balloon exposes the
same commands through its more-options popover. The command bus is the shared
contract, so the metadata changes (real `w:lang` / `w:noProof` run edits) are
verified identically across all three shells. The harness polls
`window.reviewHarness.languageTags` / `noProofValues` / `latestTexts` from
`onStateChange`, proving the Document/Inline/Balloon document model actually
mutated.

`context-menu.spec.ts` — **22 passed, 2 skipped** across the three engines. The
skips are the Firefox/WebKit copies of the Chromium-only CDP touch long-press
test; the shared pointer and keyboard paths run in all engines.

### Regression check

Proofing remains presentation-only: no layout, export, DOCX, dirty-state or
hit-testing regressions. Full core/UI suites, typecheck, ESLint and both ribbon
audits are clean at `c475f667`.

### Artifacts

Playwright retains `test-results/` screenshots and traces per scenario/engine,
plus `review-proofing-*.png` captures. These are gitignored and reproducible
with the commands above.

---

## Demo activation — real pt-BR and English proofing

**Status: complete for the first-party Pages demo. The npm/library default
remains opt-in (`enabled` unset/false).**

The deployed demo previously exposed PF-08 Review controls without enabling the
proofing session or serving its assets, so Spelling & Grammar and Check Again
were disabled and typing produced no marks. This slice closes that host-wiring
gap; it does not change the document model, layout, export or PF-08 behavior.

### Host wiring (`7f87e857`)

| Area | Change |
| --- | --- |
| Site config | `site/proofing.ts` explicitly enables proofing and follows the selected site language: `pt-BR` or `en-US`. Worker/WASM/dictionary URLs are absolute, derived from `document.baseURI` so the GitHub Pages subpath works and the worker does not resolve assets relative to its emitted chunk. |
| Portuguese | The demo serves the pinned VERO 3.2 `pt_BR.aff`/`.dic` pack. Every byte is size/SHA-256 verified again while copying into `dist-app/proofing/`. |
| English | Uses craft-proof's built-in Moby fallback. It is explicitly unqualified, requires no downloaded pack and is not claimed as a separately qualified en-US/en-GB dictionary release. |
| Build | `npm run build:demo` builds the release WASM, builds Vite, verifies/copies the dictionary and adds license/notice files. Deploy, Publish and PR CI use one composite action with Rust 1.95.0 and wasm-bindgen 0.2.130. The general `npm run build` remains library + app only and does not require Rust, so the Caret and performance jobs keep working without the proofing toolchain. |
| Distribution | Approved for the first-party demo only: unmodified source-form `.aff`/`.dic`, both upstream READMEs, pinned upstream revision, MPL-2.0/LGPL-3.0/GPL-3.0 texts, craft-libs MIT notice and `public/proofing/NOTICE.txt`. The npm tarball remains dictionary-free. |

### Production smoke

Command:
```
$ npm run build:demo
$ npx playwright test --config playwright.smoke.config.ts
```

Result: **10 passed (10)** in Chromium against the production `dist-app` served
under `/oasis-editor/`. The new cases assert:

| Locale | Input | Verified |
| --- | --- | --- |
| pt-BR | `ola tudo bem?` | F7 opens the real pane and reports `Nenhum erro de ortografia ou gramática`, with no marks. This is not a false clean result: VERO lists `ola/B` (a valid form of *olar*) next to `olá`. |
| pt-BR | `contestaçao` | Exactly one real proofing mark; Review tab, Spelling & Grammar and Check Again are enabled; F7 selects `contestaçao`. |
| en-US | `This sentnce has an error.` | Exactly one real proofing mark from the built-in English fallback; Review controls are enabled; F7 selects `sentnce`. |

No page errors were raised during either locale run.

### CI regression: deferred dictionary generation (`6292713f`)

The first deploy run exposed a real race that the local machine usually won:
the startup dictionary-status probe reports generation `0` before VERO is
installed, and the controller could capture that value for the first check.
The provider then installed the dictionary (generation `1`) but sent the
pre-install `0`, so the engine correctly rejected the fresh check as
`stale_dictionary_generation`. The review pane surfaced that as
`Falha em algumas verificações (1)` instead of a clean paragraph.

Two layers now prevent it:

- `ProofingProvider.check` replaces the captured generation with the current
  engine generation after `ensureRequestDictionaries`, so the install performed
  by that same call can never make the request stale.
- `ProofingController` treats a `stale_dictionary_generation` reply as a routing
  race: it re-queues the paragraph instead of recording a permanent error.

Regression tests cover both the provider request generation and the controller
re-check. The production smoke was repeated five times for pt-BR after the fix
(5/5 passed), then the full suite once (10/10). This race was reproducible
locally before the fix (2/3 failures) and explains the CI failure.

### Paint-order regression: invisible marks (`58bfdc91`)

After the demo went live, the pane still reported the typo and F7 selected it,
but screenshots showed no red wave. The mark existed in the DOM with the right
geometry, stroke color and path length. Hit-testing the live page showed the
canvas above the SVG, so the overlay was painted underneath it.

Cause: every canvas page (`.oasis-editor-paper`) sets an inline `z-index: 1`,
creating a stacking context. The proofing overlay is a sibling with
`z-index: auto`, so it lost to the pages regardless of DOM order.

Fix: `.oasis-editor-proofing-overlay-root { z-index: 2 }`, above the pages
(`1`) and below the selection boxes (`3`).

Regression coverage:

- `tests/proofing/browser/review.spec.ts` asserts the mark is hit-tested above
  the canvas. Commenting out the `z-index` fails it in Chromium, Firefox and
  WebKit; with the rule all three pass.
- `tests/smoke/editor-bootstrap.spec.ts` runs the same paint-order assertion
  against the production `dist-app` for pt-BR and en-US, so a deployed demo
  cannot pass on DOM counts alone.
- The live check records `markPaintsAboveCanvas`: `false` for both locales
  before the fix, `true` afterwards.

### Repository gates

At `7f87e857` plus the evidence and regression commits:

- `npm test`: **507 passed / 4 skipped test files; 3270 passed / 4 skipped tests**.
- `npm run typecheck`: clean.
- `npm run lint`: clean.
- `npm run audit:ribbon`: 551 crosswalk features / 522 pinned WordCraft entries.
- `npm run audit:ribbon:icons`: 149 literal names, 221 uses, 13 dynamic expressions; no unresolved literals.
- YAML parse check for the deploy, Publish, PR and composite-action files: pass.
- `dist-app/proofing/`: wasm, dictionary, both READMEs, source-form files, asset manifest, notices and license texts present (8.2 MiB).
