# ADR: Proofing 1.0 layout, toolchain and boundary contracts

**Status:** Accepted for PF-00 (2026-12-05); PF-01 selected craft-proof for the isolated engine (GO, 2026-12-05). Dictionary redistribution remains unapproved.  
**Baseline:** Oasis `4a71bb14` (plan revision of 2026-12-05).  
**Specification:** [proofing-wasm-implementation-plan.md](proofing-wasm-implementation-plan.md).  
**Evidence:** [proofing-implementation-evidence.md](proofing-implementation-evidence.md).  
**Dictionary provenance:** [proofing-dictionary-provenance.md](proofing-dictionary-provenance.md).  
**Notices:** [proofing-third-party-notices.md](proofing-third-party-notices.md).

This ADR records only the decisions PF-00 must settle before PF-01 starts. It does
not claim that any of the implementation exists or works. The implementation plan
remains authoritative; this document resolves its open structural questions and
points at the evidence that must replace each "proposed" statement.

## D1 — Repository layout: standalone Rust wrapper, no npm workspaces

**Decision.** Add a self-contained Rust crate at `rust/proofing/` with its own
`Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml` and `README.md`. The crate is a
thin wasm-bindgen adapter over `craft-proof`; it contains no Oasis document model
and no layout, history, selection or OOXML logic.

The JavaScript/TypeScript integration stays in the existing single-root npm
package. PF-01 does not introduce npm workspaces, new packages, or a publish
pipeline. The later `src/proofing/`, `src/ui/proofing/` and test locations stay as
proposed by the plan and are created only in their own slices.

**Outputs.** Generated bindings live in `rust/proofing/pkg/` (gitignored, never
committed). PF-01 builds `--target web` ES modules plus the `.wasm` binary. Later
editor integration copies or resolves those assets through the established Vite
and Pages conventions; that packaging work belongs to PF-03, not PF-01.

**Why not workspaces.** The root is one npm package with a single Vite lib/app
build and no workspace tooling. Adding workspaces for a POC would change install,
publish and CI behaviour unrelated to proofing. A crate directory with its own
lockfile is reproducible without touching the npm graph.

## D2 — Toolchain pin

**Decision.**

| Component | Pin |
| --- | --- |
| Rust | `1.95.0` (the `rust-version` declared by craft-libs at the pinned revision) |
| Target | `wasm32-unknown-unknown` |
| wasm-bindgen crate | `0.2.130` |
| wasm-bindgen CLI | `0.2.130`, exact match, checked by the build script |
| Node (tooling only) | repository-supported Node (POC evidence recorded with Node `26.11.1`) |
| craft-libs | git revision `ad10c35ae545f0fb816364381a1a8154012b2359` |

`rust/proofing/rust-toolchain.toml` pins the channel and target. The build script
refuses to produce artifacts when the active `rustc` or `wasm-bindgen` version
differs from these values, and prints the documented override variables
(`OASIS_PROOFING_RUSTC`, `OASIS_PROOFING_WASM_BINDGEN`) instead of silently
swapping binaries.

**Why 1.95.0.** It is the MSRV declared by the upstream workspace at the pinned
revision, and it is the oldest toolchain the POC must support. Rust 1.99.1 also
builds the wrapper locally, but the committed pin and the reproducible evidence
use 1.95.0.

## D3 — Build configuration and dictionary data

**Decision.** PF-01 builds `craft-proof` without `CRAFT_I18N_DIR` and without
`CRAFT_I18N_REQUIRED`:

- No `craft-i18n` checkout, no embedded SCOWL data and no language packs are
  fetched for the POC.
- Portuguese spelling comes exclusively from explicit in-memory installation of
  the pinned VERO `pt_BR.aff`/`pt_BR.dic` pair.
- English uses the crate's built-in Moby word list fallback and is marked
  **unqualified** in status and evidence. No English dialect or quality claim is
  made in PF-01.
- Upstream `hunspell::search.rs::search_tiers` returns early on `wasm32`; browser
  filesystem auto-discovery is impossible by design. A worker must call
  `load_dictionary` and observe a successful availability check before reporting a
  locale as ready.

**Consequence.** `has_dictionary` and the dictionary generation are checked after
every install, worker restart and reset. An empty issue list is never treated as
proof that checking worked.

