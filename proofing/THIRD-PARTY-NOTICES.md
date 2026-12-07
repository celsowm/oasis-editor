# Proofing third-party notices

**Status:** Strategy recorded; Rust inventory verified at PF-01. Regenerate it from
the committed `rust/proofing/Cargo.lock` before any release. The first-party
demo is approved to serve the unmodified VERO pack with its source-form files and
notices; the npm tarball remains dictionary-free.  
**Updated:** 2026-12-07 (first-party demo distribution).

This inventory covers the proofing engine only. It does not change the Oasis Editor
root license (MIT) or the notices of unrelated dependencies.

## Direct components

| Component | Version / revision | License (declared) | Obligations / status |
| --- | --- | --- | --- |
| craft-libs / `craft-proof` | git `ad10c35ae545f0fb816364381a1a8154012b2359` | MIT OR Apache-2.0 | Include the MIT or Apache-2.0 notice and retain the license text. Confirm transitive crates from `Cargo.lock`. |
| `wasm-bindgen` (crate and CLI) | `0.2.130` | MIT OR Apache-2.0 | Generated JS/TS glue includes the upstream header; retain it in the built asset. |
| VERO `pt_BR.aff` / `pt_BR.dic` | LibreOffice dictionaries `79195b0`, VERO 3.2 | LGPLv3 and MPL (unversioned) | **Approved for the first-party demo only.** Served unmodified with both upstream READMEs, source-form `.aff`/`.dic`, MPL-2.0/LGPL-3.0/GPL-3.0 texts and the pinned upstream URL. Not included in the npm tarball. See [proofing-dictionary-provenance.md](proofing-dictionary-provenance.md). |

## Rust dependency inventory (PF-01)

Generated with `cargo metadata --locked --format-version 1` from the committed
`rust/proofing/Cargo.lock`. Every entry declares an OSI-approved license; no
"unknown" license remains. The root crate (`oasis-proofing-wasm`) is MIT, matching
the repository.

| Crate | Version | Declared license |
| --- | --- | --- |
| `adler2` | `2.0.1` | 0BSD OR MIT OR Apache-2.0 |
| `bumpalo` | `3.20.4` | MIT OR Apache-2.0 |
| `cfg-if` | `1.0.5` | MIT OR Apache-2.0 |
| `console_error_panic_hook` | `0.1.7` | Apache-2.0/MIT |
| `craft-proof` | `0.1.0` (git `ad10c35`) | MIT OR Apache-2.0 |
| `equivalent` | `1.0.3` | Apache-2.0 OR MIT |
| `hashbrown` | `0.17.2` | MIT OR Apache-2.0 |
| `indexmap` | `2.14.2` | Apache-2.0 OR MIT |
| `itoa` | `1.0.19` | MIT OR Apache-2.0 |
| `log` | `0.4.35` | MIT OR Apache-2.0 |
| `memchr` | `2.8.3` | Unlicense OR MIT |
| `miniz_oxide` | `0.9.1` | MIT OR Zlib OR Apache-2.0 |
| `oasis-proofing-wasm` | `0.1.0` (path) | MIT |
| `proc-macro2` | `1.0.107` | MIT OR Apache-2.0 |
| `quote` | `1.0.47` | MIT OR Apache-2.0 |
| `rustversion` | `1.0.23` | MIT OR Apache-2.0 |
| `serde` | `1.0.229` | MIT OR Apache-2.0 |
| `serde_core` | `1.0.229` | MIT OR Apache-2.0 |
| `serde_derive` | `1.0.229` | MIT OR Apache-2.0 |
| `serde_json` | `1.0.154` | MIT OR Apache-2.0 |
| `serde_spanned` | `1.1.3` | MIT OR Apache-2.0 |
| `syn` | `3.0.10` | MIT OR Apache-2.0 |
| `tinyvec` | `1.13.3` | Zlib OR Apache-2.0 OR MIT |
| `toml` | `1.2.3+spec-1.1.0` | MIT OR Apache-2.0 |
| `toml_datetime` | `1.1.3+spec-1.1.0` | MIT OR Apache-2.0 |
| `toml_parser` | `1.1.7+spec-1.1.0` | MIT OR Apache-2.0 |
| `toml_writer` | `1.2.0+spec-1.1.0` | MIT OR Apache-2.0 |
| `unicode-ident` | `1.0.27` | (MIT OR Apache-2.0) AND Unicode-3.0 |
| `unicode-normalization` | `0.1.26` | (MIT OR Apache-2.0) AND Unicode-3.0 |
| `wasm-bindgen` | `0.2.130` | MIT OR Apache-2.0 |
| `wasm-bindgen-macro` | `0.2.130` | MIT OR Apache-2.0 |
| `wasm-bindgen-macro-support` | `0.2.130` | MIT OR Apache-2.0 |
| `wasm-bindgen-shared` | `0.2.130` | MIT OR Apache-2.0 |
| `winnow` | `1.0.5` | MIT |
| `zmij` | `1.0.23` | MIT |

## Build-time data

PF-01 builds without `CRAFT_I18N_DIR`, so no SCOWL, hyphenation pattern or
language-pack data from craft-i18n is fetched or embedded by this crate.

The `craft-proof` crate does compile in its English fallback files at the pinned
revision: `crates/proof/data/en-words.dic` (Grady Ward, Moby Hyphenator II,
Project Gutenberg eBook #3204, **public domain**) and
`crates/proof/data/en-extra.txt` (craft-libs/WordCraft contributors,
MIT OR Apache-2.0). The upstream `ATTRIBUTION.md` records this. English results
remain unqualified and no English release claim is made by PF-01.

## Notice strategy

1. `rust/proofing/Cargo.lock` is committed and builds with `--locked`.
2. A release job generates the full dependency/license inventory from the lockfile
   and the registry metadata, and fails if a license is missing or unapproved.
3. The built WASM artifact keeps the wasm-bindgen header; the npm/Pages release
   includes a third-party notices file generated from that inventory.
4. The npm package does not bundle VERO bytes. The first-party demo serves the
   verified pack from `dist-app/proofing/`, keeps the source-form `.aff`/`.dic`
   and upstream READMEs together, and links the license texts and revision in
   `public/proofing/NOTICE.txt`. Other hosts must review their own distribution.
5. Benchmark corpora derived from dictionary entries are treated as dictionary
   derivatives and are not committed.
6. PGE-specific vocabulary and real legal documents never enter this repository or
   its fixtures.

## PF-00/PF-01 outcome

The pin, hashes, Rust dependency inventory and license statements are recorded;
the VERO redistribution decision is explicitly **pending**. PF-01 benchmarks
locally with the hash-verified cache, but no artifact produced by PF-01 is approved
for public distribution with bundled VERO data.
