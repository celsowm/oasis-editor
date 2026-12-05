# Proofing third-party notices (draft, PF-00)

**Status:** Strategy recorded. The Rust dependency inventory must be regenerated from
the committed `rust/proofing/Cargo.lock` before any distribution; entries marked
"pending lock verification" are not release claims.  
**Updated:** 2026-12-05.

This inventory covers the proofing engine only. It does not change the Oasis Editor
root license (MIT) or the notices of unrelated dependencies.

## Direct components

| Component | Version / revision | License (declared) | Obligations / status |
| --- | --- | --- | --- |
| craft-libs / `craft-proof` | git `ad10c35ae545f0fb816364381a1a8154012b2359` | MIT OR Apache-2.0 | Include the MIT or Apache-2.0 notice and retain the license text. Confirm transitive crates from `Cargo.lock`. |
| `wasm-bindgen` (crate and CLI) | `0.2.130` | MIT OR Apache-2.0 | Generated JS/TS glue includes the upstream header; retain it in the built asset. |
| VERO `pt_BR.aff` / `pt_BR.dic` | LibreOffice dictionaries `79195b0`, VERO 3.2 | LGPLv3 and MPL (unversioned) | **Not approved for redistribution.** POC uses a hash-verified local cache only. See [proofing-dictionary-provenance.md](proofing-dictionary-provenance.md). |

## Transitive Rust crates

Resolved from `craft-proof` at the pinned revision. Final versions and checksums are
fixed by `rust/proofing/Cargo.lock`; the release job must produce this table with
`cargo metadata --locked` and review each license field.

| Crate | Declared need | Expected license | Status |
| --- | --- | --- | --- |
| `log` | `0.4` | MIT OR Apache-2.0 | Pending lock verification |
| `miniz_oxide` | `0.9` | MIT OR Zlib OR Apache-2.0 | Pending lock verification |
| `toml` | `1` (parse, serde, std) | MIT OR Apache-2.0 | Pending lock verification |
| `unicode-normalization` | `0.1` | MIT OR Apache-2.0 | Pending lock verification |
| Build/tooling crates | `wasm-bindgen`, `serde`, `serde_json`, `console_error_panic_hook` (as selected) | MIT OR Apache-2.0 (verify) | Pending lock verification |

## Build-time data

PF-01 builds without `CRAFT_I18N_DIR`, so no SCOWL, Moby-derived file, hyphenation
pattern or language-pack data is fetched or embedded by this crate beyond what the
`craft-proof` crate itself compiles in. The built-in Moby word list is part of that
crate; its notice must be confirmed in the generated license inventory before an
English release claim.

## Notice strategy

1. `rust/proofing/Cargo.lock` is committed and builds with `--locked`.
2. A release job generates the full dependency/license inventory from the lockfile
   and the registry metadata, and fails if a license is missing or unapproved.
3. The built WASM artifact keeps the wasm-bindgen header; the npm/Pages release
   includes a third-party notices file generated from that inventory.
4. VERO bytes are not bundled until the LGPLv3/MPL redistribution review is
   approved. Until then, releases use a host-supplied or explicit download path and
   show the license/attribution where the data is installed.
5. Benchmark corpora derived from dictionary entries are treated as dictionary
   derivatives and are not committed.
6. PGE-specific vocabulary and real legal documents never enter this repository or
   its fixtures.

## PF-00 outcome

The pin, hashes and license statement are recorded; the redistribution decision is
explicitly **pending**. PF-01 may benchmark locally with the cache, but no artifact
produced by PF-01 is approved for public distribution with bundled VERO data.