## D4 — Legacy scripts and ignore rules

**Inventory (2026-12-05).** `wasm:build`, `dev:rust` and `build:all` in
`package.json` reference the removed `rust-core/` document-model port. No workflow,
script, README, sample host or site entry consumes them (only the plan and the
removed files mention the names). `.gitignore` still lists `rust-core/target`,
`rust-core/wasm-pack`, `rust-core/pkg` and `public/wasm`.

**Decision.**

- Remove the three obsolete scripts. Do not resurrect the Rust document model.
- Replace the Rust ignore block with narrowly scoped entries:
  `rust/proofing/target/`, `rust/proofing/pkg/`, `rust/proofing/.cache/`.
- Remove `public/wasm/` until a slice actually generates public assets; PF-03
  will add the exact asset path it uses.
- Add documented scripts:
  - `proofing:dictionary` — fetch and hash-verify pinned dictionaries into the
    ignored cache;
  - `proofing:wasm:build` — deterministic release build into `rust/proofing/pkg/`;
  - `proofing:wasm:test` — native tests, wasm build and artifact smoke checks;
  - `proofing:wasm:browser` — Playwright browser harness and raw evidence.
- Never cache or commit unverified dictionary downloads.

## D5 — Locale allowlist and dispatch

**Decision.** The wrapper owns an explicit allowlist; it never forwards an
arbitrary BCP-47 tag to `ProofLang::from_tag` and never calls `from_tag(None)`.

| Oasis effective locale / state | Dispatch | Qualification in PF-01 |
| --- | --- | --- |
| `pt-BR` | `ProofLang::Pt`, requires installed `pt_BR` data | Qualified for the POC |
| `pt` | `ProofLang::Pt` only when the host explicitly selects the Brazilian fallback | Not a default; host opt-in |
| `en-US` | `ProofLang::En` | Functional via Moby fallback, explicitly unqualified |
| `en-GB` | `ProofLang::EnGb` | Unqualified; never aliased to en-US |
| other `pt-*` (e.g. `pt-PT`) | Unsupported for 1.0 | Reported unchecked, never silently mapped |
| unsupported locale, `noProof`, hidden text, object/deletion sentinel | `ProofLang::Other` | Checked only for exclusion; reason preserved in metadata |
| missing language | Resolved by the host/document fallback before the call | Never inferred from the UI locale |

Returned issue metadata keeps the canonical Oasis tag, because upstream
`ProofLang` collapses variants (for example English dialects) and is not a safe
cache key. Readiness is tracked separately for spelling and grammar.

## D6 — Full-span UTF-16 offset contract

**Decision.** Requests carry the paragraph text and a sorted, non-overlapping,
contiguous partition that covers 100% of the submitted projection, in half-open
UTF-16 code units `[start, end)`. This includes whitespace, punctuation and
excluded regions.

Rules enforced in both the browser adapter and the Rust boundary:

1. Empty text is valid and returns an empty result with empty coverage. No spans
   are required (or accepted) for empty text.
2. Non-empty text without spans is rejected. So is a partition with gaps,
   overlaps, out-of-order spans, reversed or out-of-bounds endpoints, surrogate
   halves, or boundaries that split a grapheme cluster.
3. Every excluded region (noProof, hidden, unsupported locale, object sentinel,
   tracked deletion) appears as an explicit `skip: true` span. The wrapper maps
   it to `ProofLang::Other`; skipped spans are never dropped.
4. Unspecified language is filled from the host/document fallback, not from the UI
   locale. The adapter records the fallback it used.
5. Rust converts UTF-16 offsets to UTF-8 byte offsets with one linear boundary map
   per request, and converts issue offsets back to UTF-16 before replying. It does
   not rely on encoded prefixes repeatedly.
6. Every returned issue must be wholly inside one span whose language matches the
   issue language, and must not intersect any skipped interval. Issues that fail
   this post-filter are discarded; the response reports partial coverage instead
   of silently accepting them.
7. Upstream computes spelling by word position and may detect Vietnamese in
   English spans. The wrapper does not report unchecked text as checked: coverage
   distinguishes `checked`, `skipped` and `unavailable`, and
   `status: "partial"` is used when any requested region was not checked.
