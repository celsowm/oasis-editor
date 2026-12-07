# Proofing dictionary provenance (PF-00)

**Status:** Pinned. Redistribution of the unmodified pack, source-form files and
notices is **approved for the first-party demo** on GitHub Pages. The npm tarball
does not contain dictionary bytes.  
**Recorded:** 2026-12-05; demo approval recorded 2026-12-07.  
**Manifest:** [`scripts/proofing/dictionary-manifest.json`](../scripts/proofing/dictionary-manifest.json).  
**Fetcher:** [`scripts/proofing/fetch-dictionary.mjs`](../scripts/proofing/fetch-dictionary.mjs).

## Source

| Field | Value |
| --- | --- |
| Project | VERO — Verificador Ortográfico Livre, Brazilian Portuguese Hunspell dictionary |
| Maintainer | Raimundo Santos Moura and contributors |
| Distribution repository | <https://github.com/LibreOffice/dictionaries> |
| Pinned commit | `79195b017e6d70151337856c59e7d13d311d6630` |
| Directory | `pt_BR/` |
| Dictionary version | VERO 3.2 (2006–2013) |
| Retrieved | 2026-12-05, `raw.githubusercontent.com` at the pinned commit |

The commit is pinned in the manifest; production code must never use a floating
branch URL. The fetcher verifies the exact byte size and SHA-256 of every file
before writing it into the gitignored cache.

## Files

| File | Bytes | SHA-256 | Notes |
| --- | ---: | --- | --- |
| `pt_BR.aff` | 979,792 | `21d8ad2a769a60e17e2b5ea4ef11d4d593a58b9e2a82d642ef82d6a4c5523865` | UTF-8 with BOM; `SET UTF-8`, `FLAG UTF-8` |
| `pt_BR.dic` | 4,477,695 | `a38bfb26b68ece2834e79fe83e48d5792652970ace12db89d1b9674bf9933183` | UTF-8 with BOM; header declares 312,368 entries |
| `README_pt_BR.txt` | 16,348 | `9974ce691fdc1fe731717d7a2dc668244405fdc2bf9bf3367eb9b29e85177c88` | Portuguese license and credits |
| `README_en.txt` | 1,461 | `bb064f3db7ba5f5536da7d079773f692c5f928822e8aebc3d78259ff6cceb9e5` | English license and credits |
| `package-description.txt` | 345 | `6a5222e27772752bae7c5508414cd1a0ef10abb2e5362ebaae35fede37c0db4a` | Package metadata |
| `description.xml` | 1,030 | `5b8a783cb5d6db9ad7c2a88de9bacde8f264fdbf8c9233f32f3c094f02eb37d5` | LibreOffice extension metadata |

## Encoding

- Both dictionary files begin with the UTF-8 byte-order mark (`EF BB BF`).
- `pt_BR.aff` declares `SET UTF-8` and `FLAG UTF-8`.
- The wrapper strips a leading UTF-8 BOM before decoding, then uses upstream
  `craft_proof::hunspell::decode` so single-byte flag handling and legacy `SET`
  values remain upstream's responsibility. It never decodes ISO-8859-1 bytes as
  UTF-8 and never silently replaces invalid bytes.
- A declared but unsupported encoding, a BOM-only file, a hash/size mismatch, or a
  decoded parse error is a typed failure. The locale stays unavailable; the editor
  must not show a false all-clear.

## License statement (verbatim excerpt)

From `README_pt_BR.txt`:

> Este dicionário está em desenvolvimento por Raimundo Moura e sua equipe. Ele está
> licenciado sob os termos da Licença Pública Geral Menor versão 3 (LGPLv3), como
> publicado pela Free Software Foundation e pela Mozilla Public License como
> publicado pela Mozilla Foundation.

From `pt_BR.aff`:

> Este programa é livre e pode ser redistribuído e/ou modificado nos termos
> Licença Pública Geral Menor versão 3 (LGPLv3), como publicado pela Free Software
> Foundation e pela Mozilla Public License como publicado pela Mozilla Foundation.

Copyright (C) 2006–2013 Raimundo Santos Moura `<raimundo.smoura@gmail.com>`.

The upstream text names LGPLv3 and an unversioned Mozilla Public License. This
document records the statement; it is not a legal interpretation. The conservative
SPDX expression recorded in the manifest is `LGPL-3.0-only AND MPL-2.0`.

The maintainer approved redistribution for the first-party demo on 2026-12-07.
The deployment serves the unmodified `.aff`/`.dic` text as the source form, retains
both upstream READMEs, includes MPL-2.0/LGPL-3.0/GPL-3.0 texts, and links the
upstream source and revision. The npm package remains dictionary-free.

## Distribution decision

- `npm run proofing:dictionary` downloads the files into
  `rust/proofing/.cache/dictionaries/pt_BR/`, which is gitignored.
- `.aff`/`.dic` bytes, benchmark corpora derived from them, and notices are not
  committed to the repository.
- `npm run build:demo` verifies size and SHA-256 before copying the unmodified
  pack into `dist-app/proofing/dictionaries/pt-BR/`, together with the upstream
  READMEs, license texts and notices.
- Deploying through another host or adding the bytes to an npm tarball still needs
  that host's own review of the same obligations; this approval is limited to the
  first-party demo distribution described above.
- Hosts may provide their own hash-pinned dictionary bytes through application
  configuration; the fetcher and manifest are one supported source, not the only
  one.

## Reproduction

```sh
npm run proofing:dictionary
# writes rust/proofing/.cache/dictionaries/pt-BR/{pt_BR.aff,pt_BR.dic,README_*.txt,...}
# and prints the recorded hashes and license reminder
```

The fetcher exits non-zero on any size/hash mismatch and does not overwrite a
valid cached file unless `--force` is passed.
