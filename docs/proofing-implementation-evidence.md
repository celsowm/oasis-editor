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

_Pending execution._

Required evidence before the go/no-go decision:

- minimal build with `CRAFT_I18N_DIR` unset;
- explicit dictionary installation + generation readiness;
- full-span/noProof/Unicode boundary fixtures;
- real browser worker with the pinned VERO data in Chromium, Firefox and WebKit;
- native/WASM differential;
- per-worker and multi-editor memory benchmarks;
- raw benchmark JSON, screenshots and environment recorded below.
