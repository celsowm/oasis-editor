import { PROOFING_LOCALES, type ProofingLocale } from "./contracts.js";

const LOCALE_TAG = /^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$/;

export interface ProofingLocaleInfo {
  /** Canonical BCP-47 spelling, or the trimmed input when it cannot be parsed. */
  canonical: string;
  /** The tag is in the PF-01 dispatch allowlist. */
  supported: boolean;
  /** The locale is covered by the PF-01 evidence claim. */
  qualified: boolean;
  /** `pt-BR` needs an explicitly installed Hunspell dictionary. */
  requiresInstalledDictionary: boolean;
  /** Canonical allowlist entry, when supported. */
  locale: ProofingLocale | null;
}

function canonicalSubtag(subtag: string, index: number): string {
  if (index === 0) return subtag.toLowerCase();
  if (/^[A-Za-z]{4}$/.test(subtag)) {
    return subtag[0].toUpperCase() + subtag.slice(1).toLowerCase();
  }
  if (/^([A-Za-z]{2}|\d{3})$/.test(subtag)) {
    return subtag.toUpperCase();
  }
  return subtag.toLowerCase();
}

/**
 * Canonicalize a BCP-47 tag for the transport boundary.
 *
 * Returns `null` for tags that are not structurally valid. A structurally valid
 * but unsupported tag (for example `pt-PT`) is returned canonically: the engine
 * reports it as `unavailable`, which is different from a malformed payload.
 */
export function canonicalizeLocaleTag(tag: string): string | null {
  const trimmed = tag.trim().replace(/_/g, "-");
  if (!trimmed || !LOCALE_TAG.test(trimmed)) return null;
  const parts = trimmed.split("-");
  let inExtension = false;
  return parts
    .map((subtag, index) => {
      if (index === 0) {
        if (subtag.toLowerCase() === "x") inExtension = true;
        return subtag.toLowerCase();
      }
      if (inExtension) return subtag.toLowerCase();
      if (subtag.length === 1) {
        inExtension = true;
        return subtag.toLowerCase();
      }
      return canonicalSubtag(subtag, index);
    })
    .join("-");
}

/** Canonical allowlist entry, or `null` for any other tag. */
export function normalizeProofingLocale(
  tag: string | null | undefined,
): ProofingLocale | null {
  if (typeof tag !== "string") return null;
  const canonical = canonicalizeLocaleTag(tag);
  if (!canonical) return null;
  return PROOFING_LOCALES.find((locale) => locale === canonical) ?? null;
}

export function isProofingLocale(
  tag: string | null | undefined,
): tag is ProofingLocale {
  return normalizeProofingLocale(tag) !== null;
}

export function proofingLocaleInfo(tag: string): ProofingLocaleInfo {
  const canonical = canonicalizeLocaleTag(tag) ?? tag.trim();
  const locale = normalizeProofingLocale(canonical);
  return {
    canonical,
    supported: locale !== null,
    qualified: locale === "pt-BR",
    requiresInstalledDictionary: locale === "pt-BR",
    locale,
  };
}