8. Grammar-only mode filters spelling issues because upstream
   `check_text_with` always computes spelling. Spelling-disabled requests return no
   spelling issues or suggestions.
9. Stale generations (document, text, options, dictionary, worker) are rejected
   before an edit is applied; the request echoes every generation and the reply is
   matched against it.

Offset fixtures must cover: ASCII, accented Latin (`coração`), decomposed
combining marks, astral-plane emoji and ZWJ sequences, smart apostrophes,
non-breaking and soft hyphens, RTL text, adjacent differently styled runs,
skipped regions and empty text.

## D7 — State isolation and dictionary readiness

**Decision.** craft-proof's dictionaries, user/ignored words and
`dictionary_generation()` are process-wide. PF-01 therefore creates exactly one
WASM instance per worker and one worker per editor/session, and treats worker
termination as the hard reset path.

- `load_dictionary` returns the new dictionary generation; the caller must confirm
  `has_dictionary` for that generation before flipping the locale to ready.
- A failed install leaves the previous status intact and returns a typed error; it
  never silently accepts all words.
- `reset_session` removes words this session added and bumps a session generation.
  craft-proof exposes no API to clear the process-wide Ignore All list, so a
  session that used Ignore All must recreate the worker; the reset response says
  so explicitly.
- PF-01 measures one-worker and four-editor memory. Multi-editor dictionary sharing
  is out of scope and is not assumed.

## D8 — Testing and evidence strategy

**Decision.**

- **Native Rust unit tests** run without any dictionary download. Dictionary-backed
  tests run only when `OASIS_PT_DICT_DIR` points at a hash-verified cache.
- **Node wasm smoke** instantiates the exact `--target web` artifact from
  `rust/proofing/pkg/`, loads the pinned dictionary bytes and checks the API
  contract (typed errors, generations, offsets).
- **Native/WASM differential** runs the same fixture corpus through a Rust
  `native_probe` binary and the wasm module, and compares JSON structurally.
- **Browser harness** uses Playwright Chromium, Firefox and WebKit with a real
  module worker, the production-built artifact and the pinned VERO data. It
  asserts DOM results, offsets, coverage and suggestions, and records that no
  request contains document text.
- **Performance evidence** records cold/warm initialization, transfer size, check
  and suggestion p50/p95, one-worker and four-editor memory, main-thread frame
  gaps, plus environment, browser versions and dictionary hashes. Warm
  initialization means a second editor opening while the first worker stays
  warm; the four-editor probe is a memory/isolation check, not the warm budget.
  Raw JSON is retained under `docs/proofing-evidence/pf-01/`.
- CI (`.github/workflows/proofing-wasm.yml`) runs the minimal no-`CRAFT_I18N_DIR`
  build, native tests, artifact smoke and dictionary-free checks. Dictionary-backed
  and full browser qualification stay explicit, opt-in jobs so a missing or
  unapproved asset cannot be mistaken for a green gate.

No assertion is relaxed to make a flaky run pass. Browser synchronization is
event-driven; fixed sleeps are not used as correctness assertions.

## D9 — Licensing and distribution

**Decision.** The npm package does not bundle VERO bytes. The first-party GitHub
Pages demo explicitly opts in and serves the pinned, hash-verified, unmodified
pack with its source-form files and notices. The maintainer approved that demo
distribution on 2026-12-07.

- Source, commit, file sizes, SHA-256 hashes, encoding and license statements are
  recorded in [proofing-dictionary-provenance.md](proofing-dictionary-provenance.md).
- `scripts/proofing/fetch-dictionary.mjs` downloads to `rust/proofing/.cache/`,
  verifies size and hash, and refuses mismatches. The cache is gitignored.
- `scripts/proofing/package-demo-assets.mjs` re-verifies every copied file and
  fails the deploy if an asset is missing or stale. The demo serves the dictionary
  text itself, retains both upstream READMEs, and ships the MPL/LGPL/GPL texts.
- Any other host distributing `.aff`/`.dic` bytes needs its own notice and
  source-availability review; this approval is not a blanket redistribution grant.
- The craft-libs, wasm-bindgen and transitive crate notices are tracked in
  [proofing-third-party-notices.md](proofing-third-party-notices.md) and must be
  completed from the generated `Cargo.lock` before any release.

## PF-00 acceptance checklist

