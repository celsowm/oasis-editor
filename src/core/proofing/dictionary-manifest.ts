import type { ProofingErrorInfo, ProofingResult } from "./contracts.js";
import { ProofingOperationError } from "./errors.js";
import { canonicalizeLocaleTag } from "./locale.js";

export interface ProofingDictionaryFileSpec {
  /** Same-origin relative URL or an explicit http(s) URL. */
  url: string;
  bytes: number;
  sha256: string;
}

export interface ProofingDictionaryLicense {
  spdx?: string;
  redistribution?: "approved" | "not-approved" | "unknown";
  notice?: string;
}

export interface ProofingDictionaryLocaleSpec {
  bcp47: string;
  version: string;
  /** Human-readable engine mapping, for diagnostics only. */
  engine?: string;
  files: {
    aff: ProofingDictionaryFileSpec;
    dic: ProofingDictionaryFileSpec;
  };
  license?: ProofingDictionaryLicense;
}

export interface ProofingDictionaryManifest {
  schemaVersion: 1;
  locales: Record<string, ProofingDictionaryLocaleSpec>;
}

function fail<T>(code: string, message: string): ProofingResult<T> {
  return { ok: false, error: { code, message } };
}

function succeed<T>(value: T): ProofingResult<T> {
  return { ok: true, value };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAllowedUrl(value: string): boolean {
  if (!value) return false;
  if (
    value.startsWith("/") ||
    value.startsWith("./") ||
    value.startsWith("../")
  ) {
    return true;
  }
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    // A bare relative path such as "dictionaries/pt_BR.aff".
    return !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(value);
  }
}

function validateFile(
  value: unknown,
  label: string,
): ProofingResult<ProofingDictionaryFileSpec> {
  if (!isRecord(value)) {
    return fail("invalid_manifest", `${label} must be an object`);
  }
  if (typeof value.url !== "string" || !isAllowedUrl(value.url)) {
    return fail(
      "invalid_manifest",
      `${label}.url must be a same-origin or http(s) URL`,
    );
  }
  if (
    typeof value.bytes !== "number" ||
    !Number.isInteger(value.bytes) ||
    value.bytes <= 0
  ) {
    return fail(
      "invalid_manifest",
      `${label}.bytes must be a positive integer`,
    );
  }
  if (
    typeof value.sha256 !== "string" ||
    !/^[0-9a-fA-F]{64}$/.test(value.sha256)
  ) {
    return fail(
      "invalid_manifest",
      `${label}.sha256 must be 64 hex characters`,
    );
  }
  return succeed({
    url: value.url,
    bytes: value.bytes,
    sha256: value.sha256.toLowerCase(),
  });
}

function validateLicense(
  value: unknown,
  label: string,
): ProofingResult<ProofingDictionaryLicense | undefined> {
  if (value === undefined) return succeed(undefined);
  if (!isRecord(value)) {
    return fail("invalid_manifest", `${label}.license must be an object`);
  }
  const license: ProofingDictionaryLicense = {};
  for (const key of ["spdx", "notice"] as const) {
    const field = value[key];
    if (field !== undefined && typeof field !== "string") {
      return fail(
        "invalid_manifest",
        `${label}.license.${key} must be a string`,
      );
    }
    if (typeof field === "string") license[key] = field;
  }
  if (
    value.redistribution !== undefined &&
    value.redistribution !== "approved" &&
    value.redistribution !== "not-approved" &&
    value.redistribution !== "unknown"
  ) {
    return fail(
      "invalid_manifest",
      `${label}.license.redistribution must be approved, not-approved or unknown`,
    );
  }
  if (value.redistribution !== undefined) {
    license.redistribution = value.redistribution;
  }
  return succeed(license);
}

/**
 * Validate a host-supplied dictionary manifest before any fetch or storage.
 * Locale keys are canonicalized; duplicate canonical keys are rejected so a
 * case variant cannot silently shadow another entry.
 */
export function validateDictionaryManifest(
  value: unknown,
): ProofingResult<ProofingDictionaryManifest> {
  if (!isRecord(value)) {
    return fail("invalid_manifest", "manifest must be an object");
  }
  if (value.schemaVersion !== 1) {
    return fail("invalid_manifest", "manifest schemaVersion must be 1");
  }
  if (!isRecord(value.locales)) {
    return fail("invalid_manifest", "manifest locales must be an object");
  }

  const locales: Record<string, ProofingDictionaryLocaleSpec> = {};
  for (const [rawLocale, rawSpec] of Object.entries(value.locales)) {
    if (!isRecord(rawSpec)) {
      return fail("invalid_manifest", `${rawLocale} must be an object`);
    }
    const canonical = canonicalizeLocaleTag(rawLocale);
    if (!canonical) {
      return fail("invalid_manifest", `${rawLocale} is not a valid locale tag`);
    }
    if (locales[canonical]) {
      return fail("invalid_manifest", `${canonical} is listed more than once`);
    }
    if (typeof rawSpec.bcp47 !== "string") {
      return fail("invalid_manifest", `${rawLocale}.bcp47 must be a string`);
    }
    if (rawSpec.bcp47 !== canonical) {
      return fail(
        "invalid_manifest",
        `${rawLocale}.bcp47 must be the canonical tag ${canonical}`,
      );
    }
    if (typeof rawSpec.version !== "string" || !rawSpec.version.trim()) {
      return fail("invalid_manifest", `${rawLocale}.version must be a string`);
    }
    if (rawSpec.engine !== undefined && typeof rawSpec.engine !== "string") {
      return fail("invalid_manifest", `${rawLocale}.engine must be a string`);
    }
    if (!isRecord(rawSpec.files)) {
      return fail("invalid_manifest", `${rawLocale}.files must be an object`);
    }
    const aff = validateFile(rawSpec.files.aff, `${rawLocale}.files.aff`);
    if (!aff.ok) return aff;
    const dic = validateFile(rawSpec.files.dic, `${rawLocale}.files.dic`);
    if (!dic.ok) return dic;
    const license = validateLicense(rawSpec.license, rawLocale);
    if (!license.ok) return license;

    locales[canonical] = {
      bcp47: canonical,
      version: rawSpec.version,
      ...(rawSpec.engine === undefined ? {} : { engine: rawSpec.engine }),
      files: { aff: aff.value, dic: dic.value },
      ...(license.value === undefined ? {} : { license: license.value }),
    };
  }

  if (Object.keys(locales).length === 0) {
    return fail("invalid_manifest", "manifest has no locales");
  }
  return succeed({ schemaVersion: 1, locales });
}

/** Stable cache key: locale, pack version and both content hashes. */
export function dictionaryCacheKey(
  locale: string,
  spec: ProofingDictionaryLocaleSpec,
): string {
  return `${locale}:${spec.version}:${spec.files.aff.sha256.slice(0, 16)}-${spec.files.dic.sha256.slice(0, 16)}`;
}

export function dictionaryError(
  error: ProofingErrorInfo,
): ProofingOperationError {
  return new ProofingOperationError(error.code, error.message);
}
