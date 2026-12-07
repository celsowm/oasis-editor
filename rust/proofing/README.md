# `oasis-proofing-wasm`

Isolated Rust/WASM proofing engine for Oasis Editor. This crate is a thin
`wasm-bindgen` adapter over the pinned [`craft-proof`](https://github.com/storytold/craft-libs)
library. It contains no Oasis document model, layout, selection, history or
OOXML code; the editor remains authoritative.

**Status:** PF-01 engine qualified; the editor integration is opt-in and enabled
by the first-party demo for pt-BR plus the built-in English fallback.

## Toolchain

| Component | Pin |
| --- | --- |
| Rust | `1.95.0` (`rust-toolchain.toml`) |
| Target | `wasm32-unknown-unknown` |
| wasm-bindgen crate and CLI | `0.2.130` |
| craft-libs | `ad10c35ae545f0fb816364381a1a8154012b2359` |

The build deliberately leaves `CRAFT_I18N_DIR` and `CRAFT_I18N_REQUIRED` unset.
Portuguese spelling comes only from an explicitly installed Hunspell pair;
English uses the crate's built-in Moby fallback and is reported as unqualified.

## Commands

Run from the repository root:

```sh
npm run proofing:dictionary     # verify/download pinned VERO pt-BR into .cache/
npm run proofing:wasm:build     # cargo build + wasm-bindgen --target web into pkg/
npm run proofing:wasm:test      # native tests, wasm build, Node contract, differential
npm run proofing:wasm:browser   # Playwright: Chromium, Firefox and WebKit workers
```

`pkg/` and `.cache/` are gitignored. The first-party demo may distribute the
unmodified, hash-verified dictionary with its source-form files and notices; the
npm package does not bundle it. See
[`docs/proofing-dictionary-provenance.md`](../../docs/proofing-dictionary-provenance.md).

## API

Every exported function returns a JSON string. Failures are typed
`{ "ok": false, "error": { "code", "message" } }` values, not WASM traps.

- `api_version`, `engine_info`
- `load_dictionary(locale, affBytes, dicBytes)`, `dictionary_status(json)`
- `check_paragraph(json)`, `suggest(json)`
- `add_word`, `remove_word`, `ignore_word`, `reset_session`
- `init_panic_hook`

`check_paragraph` accepts a complete, sorted, contiguous UTF-16 half-open span
partition covering 100% of the paragraph. Spans marked `skip` (for `w:noProof`)
or with unsupported languages are reported as skipped/unavailable, never as
checked. See [`docs/proofing-adr.md`](../../docs/proofing-adr.md) for the full
offset and locale contracts.