| Criterion (plan §16) | Resolution |
| --- | --- |
| Correct paths and baselines | D1, D4 and the evidence document record verified paths; the plan's `model.js` reference was corrected upstream. |
| Standalone layout, legacy scripts, ignore rules | D1 and D4. |
| Exact toolchain and CI cache strategy | D2 and D8. |
| Locale allowlist | D5. |
| Full-span offset ADR | D6. |
| VERO source/hash/license pin | Provenance document and manifest. |
| Fixture and notice strategy | D8, D9 and the notices document. |

Open items deliberately left for PF-01 or later: actual build/engine evidence,
final English data decision, redistribution approval, npm/package naming and
editor integration.

## D10 — PF-03 worker provider, dictionary manager and storage

**Decision.** The editor owns a dedicated, lazily created module worker
(`src/core/proofing/proofing-worker.ts`) with exactly one WASM instance and one
installed pt-BR dictionary. The library exports a `Proofing` namespace from the
package root but nothing is constructed, fetched or opened at import time.

- **Transport.** The worker protocol carries validated requests only: raw text,
  UTF-16 ranges, canonical locales. Raw engine JSON crosses the boundary and is
  parsed and re-validated on the main thread (`engine-responses.ts`); the worker
  additionally re-validates before calling the engine. Document text never
  appears in a URL or HTTP request.
- **Lazy start.** `ProofingProvider` constructor, `createProofingProvider` and
  module import have no side effects. The first `check`/`suggest`/`ensure`
  boots the worker. Disposal rejects pending requests and terminates the
  worker.
- **Timeouts and recovery.** Every request has a timeout (default 10 s, boot
  20 s). Time-out or `error`/`messageerror` rejects pending requests with typed
  codes, terminates the worker and allows one automatic retry for read-only
  `check`/`suggest`; the next action recreates the worker and re-installs from
  the verified cache. Non-retryable failures (hash/size mismatch, missing
  dictionary) are not retried automatically; network failures get a bounded
  per-file retry and a 30 s cooldown instead of per-keystroke refetching.
- **Verified bytes only.** The dictionary manager validates the host-supplied
  manifest, downloads to memory, checks byte size and SHA-256 before
  installation, and writes the cache entry only after the engine confirms
  `installed: true` at the reported generation. Cache hits are re-verified on
  every read. A corrupt entry is deleted, never used.
- **Storage.** Verified bytes are stored in an IndexedDB database
  (`oasis-proofing-dictionaries`) when available, with an in-memory fallback
  for private browsing or denied storage. Storage failures never block a check;
  they degrade to memory-only caching.
- **Generation discipline.** The provider tracks the dictionary generation
  observed from the engine, propagates it to checks, and updates it after word
  actions and session resets. A stale generation is a typed error, not a silent
  pass.
- **Host assets.** The worker receives the WASM glue and binary URLs in its
  boot message; both must be same-origin/http(s) URLs hosting the verified
  `rust/proofing/pkg` artifacts. The default `createModuleProofingWorker()`
  works for ESM/Vite (the emitted `proofing-worker-*.js` chunk fetches the
  WASM the host serves). UMD/self-hosted consumers must pass
  `createUrlProofingWorker(url)` and explicit asset URLs — `import.meta.url` is
  not usable in `umd` output, exactly as with the DOCX importer worker.
- **No bundled dictionary.** The repository ships no `.aff`/`.dic` bytes.
  Hosts opt in with `createProofingProvider({ dictionaryBaseUrl })` or an
  explicit manifest; VERO redistribution remains unapproved (see
  `docs/proofing-dictionary-provenance.md`).

**Browser qualification (PF-03).** The production ESM bundle was driven end to
end in Chromium, Firefox and WebKit through the public `Proofing` namespace
against the release WASM artifact and the pinned VERO files
(`scripts/proofing/provider-harness.mjs`; evidence in
`docs/proofing-benchmarks/pf03-browser.json`). Verified: cold/warm checks,
issue text + suggestions, dictionary generation bumps across add/remove word,
disposal, a fresh-context offline failure degrading to `unavailable`, and an
IndexedDB-backed warm provider issuing zero dictionary requests. The UMD
factory (`createUrlProofingWorker`) remains unqualified; use the ESM path or
qualify the UMD host explicitly before shipping a self-hosted deployment.
