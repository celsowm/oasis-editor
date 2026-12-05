# Proofing 1.0 — Wordcraft-inspired Rust/WASM implementation plan

**Status:** Proposed engineering plan; revised after independent DeepSeek review and upstream source verification. No implementation or performance claims.  
**Target:** Oasis Editor, main branch.  
**Date:** 2026-12-05.  
**Baseline:** Oasis [c10160f](https://github.com/celsowm/oasis-editor/tree/c10160f0531a012c931dce7dc36fc89af3f95bf4); Wordcraft [31b7bd6](https://github.com/storytold/wordcraft/tree/31b7bd6a634fc89d4ffde908a449e2925ad8e098); craft-libs [ad10c35](https://github.com/storytold/craft-libs/tree/ad10c35ae545f0fb816364381a1a8154012b2359).  
**Priority:** Brazilian Portuguese (pt-BR), then English (en-US/en-GB), then explicitly qualified language packs.  
**Owners:** Core/model, WASM/tooling, browser runtime, canvas/UI, OOXML, qualification. Assign owners before each implementation slice.

## 1. Executive summary and decisions

Deliver a local, language-aware spelling and conservative grammar subsystem for the canvas-based Oasis editor. Reuse the pure Rust craft-proof library, which is the spelling/grammar engine used by Wordcraft, behind a narrow wasm-bindgen wrapper running in a dedicated Web Worker. Keep Oasis's existing document model, commands, layout, hit testing, selection and history authoritative. Load Hunspell-compatible dictionaries on demand and ship a fully tested pt-BR browser experience without requiring a remote spellchecking service.

The critical feasibility gate is **actual execution with a real Portuguese dictionary in a browser**, not merely a successful Rust WASM typecheck. Wordcraft's documentation states that its web application currently proofs English; the library itself exposes in-memory Portuguese dictionary installation and its CI checks wasm32-unknown-unknown. This creates a credible integration opportunity, not proof that the end-to-end browser path already works.

### Goals

- Fast, local, deterministic spelling and suggestions in all three shells (Document, Embedded/Inline, Balloon).
- Portuguese-aware accent, affix, compound and suggestion handling; English variants where supported.
- Red spelling and blue grammar marks, contextual corrections, Ignore Once, Ignore All, Add to Dictionary, F7 review, language controls and meaningful loading/error status.
- Stable positions across styled runs, wrapping, pagination, Unicode, tables and undo/redo.
- Explicit privacy, distribution and license boundaries; no document text leaves the browser by default.
- Lazy loading: existing editor startup, bundle, layout, DOCX import/export and typing remain functional with the feature disabled or unavailable.
- A reusable typed provider contract so the host can substitute another engine or configure a private dictionary without changing the renderer.

### Non-goals for 1.0

- Generative rewriting, legal correctness, semantic verification, plagiarism or full syntactic/grammatical analysis.
- Automatically replacing arbitrary suspected misspellings.
- A second document model, native contenteditable source of truth, parallel undo stack or Rust port of Oasis layout.
- Replacing existing Hypher-based automatic hyphenation in the spelling milestone.
- Copying Wordcraft's egui UI, OS file lookup, desktop language-pack installer or its application code wholesale.
- Claiming Word or Wordcraft parity across all languages without fixtures and browser evidence.
- Requiring a backend, CDN, third-party telemetry, cross-origin isolation or shared-memory WASM threads.

## 2. Evidence and baseline

### 2.1 Upstream implementation

| Source | Observed behavior |
| --- | --- |
| [Wordcraft Cargo.toml](https://github.com/storytold/wordcraft/blob/31b7bd6a634fc89d4ffde908a449e2925ad8e098/Cargo.toml) | Imports craft-proof from craft-libs at a pinned revision under the wordcraft-proof alias. |
| [Layout proofing](https://github.com/storytold/wordcraft/blob/31b7bd6a634fc89d4ffde908a449e2925ad8e098/crates/layout/src/para/proof.rs) | Resolves language and no-proof at run level, preserves byte positions, filters skipped runs, suppresses spelling marks overlapping active typing. |
| [Review commands](https://github.com/storytold/wordcraft/blob/31b7bd6a634fc89d4ffde908a449e2925ad8e098/crates/engine/src/cmd/review/proofing.rs) | Structured issues, point lookup, next issue, language-aware suggestions (up to six), body issue enumeration. |
| [Review pane](https://github.com/storytold/wordcraft/blob/31b7bd6a634fc89d4ffde908a449e2925ad8e098/docs/spelling-review.md) | F7 navigation, replacement, ignore and personal dictionary; stale suggestions are refused. |
| [Dictionary docs](https://github.com/storytold/wordcraft/blob/31b7bd6a634fc89d4ffde908a449e2925ad8e098/docs/spelling-dictionaries.md) | Runtime Hunspell pairs, missing/unreadable distinction, language packs, desktop filesystem lookup and web limitation. |
| [craft-proof library](https://github.com/storytold/craft-libs/blob/ad10c35ae545f0fb816364381a1a8154012b2359/crates/proof/src/lib.rs) | check_text_with, suggest_in, language spans, issue offsets in UTF-8 bytes, dictionary/ignore state and conservative rules. |
| [Portuguese module](https://github.com/storytold/craft-libs/blob/ad10c35ae545f0fb816364381a1a8154012b2359/crates/proof/src/pt/mod.rs) | install_dictionary(aff, dic) takes decoded strings; dictionary-backed checking, hyphenated words, user dictionary and explicit availability. |
| [Portuguese suggestions](https://github.com/storytold/craft-libs/blob/ad10c35ae545f0fb816364381a1a8154012b2359/crates/proof/src/pt/suggest.rs) | Language-specific ranking of accents, replacements, segmentation and letter edits. |
| [Portuguese grammar](https://github.com/storytold/craft-libs/blob/ad10c35ae545f0fb816364381a1a8154012b2359/crates/proof/src/pt/grammar.rs) | Repeated words, spacing, capitalisation, punctuation and abbreviation exceptions; not full grammar. |
| [WASM CI](https://github.com/storytold/craft-libs/blob/ad10c35ae545f0fb816364381a1a8154012b2359/.github/workflows/proof.yml) | cargo check for wasm32-unknown-unknown with/without language data. |

Re-check upstream at implementation start. Documentation and code can diverge (including regional Portuguese lookup); qualify actual behavior against pinned code and dictionaries instead of promising pt-PT equivalence. The Rust workspace declares MIT OR Apache-2.0, edition 2024 and rust-version 1.95 at the cited revision. Dictionary licenses are independent. The Rust library's process-wide dictionary/ignore state is an integration concern, not a suitable multi-editor session model by itself.

### 2.2 Oasis integration map (existing paths, not proposed files)

| Area | Existing source / contract | Reuse |
| --- | --- | --- |
| Semantic styles | src/core/model/types/styles.ts | EditorTextStyle.language, noProof and hidden already exist. |
| Effective formatting | src/core/model.ts exports; src/core/textStyle/ | Resolve inherited run properties, distinguish absent vs explicit false. |
| DOCX import/export | src/import/docx/runStyle.ts; src/export/docx/text/runPropertiesXml.ts; source-preserving OPC patchers | Existing w:lang and w:noProof read/write paths; extend tests rather than invent storage. |
| Text input | src/app/controllers/useEditorTextInput.ts | Existing typing/composition lifecycle; no duplicate DOM input. |
| History | src/core/commands/history.ts; src/app/controllers/useEditorHistoryActions.ts | One undoable correction transaction. |
| Layout | src/ui/canvas/CanvasLayoutSnapshot.ts; canvasSnapshotTypes.ts | Existing paragraph occurrences, lines, offsets and metrics. |
| Geometry | src/ui/canvas/CanvasSelectionGeometry.ts | Extract/reuse range geometry, never mutate selection to measure an issue. |
| Canvas | src/ui/canvas/canvasPageRenderer.ts; canvasParagraphPainter.ts | Editor-only annotation overlay or dedicated paint pass; keep document painting unchanged. |
| Context menu | src/ui/components/ContextMenu/ContextMenu.tsx | Extend existing context menu; do not add competing right-click handlers. |
| Review UI | src/ui/components/ReviewingPane.tsx; ReviewCommentsPanel.tsx; toolbar registry | Add an independent proofing panel via existing shell/portal patterns. |
| Client API | src/app/client/OasisEditorClient.ts; docs/client-api.md | Extend public lifecycle and typed APIs without breaking existing embedders. |
| Commands/plugins | src/core/commands/publicCommandTypes.ts; src/plugins/internal/essentialsCommandGroups/; docs/plugin-api.md | Use existing command registration, permissions and plugin boundaries. |
| Worker precedent | src/import/docx/importDocxInWorker.ts; importDocxWorker.ts | Follow Vite worker loading conventions; test all distribution formats. |
| Hyphenation | src/ui/textMeasurement/hyphenation.ts; src/core/commands/hyphenation.ts | Existing Hypher pt/en patterns and OOXML settings; leave intact initially. |

### 2.3 Follow-up repository audit (2026-12-05)

At Oasis [6f6b697](https://github.com/celsowm/oasis-editor/tree/6f6b69757aae4290d0763dfa5f1b5f0710149a88), the root package still declares obsolete wasm:build, dev:rust and build:all scripts referencing the absent rust-core directory; .gitignore still contains rust-core/target, rust-core/pkg, rust-core/wasm-pack and public/wasm entries. The root is a single npm package without workspaces; vite.config.js emits ES and UMD formats. The existing DOCX worker uses new Worker(new URL(..., import.meta.url)); this confirms a packaging risk to test, not a demonstrated UMD runtime failure. No dedicated Rust/WASM proofing workflow exists. The independent review also reported no native authoring support for hideSpellingErrors/proofState; confirm this via source and preservation fixtures in PF-00 rather than assuming unsupported XML is lost.

PF-00 must record exact script consumers before removing or replacing obsolete scripts and update ignore rules in the same tooling slice. Do not resurrect the removed Rust document-model port. No cleanup or runtime changes are included in this documentation revision.

This is static source review, not an exhaustive runtime audit. Proposed names below may be adapted to repository conventions after inspection. Follow AGENTS.md: core and integration slices in separate commits, type-only imports, lint, unit tests and ribbon audit; do not race npm release commits.

## 3. Engine selection and fallback

| Candidate | Benefits | Risks / gate |
| --- | --- | --- |
| craft-proof + wasm-bindgen (preferred) | Reuses Rust engine, grammar rules and language-specific suggestions; direct in-memory pt dictionary installation; no native C++ toolchain. | Rust revision/build data, browser API bridge, global mutable state, parser coverage, memory and upstream maintenance. |
| Hunspell compiled to WASM | Established reference semantics for affixes/compounds; useful differential oracle and fallback provider. | C++ build, licensing, larger integration surface; grammar requires separate provider. |
| JS Hunspell-compatible engine | Simpler distribution; useful for limited fallback or diagnostic oracle. | Potential morphology/suggestion differences; worker and benchmark still needed. |

Do not ship multiple engines by default. Select craft-proof only after milestone PF-01 passes. If it fails, document the exact blocker and evaluate a WASM Hunspell alternative behind the same provider contract; do not silently downgrade linguistic behavior or claim equivalence.

## 4. Architecture

    Document model / effective style resolution
                 |
       ProofingSnapshotAdapter (immutable text + spans)
                 |
       ProofingController (per editor, epochs, queue, cache)
                 |
           typed Worker RPC
                 |
       dedicated worker (per editor initially)
                 |
       wasm-bindgen adapter -> craft-proof
                 |
       verified dictionary pairs / user lexicon

    Results -> IssueStore -> range geometry -> editor-only canvas overlay
                        -> context menu / Review pane / F7
    Corrections -> existing editor commands -> history -> invalidation

### Proposed layout

    rust/proofing/
      Cargo.toml
      Cargo.lock
      rust-toolchain.toml
      src/lib.rs
      tests/
      README.md
    src/proofing/
      types.ts
      offsets.ts
      snapshotAdapter.ts
      ProofingController.ts
      IssueStore.ts
      provider.ts
      worker/proofing.worker.ts
      worker/protocol.ts
      worker/WorkerProofingProvider.ts
      dictionaries/manifest.ts
      dictionaries/DictionaryStore.ts
      dictionaries/DictionaryLoader.ts
    src/ui/proofing/
      ProofingOverlay.tsx
      proofingGeometry.ts
      ProofingPane.tsx
      proofingContextMenu.ts
    tests/vitest/__tests__/proofing/
    tests/e2e/proofing.spec.ts
    docs/proofing-implementation-evidence.md

The proposed PF-00 structural decision is a standalone Rust wrapper under rust/proofing/ (its own Cargo.toml, Cargo.lock and toolchain pin), with the JS integration in the existing single-root npm package. Do not introduce npm workspaces for the POC. Use an explicit generated-asset directory and narrowly scoped .gitignore entries; define proofing:wasm:build and proofing:wasm:test scripts with documented outputs rather than retaining misleading rust-core commands. Inspect existing script consumers before retiring legacy aliases. These are proposed locations, not files claimed to exist. Keep core/provider independent of Solid and DOM; isolate Rust from browser-specific editor logic. A standalone npm package (potentially @oasis-editor/proofing-wasm, subject to ownership and publish policy) can be considered after the in-repo integration stabilizes. Initially ship a lazy optional module, not a new npm release pipeline.

## 5. PF-01: Rust/WASM proof of concept

1. Pin the upstream commit, Rust toolchain, wasm-bindgen crate/CLI and lockfile. Record sources and license notices. Use a minimal wrapper crate with cdylib and rlib; avoid pulling in Wordcraft or egui.
2. Build using wasm-pack or cargo build --target wasm32-unknown-unknown plus a matching wasm-bindgen CLI. For the first Portuguese POC, deliberately leave CRAFT_I18N_DIR unset and CRAFT_I18N_REQUIRED off: upstream CI checks this configuration and the crate has a built-in Moby English fallback. Do not fetch craft-i18n or embed every language for the POC. Mark fallback English as unqualified; production English (including dialect quality) requires a separate data/benchmark decision. Pin Rust 1.95 or a verified compatible exact toolchain, matching wasm-bindgen version and lockfile. Use web/ES module bindings compatible with Vite, verify release size and inspect imports. Do not depend on native filesystem, network, OS time, getrandom or threading without explicit browser support.
3. Expose a small API: engine_version, load_dictionary, has_dictionary, check_paragraph, suggest, set_user_words/reset_session and dispose semantics where appropriate. The wrapper validates all payloads, bounds and locales and returns typed errors instead of trapping.
4. Download real VERO pt_BR.aff and pt_BR.dic from an approved pinned source; record hashes, sizes, upstream version and licenses. Test UTF-8 and declared legacy encoding. Use upstream decoder or explicitly validate decoding before calling install_dictionary; never decode ISO-8859-1 as UTF-8 and silently replace bytes.
5. Call craft_proof::pt::install_dictionary with decoded strings and confirm has_dictionary before checking. Upstream hunspell/search.rs::search_tiers returns early for wasm32, so browser filesystem auto-discovery cannot be relied on. Require explicit in-memory installation in each worker and a successful availability check before marking that locale ready. Revalidate availability for each dictionary generation (and after worker restart/reset or a failed install); never infer success from an empty issue list. Options are per call, while dictionaries, user/ignored words and dictionary_generation() are process-wide. Track the actual installed generation in acknowledgments. Check the exact pinned API for English and other locales rather than assuming a generic install function exists.
6. Verify correct and incorrect words, accents (coraçao, saude), seje, compounds, punctuation, legal vocabulary, unknown words and user dictionary. Compare against native Rust results with the same data; compare core acceptance/suggestions with a reference Hunspell fixture where licensing allows.
7. Run browser harness in Chromium, Firefox and WebKit using a worker and production-built assets. Verify no network request contains document text, no main-thread spellchecking, no WASM trap and no false all-correct state when dictionary loading fails.
8. Measure cold and warm initialization, transfer size, peak memory, check latency, suggestion latency and UI responsiveness. Retain raw benchmark JSON, fixture hashes, browser/OS and build provenance.

**Exit:** real Portuguese spelling and suggestions work locally in all three browser engines; reproducible build; reviewed license strategy; acceptable measured budgets or explicit approved exception. Do not begin production UI rollout before this gate.

## 6. WASM boundary and offset contract

Rust issue positions are UTF-8 byte offsets. Oasis's JS strings and current canvas position mapping operate on UTF-16 code units. Treat this conversion as a correctness and data-integrity boundary.

- Define transport offsets as half-open UTF-16 [start, end) in the exact submitted paragraph projection; Rust converts to byte offsets for input spans and converts issue ranges back before returning. One linear boundary map per paragraph is sufficient; avoid repeatedly encoding prefixes.
- Reject invalid span endpoints, surrogate halves, non-character boundaries, reversed ranges and out-of-bounds issues. Ensure replacement never splits a grapheme cluster. Preserve original text for offsets; normalize only for dictionary lookup. Never compute positions against NFC-normalized copies without an explicit reversible mapping.
- Handle combining accents, surrogate pairs, emoji/ZWJ, RTL text, smart apostrophes, soft/nonbreaking hyphens and adjacent runs in tests. If projection excludes objects or tracked deletions, maintain explicit original-to-projected mapping or length-preserving sentinels in the chosen coordinate space.
- Merge adjacent compatible language spans across formatting changes; a word split between bold and regular runs remains one word. **Require a sorted, non-overlapping, contiguous partition covering 100% of the projected paragraph, including whitespace and excluded regions.** An upstream gap defaults to ProofLang::En (or Other under its Vietnamese heuristic). Never remove skipped spans or pass an empty span list for non-empty text. Fill genuinely unspecified language using the configured document fallback; map skipped/unsupported regions to ProofLang::Other and retain their original skip intervals. Reject invalid partitions at both transport and Rust boundaries. Empty text is a distinct valid empty result.
- Upstream check_text_once resolves spelling by word position and grammar by issue start, so Other spans alone do not guarantee exclusion. Post-filter every returned issue whose half-open range intersects a skipped interval or an unsupported/unavailable language boundary; refuse corrections spanning incompatible language or protected boundaries. Mask objects/deletions in the projection using offset-preserving sentinels where appropriate. For mixed-language grammar, require an issue to be wholly inside one compatible language segment (or initially disable mixed-language grammar); test context-sensitive cross-boundary false positives. Explicitly test upstream Vietnamese detection, which can turn English spans into Other, and do not misreport unchecked text as checked.
- Upstream check_text_with always computes spelling; its grammar flag only controls additional grammar rules. For grammar-only mode, filter spelling issues or use a qualified dedicated grammar entry point; assert no spelling marks or suggestions when spelling is disabled.
- Reject results with ranges outside the submitted text or stale epoch. Rust and JS independently validate request bounds and result shapes.

### Locale dispatch contract

| Effective Oasis locale / state | Rust dispatch for the initial qualified set |
| --- | --- |
| pt-BR (and pt only when host explicitly chooses Brazilian fallback) | ProofLang::Pt; require installed pt_BR data. |
| en-US | ProofLang::En; Moby fallback POC only until qualified. |
| en-GB | ProofLang::EnGb; never alias to American English. |
| pt-PT or other unqualified regional Portuguese | Other for 1.0 until its own pack is qualified; upstream from_tag maps European regions to Pack(pt-PT). |
| Explicit unsupported locale / noProof / hidden / object sentinel | Other, preserving original locale and exclusion reason in metadata. |
| Missing language | Resolve document/host fallback explicitly; never call from_tag(None) by accident. |

Use an allowlist of qualified locales rather than allowing upstream from_tag to silently select a dictionary or Pack for arbitrary valid tags. Preserve canonical Oasis locale in returned metadata/cache keys; upstream ProofLang::tag/code collapse several built-in variants (e.g. English) to a primary language, so they cannot be used alone as a dialect-aware cache key. Record separate coverage for spelling and grammar when their readiness differs.

Proposed worker protocol (illustrative, versioned):

    type CheckRequest = {
      protocol: 1; requestId: number; editorId: string;
      documentEpoch: number; paragraphKey: string; textVersion: number;
      dictionaryGeneration: number; optionsGeneration: number;
      text: string; spans: { start: number; end: number; lang: string; skip: boolean }[];
      listItem: boolean; spelling: boolean; grammar: boolean;
    };
    type ProofIssue = {
      start: number; end: number; kind: "spelling" | "grammar";
      language: string; message: string; ruleId?: string;
      suggestions?: string[]; // lazy for spelling, bounded for grammar
    };
    type CheckReply = {
      protocol: 1; requestId: number; editorId: string;
      documentEpoch: number; paragraphKey: string; textVersion: number;
      dictionaryGeneration: number; optionsGeneration: number;
      issues: ProofIssue[]; status: "ok" | "partial" | "unavailable" | "error";
      coverage: { start: number; end: number; language: string;
        spelling: "checked" | "skipped" | "unavailable";
        grammar: "checked" | "skipped" | "unavailable" }[];
    };

Additional messages: init/ready, loadLanguage/unload (where supported), configure, suggest, setLexicon, cancel/supersede and shutdown. Use discriminated unions and bounded plain data, no callbacks over postMessage. Never trust an issue ID alone to apply an edit; keep a source snapshot fingerprint and expected source text.

## 7. Dictionaries, licensing and offline operation

### Manifest and provider

Use a versioned manifest containing normalized BCP-47 locale, pack version, source revision, asset URLs, encoding, byte lengths, SHA-256 per asset, SPDX expression and full notices/attribution. Pin all assets; no floating master URLs in production. Start with pt-BR VERO and one approved English variant, then qualify further packs. The host may provide an approved local manifest or dictionary bytes. Distinguish unsupported locale, not installed, loading, ready, corrupt/unreadable and quota/network failure in UI and API.

Default to same-origin static assets, configurable for institutional offline deployments; never contact a third party to spellcheck. External dictionary download, if allowed, is explicit or host-configured and sends only asset requests. Hashes verify integrity, not trust in an untrusted manifest; trusted manifests come from application configuration/release artifacts. No executable dictionary payload.

Store verified raw bytes in IndexedDB keyed by locale/version/hash, not a mutable unversioned filename. Atomic commit only after size, hash, decoding and engine initialization succeed. Retain previous working version until replacement passes. Handle private browsing/storage denial with memory-only fallback; permit cache clearing. Limit download/decoded size, number of loaded dictionaries and total memory; validate ZIP entries if packs are archives (prefer individual files initially). Do not fetch arbitrary paths from DOCX language tags.

### License checklist (release blocker)

- Verify craft-libs MIT/Apache notices, exact revision and transitive Rust crate licenses; include corresponding notices.
- VERO and other dictionaries have independent licensing terms. Inspect the actual pinned source files and notices; Wordcraft docs mention LGPL/MPL for VERO but this is not a legal conclusion for every artifact or derivative.
- Confirm obligations for redistributing .aff/.dic and compiled/modified assets, source availability and notices. Avoid embedding third-party dictionaries into the WASM binary by default. If redistribution is not cleared, support host-provided data or an explicit download path approved by the maintainer.
- Publish a third-party notice inventory and asset provenance; check license obligations for any generated dictionary subset or benchmark corpus too.
- Do not package PGE-specific vocabulary or real legal documents in the public repository. Use synthetic fixtures and a host-supplied lexicon.

## 8. Document snapshot, scheduling and invalidation

Build proofing snapshots outside render/paint, from existing model traversal and effective style resolution. A key contains document identity, story/editing zone, stable paragraph ID and, when required, owner identity (table cell, header/footer, note, text box). Render occurrences may repeat a logical paragraph (repeated headers, page fragments), but checking happens once per logical paragraph. Do not key only by screen/page index.

Phase 1 supports ordinary body paragraphs and table cells; add headers, footers, notes, text boxes and split columns only after verifying their traversal and editing semantics. Unsupported stories must remain explicitly unqualified, not reported as fully checked.

Resolve language from effective run properties (including style inheritance and document defaults) and configured fallback for genuinely unspecified text. Do not use UI locale as an override for explicit document language. Preserve East Asia/bidi tags and choose language according to actual script where supported; unknown locales are unchecked, not assumed Portuguese. Respect effective noProof, hidden text, protected/field code semantics, tracked deleted text and inline objects. Initially skip hyperlinks/URLs, numeric codes and configurable all-caps acronyms, matching conservative upstream behavior. Review visible field results and structured controls only when safely mapped and editable. Never alter protected content.

- Use a per-editor controller with document epoch, paragraph text/style version, dictionary generation, options generation and worker generation.
- Debounce dirty paragraphs (initial target 200–300 ms after typing); immediately prioritize completed words, explicit F7 and viewport changes. Never block the input handler.
- During IME composition, defer checking of affected spans; hide stale overlapping marks immediately. Resume after compositionend and settled model update. Suppress spelling marks overlapping the actively typed word until boundary/caret departure, without hiding unrelated paragraph issues.
- Prioritize visible paragraphs and current story; bounded batches for offscreen scanning. F7 may explicitly request the next unchecked paragraph; do not report completion while coverage is incomplete.
- Invalidate only edited paragraphs/affected style inheritance; on undo/redo, import, document swap, language/noProof, dictionary or option changes, recompute affected keys and reject old replies. Geometry-only changes (zoom, page reflow) reproject cached ranges, not recheck text.
- Coalesce duplicate requests; latest version wins. Cancel queued work, bound in-flight work and ignore stale replies. A synchronous WASM call cannot be interrupted by a message; worker termination is the hard recovery path for a stuck job.
- Cap paragraph size (initial 100,000 UTF-8 bytes, align upstream) and token length; report skipped/partial coverage instead of splitting blindly through words. Limit issues per paragraph, scan batches, suggestion count (six), cache entries/bytes and response size. Tune caps after PF-01.
- Do not log raw text, misspelled words, dictionary entries or suggestions in production telemetry.

## 9. State isolation, correction and public API

craft-proof exposes process-wide user/ignored words. Initially isolate one worker/WASM instance per editor to avoid cross-document and cross-tenant leakage. A host may deliberately share personal dictionary persistence through an explicit namespace, but Ignore All remains session/document-scoped per policy, not a global side effect. Confirm upstream reset/remove operations; if reliable reset is unavailable, recreate the worker when a session changes. Do not use a shared singleton before isolation tests and memory benchmarks pass.

The IssueStore is transient and observable, not serialized document state. Store only current issues and coverage by logical paragraph; no history entries or dirty flags for detection, zoom, ignore or dictionary actions. Ignore Once suppresses a single current occurrence until its text changes or explicit recheck. Ignore All suppresses the normalized word for a defined session scope and locale. Add to Dictionary persists only with host/user permission; namespace by user/tenant/locale, validate input and offer removal. Personal dictionaries should be exportable/clearable; never auto-send them to a server.

Corrections use one existing typed editor transaction: resolve range from current paragraph key, validate text/version/language/permissions, replace source range while preserving appropriate formatting and selection, honor tracked changes and content-control restrictions. Undo/redo must restore document text and trigger rechecking. Define deterministic formatting inheritance for replacements spanning runs; test no accidental flattening of styles, hyperlinks, bookmarks, revisions or controls. If mapping is unsafe, refuse with a recoverable stale/unsupported status. Replace All is a later feature with preview, per-occurrence validation and a single atomic transaction, not a blind string replace.

Suggested public surface (proposal, not present API):

    const client = createOasisEditor(host, {
      proofing: { enabled: true, defaultLanguage: "pt-BR",
        spelling: true, grammar: false, dictionaryManifest: manifest }
    });
    await client.ready;
    await client.proofing.loadLanguage("pt-BR");
    const report = await client.proofing.checkText("O autor apresentou a contestaçao.", "pt-BR");
    const fixes = await client.proofing.suggest({ word: "contestaçao", language: "pt-BR" });
    await client.proofing.addWord("litisconsorcial", "pt-BR");
    client.proofing.configure({ grammar: true });

Provide status, configure, checkDocument/checkText, listIssues, suggest, applySuggestion, ignoreOnce, ignoreAll, add/removeWord and subscribe/unsubscribe. Async methods return typed status/errors; sync UI commands dispatch requests through the same controller. Specify cancellation and disposal, events and default behavior in docs/client-api.md and docs/plugin-api.md when implemented. Keep existing clients source-compatible. A custom provider contract should support loadLanguage/check/suggest/dispose and advertise capabilities (spelling, grammar, locale); host extensions must not bypass validation or protections.

## 10. Canvas geometry and rendering

Prefer a dedicated editor-only annotation layer driven by the same immutable CanvasLayoutSnapshot used for selection/hit testing. If the existing page painter offers a clean transient annotation pass, reuse it instead after verifying PDF/print/export separation. Do not use native spellcheck on the hidden IME textarea or offscreen contenteditable; disable native spellcheck where needed to prevent duplicate markings.

Map every issue range to visible line segments using paragraph offsets, slots, baselines, fragments and actual page/column/cell occurrence. Clip per line/page, account for zoom/DPR exactly once, and use baseline/descent metrics rather than estimating from string length. Handle wrapped text, justification, tabs, soft hyphens, RTL visual order, mixed fonts, superscript, rotated/vertical or unsupported layout (skip until qualified), and repeated headers. Do not draw across inline objects, whitespace not part of the issue, page gaps or protected/hidden runs. Split discontiguous visual ranges into separate strokes.

Draw red wavy spelling marks and distinct blue grammar marks with accessible non-color cues in menus/pane. Keep them visible without obscuring selection/caret; document layer ordering and clipping. Geometry follows logical text, never the animated caret. Paint only visible pages; coalesce repaint requests, avoid per-character remeasurement and avoid full canvas/layout rebuild on dictionary updates. Theme, zoom, resize, scroll and virtualized pages must work with unchanged issue ranges.

Marks are presentation-only: no effect on line metrics, pagination, hit testing, exported PDF/HTML, print, DOCX run formatting, document dirty state or review change history. Compare with feature disabled, including output hashes where deterministic or semantic/render comparisons otherwise. Do not persist red/blue wavy underlines as user formatting.

## 11. UI and accessibility

### Context menu and review pane

Extend existing context menu at the actual hit-tested logical text position, not current caret or native selection alone. Show bounded suggestions for current spelling issue, localized explanation for grammar, Ignore Once, Ignore All, Add to Dictionary and language/no-proof actions when appropriate. Keep ordinary clipboard/table actions. When no issue exists, preserve existing behavior. Show pending suggestions without blocking menu opening; discard results if menu closes or target changes. Apply corrections through the typed transaction and restore focus safely. Test right click, keyboard context menu, touch alternatives, outside dismissal, Esc, nested portals and stacking above ruler/Canvas/Balloon.

Add Review > Spelling & Grammar and F7; use existing ribbon and side-pane conventions, not a competing global pane. Show issue, sentence context (bounded), suggestions, ignore actions, count/status, Next and Check Again. Select and scroll to issue via existing selection/navigation APIs; wrap once per active story where appropriate; never loop indefinitely on Ignore Once. Report missing language data and unchecked areas separately from no errors. Handle correction, deletion, selection/document change and worker failure while the pane is open. Close/dispose on shell/runtime teardown.

Expose commands in Document, Inline and Balloon more-options menus via registry; preserve compact ribbon layout. No duplicate IDs in measurement clones. Localize labels/status in English and pt-BR and provide fallback for other UI locales. Add keyboard navigation, focus return, accessible names, live announcements for status/completion (not every keystroke), screen-reader friendly issue navigation and high-contrast behavior. Test read-only view: policy may allow inspection but editing actions disabled. Do not add a global F7 handler that conflicts with the host or browser when editor is inactive.

### Language settings and document metadata

Status bar shows active text language and availability; mixed selection displays mixed state. Language picker sets the selection/typing language through existing commands or a new typed core command; changing UI language does not rewrite document languages. Offer Do Not Check Spelling or Grammar as actual w:noProof authoring; explicit false must override inherited true. Persist user preferences separately from document metadata and honor host configuration. Provide download progress, retry, remove dictionary and offline states. Use native browser accessibility patterns and existing theme tokens.

## 12. OOXML, autocorrect and hyphenation boundaries

- Existing w:rPr/w:lang (val, eastAsia, bidi) and w:noProof model/import/export are the basis. Audit direct, paragraph/character style, docDefaults, table-style inherited properties and explicit false. Add source-preserving round-trip fixtures; do not duplicate or drop unrelated XML on editing language.
- Audit relevant document settings such as hideSpellingErrors, hideGrammaticalErrors and proofState before implementing. Preserve unsupported settings via existing OPC preservation mechanisms; do not claim full authoring support until tested. Treat cached proof status as advisory, not authoritative. Never emit w:proofErr or proofing annotations as authored formatting merely because a local issue exists.
- Verify HTML lang mapping if supported; do not silently expand semantic HTML import/export in the first milestone. Normal spelling UI preferences and local lexicons do not belong in DOCX.
- AutoCorrect is separate from spelling suggestions: a later opt-in feature with explicit per-language replacement lists, undoable word-boundary transactions, IME safety and exceptions for legal abbreviations/identifiers. Never apply English autocorrect rules to Portuguese.
- Hyphenation already works through Hypher (Portuguese/English), with OOXML document settings and composer integration. Keep it synchronous and unchanged in Proofing 1.0. Later compare craft-proof patterns with existing fixtures and Word/Wordcraft geometry; an asynchronous worker cannot be inserted into synchronous layout without precomputed cache and deterministic fallback. Adopt only if evidence shows improvement, with no transient repagination during typing and no change to saved text.

## 13. Packaging, build and security

- Add reproducible Rust build scripts and a dedicated CI job (proposed .github/workflows/proofing-wasm.yml). Pin the Rust toolchain and wasm32 target, cache Cargo registry/git/target by OS, target, lockfile and toolchain, and pin the matching wasm-bindgen CLI; do not cache unverified dictionary downloads. Test the minimal no-CRAFT_I18N_DIR build and separately the release data configuration when selected. Retire or migrate obsolete root Rust scripts/ignore rules in PF-00 after checking consumers. Generate wasm-bindgen JS/types/binary in a documented output path. Lock toolchain and dependencies; verify build from clean checkout. Decide whether to commit generated artifacts only after review; do not require consumer applications to install Rust.
- Ship WASM and worker URLs using Vite-compatible asset resolution (including GitHub Pages /oasis-editor/ base). Test ESM, UMD/standalone, React/Vue adapters and npm tarball installation from a clean sample host. PF-03 must explicitly exercise the published UMD bundle (not only a Vite source import) and dist-app under the Pages subpath, including worker creation, actual WASM fetch and pt-BR dictionary installation. If UMD requires an injected worker factory/asset URL, document and test that path as part of the supported contract; do not claim automatic UMD support without proof. Avoid copying an existing import.meta URL pitfall into UMD; allow explicit asset/worker factory override where a format cannot resolve URLs automatically. SSR import must not instantiate Worker or access window/IndexedDB until client initialization.
- Verify MIME application/wasm, streaming/fallback loading, CSP worker-src/script-src and WASM policies. Document self-hosting, restrictive CSP, bundler integration, base URLs and offline operation; no blanket CSP relaxation or unsafe-eval suggestion. No SharedArrayBuffer prerequisite.
- Validate untrusted dictionary bytes, malformed affix files, oversized input, excessive suggestions and unexpected worker messages. Use pinned assets, Rust parser tests/fuzzing, bounded memory, watchdog timeout/recovery and sanitized diagnostics. Render suggestion strings as text, never HTML.
- Feature disabled/unavailable must leave editor fully usable. Worker errors become recoverable status, not unhandled rejections; bounded retry and backoff; cancellation and termination on disposal. No silent permanent loading.
- Zero document-content network traffic in built-in provider. Hosts supplying remote providers must explicitly opt in and document their own data handling; no remote fallback by default.

## 14. Performance budgets and evidence

Initial acceptance targets, **not measured results**. Rebaseline after PF-01 with machine specs, browser versions, dictionary version, document size, warm/cold conditions and sample counts.

| Metric | Provisional target / measurement |
| --- | --- |
| Feature off | No worker/WASM/dictionary requests; no proofing work on keystrokes; no regression in existing startup and typing benchmarks. |
| Main-thread scheduling | p95 <= 2 ms per affected edit on reference desktop, excluding existing editor work. No proofing-caused long task over 50 ms. |
| Warm check | p95 <= 30 ms for a 1 KB paragraph; p95 <= 120 ms for 10 KB, worker-only, pt-BR. |
| Suggestions | p95 <= 150 ms for common typos; bounded timeout for worst-case inputs; measure slow dictionary scan separately. |
| Visible feedback | p95 <= 500 ms after word completion, including debounce and render, warm engine. |
| Cold local init | target <= 2 s from verified cached bytes on desktop; report slow device and network download separately. |
| WASM size | target <= 2 MiB compressed (engine + glue, dictionaries excluded); report actual sizes and justify deviations. |
| Memory | initial target <= 128 MiB for one loaded pt-BR worker; document peak linear memory and multi-editor cost; cap and recover safely. |
| Large document | 100 pages / 50k words synthetic fixture; viewport-first feedback, cancellation and bounded cache; no full-document scan on each keystroke. |
| Geometry | <= 1 CSS px endpoint error against layout reference under tested zoom/DPR; no clipping across page boundaries. |

Benchmarks should capture p50/p95/max, cold/warm, worker parse/check/suggest time, round-trip latency, render cost, bytes and cache hit rate. Include long words, repeated invalid words, many language spans, rapidly changing text and dictionary switching. Avoid assertions based solely on fixed sleeps; use deterministic worker mocks and event-driven browser synchronization. Track correctness and performance separately; never weaken a correctness assertion to pass flaky CI.

## 15. Qualification matrix

| Layer | Mandatory cases |
| --- | --- |
| Rust unit + native/WASM differential | real VERO fixture, affixes, accents, compounds, case, invalid/unavailable dictionaries, legacy encodings, Unicode, malformed input, deterministic suggestion bounds, grammar rules. |
| TS unit | offset conversion both directions; spans across styles; projection mapping; key/version/generation; cache and queue; stale results; cancellation; storage fallback; session isolation; worker message validation. |
| Core commands | replacement with styles, undo/redo, selection, protected range, tracked revisions, no-proof/language change, dirty-state invariants. |
| OOXML | explicit and inherited w:lang/noProof, false override, regional/script tags, original XML preservation, round-trip changed text and language, no leaked proofing decoration. |
| Canvas geometry | wrapped/multipage text, tables, columns, repeated headers, zoom 50/100/200%, DPR 1/2, justified/RTL/Unicode, selection/caret overlap, hidden/deleted content and object gaps. |
| Browser | Chromium, Firefox, WebKit; three shells; real worker/WASM/assets; context menu, F7, corrections, ignore, dictionary, IME, keyboard/touch, outside dismiss, dark theme, reload, no network text. |
| Lifecycle/faults | document switch mid-request, worker crash/timeout, stale results, missing/corrupt dictionaries, storage denial, offline cached restart, multiple editors/users, unmount/recreate. |
| Packaging | clean npm consumer, Pages subpath, ESM/adapters/UMD as applicable, SSR import, restrictive CSP and self-hosted assets. |
| Regression | existing caret lifecycle, selection, tables, ribbon audits, OOXML preservation, PDF/print/export, pagination and startup. |

Synthetic Portuguese fixtures: "O autor apresentou a contestaçao."; "A saude é um direito."; "Ele ele apresentou o pedido."; "O autor , entretanto, recorreu."; valid "Nos termos do art. 5º, o direito é assegurado."; identifiers such as PGE-RJ, STF, CNJ and process numbers; a valid word split by formatting, emoji before a typo, combining accent, repeated header and protected content. Assert expected results using pinned engine/data; avoid assuming every legal word is absent from VERO. Use deliberately synthetic custom vocabulary to test add/remove. Include negative corpus and measure false positives, not only typo recall.

Browser tests must assert actual pixels or geometry/annotation state and real text changes, not merely element existence. Retain screenshots (light/dark, three shells, popup above ruler, wrapped marks, F7), traces on failure and benchmark JSON. Keep source and CI evidence in docs/proofing-implementation-evidence.md with exact commit, environment and test command. Never infer Safari desktop parity solely from Linux headless WebKit.

## 16. Delivery roadmap and independently reviewable slices

| ID | Work package | Depends on | Acceptance / deliverable |
| --- | --- | --- | --- |
| PF-00 | Inventory, licensing and design ADR | none | Correct paths; decide standalone rust/proofing layout, legacy script migration and ignore rules, exact toolchain/cache, locale allowlist and full-span offset ADR; pin VERO source/hash/license and approve fixture/notice strategy. |
| PF-01 | Rust/WASM pt-BR POC | PF-00 | Minimal build without CRAFT_I18N_DIR, explicit dictionary installation and generation readiness, full-span/noProof boundary fixtures, real browser worker and VERO data, native/WASM differential, per-worker and multi-editor memory benchmarks. Go/no-go engine decision. |
| PF-02 | Typed contracts and offset/snapshot adapter | PF-01 | Pure TS tests; mixed runs, Unicode and noProof validated; no UI. |
| PF-03 | Worker provider, dictionary manager and storage | PF-01, PF-02 | Lazy loading, verified bytes, offline, status, failure recovery, no content network traffic. |
| PF-04 | Per-editor controller and IssueStore | PF-02, PF-03 | Incremental invalidation, bounded queue/cache, IME, document/version isolation, deterministic tests. |
| PF-05 | Editor-only annotation geometry | PF-04 | Red marks in ordinary body/table paragraphs, no layout or export regressions, cross-browser geometry evidence. |
| PF-06 | Typed correction and lexicon actions | PF-04 | Undo/redo, protection, revisions, stale rejection, scoped ignore/personal dictionary; core tests before UI. |
| PF-07 | Context menu + three-shell access | PF-05, PF-06 | Suggestions and actions, keyboard/touch, portals/stacking, localized UI, actual browser tests. |
| PF-08 | Review pane, F7, language/noProof commands | PF-06, PF-07 | Story navigation, missing pack status, accessible pane, OOXML round trips. |
| PF-09 | Conservative grammar | PF-04–08 | Separate opt-in, blue marks, Portuguese rule fixtures and false-positive evaluation. |
| PF-10 | Broaden coverage and distribution | PF-08 | Headers/footers/notes/text boxes as individually qualified, English variants, npm consumer and offline assets. |
| PF-11 | Final qualification and rollout | PF-09, PF-10 | Performance budgets, all gates, docs, evidence, opt-in rollout then explicit default decision. |
| PF-12 | Follow-up: autocorrect and hyphenation comparison | PF-11 | Independent ADR/benchmark; no changes to 1.0 layout or automatic corrections without approval. |

For each slice: open issue with exact scope and acceptance criteria, commit core/tests first, integration second, update evidence, run required checks, and verify exact-head CI before advancing. No blanket multi-file rewrite; no removal of failing tests. Follow the current main/release workflow policy and use a feature branch/PR if a long-running change overlaps publishing.

### CI and rollout gates

- Existing npm run typecheck, lint on changed files, npm test, npm run audit:ribbon and npm run audit:ribbon:icons where relevant; regenerate the pinned icon inventory only when intentionally required. Existing OOXML and caret qualification must stay green.
- Rust format/clippy/test, locked WASM release build, wrapper tests and browser harness on real assets; fail for unsupported or missing required dictionaries rather than accepting all words.
- Dedicated proofing browser qualification across Chromium/Firefox/WebKit and a compact production smoke case in the deploy workflow once the feature enters the demo.
- First release behind explicit configuration/feature flag, demo opt-in with synthetic text and clear language status. Default activation only after recorded performance, privacy, accessibility and license review; institutional integrations can enable with a private lexicon. Rollback by disabling provider/flag without reverting document edits or metadata. Maintain a compatibility path for saved language/noProof properties independently of proofing availability.

## 17. Risks and decisions to resolve

| Risk | Mitigation / decision |
| --- | --- |
| WASM builds but runtime fails in browser | PF-01 gate uses real dictionary and worker, native differential; fallback provider decision documented. |
| Global Rust lexicon leakage | Per-editor instance, scoped lexicon, explicit reset or worker recreation; concurrency tests. |
| UTF-8/UTF-16 mismatch corrupts replacements | Boundary conversion, snapshot validation, Unicode/grapheme fixtures; reject stale/invalid edits. |
| Dictionary licensing/distribution | Separate assets, pinned sources, reviewed notices/obligations; host-provided path until cleared. |
| Large dictionary or pathological suggestions | Lazy loading, resource bounds, cancellation, worker watchdog, measured budgets. |
| Incorrect legal/technical warnings | Configurable skip policies and private lexicon; conservative rules; no automatic replacements. |
| Canvas/layout/export regression | Annotation-only pass, existing geometry, no layout feedback; visual/export parity tests. |
| Unsupported stories/languages mistaken for clean text | Explicit coverage/status; separate unavailable/unchecked from checked/no issues. |
| Bundler/CSP/worker URL issues | Clean consumer smoke tests, asset overrides, self-hosted instructions, no mandatory shared memory. |
| Upstream drift | Pinned dependency, periodic deliberate upgrades with corpus/benchmark diff, maintain minimal adapter. |

Open decisions for PF-00/PF-01: exact VERO revision and license approval; English data source and whether embedded English fallback is sufficient; package naming and publish ownership; initial supported stories; default preferences and per-tenant personal dictionary retention; measured budgets and worker isolation trade-off; whether to use wasm-pack or a direct cargo/wasm-bindgen pipeline. Do not conflate these proposed choices with features already shipped.

## 18. Definition of done (Proofing 1.0)

- [ ] pt-BR and declared English variants check locally in the shipped browser worker using pinned, verified data.
- [ ] All supported stories/regions have documented coverage; missing dictionary never displays a false all-clear.
- [ ] Correct issue geometry, selection-safe corrections, undo/redo, F7 and context menu in all three shells.
- [ ] Language/noProof inheritance and DOCX preservation pass; no annotations leak into export or change pagination.
- [ ] Keyboard, IME, dark theme, accessibility, offline, fault recovery, multiple instances and disposal qualified.
- [ ] Document text stays local; no hidden remote service or telemetry; license notices and provenance shipped.
- [ ] Reproducible build, clean npm/Pages consumption and CI qualification on exact release head.
- [ ] Benchmarks and screenshots retained; remaining limitations and any budget exceptions explicitly documented.
- [ ] Public client/plugin documentation and user-facing setup/disable/uninstall instructions complete.

The next implementation action is PF-00 followed by PF-01, not integrating a toolbar button backed by an unqualified dictionary engine. PF-00 is not completed by this review: VERO pin/hash/license approval, script migration, exact build tooling and test evidence remain deliverables.
