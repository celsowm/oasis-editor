//! Explicit locale allowlist. Never forward an arbitrary BCP-47 tag to
//! `ProofLang::from_tag` and never call it with `None`.

use craft_proof::ProofLang;

pub const PROTOCOL_VERSION: u32 = 1;
pub const CRAFT_LIBS_REVISION: &str = "ad10c35ae545f0fb816364381a1a8154012b2359";

/// Locales the wrapper may dispatch. PF-01 qualifies `pt-BR`; the English
/// entries are functional through the crate's built-in Moby fallback but are
/// explicitly unqualified.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SupportedLocale {
    PtBr,
    EnUs,
    EnGb,
}

impl SupportedLocale {
    pub fn resolve(tag: &str) -> Option<Self> {
        match tag {
            "pt-BR" => Some(Self::PtBr),
            "en-US" => Some(Self::EnUs),
            "en-GB" => Some(Self::EnGb),
            _ => None,
        }
    }

    pub fn tag(self) -> &'static str {
        match self {
            Self::PtBr => "pt-BR",
            Self::EnUs => "en-US",
            Self::EnGb => "en-GB",
        }
    }

    pub fn proof_lang(self) -> ProofLang {
        match self {
            Self::PtBr => ProofLang::Pt,
            Self::EnUs => ProofLang::En,
            Self::EnGb => ProofLang::EnGb,
        }
    }

    /// Is this locale qualified for the PF-01 evidence claim?
    pub fn qualified(self) -> bool {
        matches!(self, Self::PtBr)
    }

    pub fn needs_installed_dictionary(self) -> bool {
        matches!(self, Self::PtBr)
    }

    pub fn is_english(self) -> bool {
        matches!(self, Self::EnUs | Self::EnGb)
    }
}

/// Canonical tag for a language the wrapper deliberately dispatched.
pub fn canonical_tag(lang: ProofLang) -> Option<&'static str> {
    match lang {
        ProofLang::Pt => Some("pt-BR"),
        ProofLang::En => Some("en-US"),
        ProofLang::EnGb => Some("en-GB"),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_allowlist_resolves() {
        assert_eq!(
            SupportedLocale::resolve("pt-BR"),
            Some(SupportedLocale::PtBr)
        );
        assert_eq!(
            SupportedLocale::resolve("en-US"),
            Some(SupportedLocale::EnUs)
        );
        assert_eq!(
            SupportedLocale::resolve("en-GB"),
            Some(SupportedLocale::EnGb)
        );
        for tag in [
            "pt", "pt-PT", "en", "en-AU", "es-ES", "", "fr-FR", "x-none", "zxx",
        ] {
            assert_eq!(SupportedLocale::resolve(tag), None, "{tag}");
        }
    }

    #[test]
    fn english_is_unqualified_and_portuguese_is_qualified() {
        assert!(SupportedLocale::PtBr.qualified());
        assert!(!SupportedLocale::EnUs.qualified());
        assert!(!SupportedLocale::EnGb.qualified());
        assert!(SupportedLocale::EnUs.is_english());
        assert!(!SupportedLocale::EnUs.needs_installed_dictionary());
        assert!(SupportedLocale::PtBr.needs_installed_dictionary());
    }
}
