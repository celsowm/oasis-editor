//! Isolated proofing engine core: JSON in, JSON out. No Oasis document model,
//! layout, selection, history or OOXML logic lives here.
//!
//! All public entry points return a JSON string with either `{"ok": true, ...}`
//! or `{"ok": false, "error": {"code", "message"}}`. Transport is UTF-16
//! half-open offsets; Rust converts to UTF-8 bytes for craft-proof and back.

use std::collections::{BTreeMap, BTreeSet};
use std::ops::Range;
use std::sync::{Mutex, MutexGuard, OnceLock, PoisonError};

use craft_proof::{IssueKind, Options, ProofLang};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::locale::{CRAFT_LIBS_REVISION, PROTOCOL_VERSION, SupportedLocale, canonical_tag};
use crate::utf16::Utf16Index;

const WRAPPER_VERSION: &str = env!("CARGO_PKG_VERSION");
const CRAFT_PROOF_VERSION: &str = "0.1.0";
const MAX_SUGGESTIONS: usize = 6;
const MAX_PARAGRAPH_BYTES: usize = 100_000;

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

#[derive(Debug, Clone)]
struct InstalledLocale {
    dictionary: String,
}

#[derive(Debug, Default)]
struct EngineState {
    generation: u64,
    session_generation: u64,
    installed: BTreeMap<String, InstalledLocale>,
    /// Words added by this session (upstream `remove_word` can remove these).
    added_words: BTreeSet<String>,
    /// Words ignored by this session. Upstream exposes no removal API.
    ignored_words: BTreeSet<String>,
}

fn state() -> &'static Mutex<EngineState> {
    static STATE: OnceLock<Mutex<EngineState>> = OnceLock::new();
    STATE.get_or_init(|| Mutex::new(EngineState::default()))
}

fn lock() -> MutexGuard<'static, EngineState> {
    state().lock().unwrap_or_else(PoisonError::into_inner)
}

fn error(code: &str, message: impl Into<String>) -> String {
    json!({
        "ok": false,
        "protocol": PROTOCOL_VERSION,
        "error": { "code": code, "message": message.into() },
    })
    .to_string()
}

// ---------------------------------------------------------------------------
// Engine information
// ---------------------------------------------------------------------------

pub fn api_version() -> String {
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "apiVersion": PROTOCOL_VERSION,
    })
    .to_string()
}

pub fn engine_info() -> String {
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "apiVersion": PROTOCOL_VERSION,
        "wrapperVersion": WRAPPER_VERSION,
        "engines": {
            "craftProof": CRAFT_PROOF_VERSION,
            "craftLibsRevision": CRAFT_LIBS_REVISION,
            "i18nEmbedded": false,
        },
        "locales": [
            {
                "tag": "pt-BR",
                "qualified": true,
                "spelling": "requires-installed-dictionary",
                "grammar": "available",
            },
            {
                "tag": "en-US",
                "qualified": false,
                "spelling": "moby-fallback-unqualified",
                "grammar": "available-unqualified",
            },
            {
                "tag": "en-GB",
                "qualified": false,
                "spelling": "moby-fallback-unqualified",
                "grammar": "available-unqualified",
            },
        ],
    })
    .to_string()
}

// ---------------------------------------------------------------------------
// Dictionary installation
// ---------------------------------------------------------------------------

fn strip_utf8_bom(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(&[0xEF, 0xBB, 0xBF]).unwrap_or(bytes)
}

fn decode_dictionary(aff_bytes: &[u8], dic_bytes: &[u8]) -> Result<(String, String), String> {
    craft_proof::hunspell::decode(strip_utf8_bom(aff_bytes), strip_utf8_bom(dic_bytes))
}

pub fn load_dictionary(locale: &str, aff_bytes: &[u8], dic_bytes: &[u8]) -> String {
    let Some(supported) = SupportedLocale::resolve(locale) else {
        return error(
            "unsupported_language",
            format!("{locale} is outside the PF-01 allowlist"),
        );
    };
    if supported != SupportedLocale::PtBr {
        return error(
            "unsupported_dictionary_install",
            format!(
                "{locale} uses the built-in word list; only pt-BR installs a Hunspell dictionary"
            ),
        );
    }
    if aff_bytes.is_empty() || dic_bytes.is_empty() {
        return error("invalid_dictionary", "empty .aff or .dic payload");
    }

    let (aff, dic) = match decode_dictionary(aff_bytes, dic_bytes) {
        Ok(pair) => pair,
        Err(message) => return error("dictionary_decode_error", message),
    };
    if let Err(message) = craft_proof::pt::install_dictionary(&aff, &dic) {
        return error("dictionary_parse_error", message);
    }
    if !craft_proof::pt::has_dictionary() {
        return error(
            "dictionary_unavailable",
            "install_dictionary returned success but has_dictionary() is false",
        );
    }

    let mut guard = lock();
    guard.generation = guard.generation.wrapping_add(1);
    let generation = guard.generation;
    guard.installed.insert(
        supported.tag().to_string(),
        InstalledLocale {
            dictionary: "pt_BR".to_string(),
        },
    );
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "locale": supported.tag(),
        "installed": true,
        "dictionary": "pt_BR",
        "generation": generation,
        "spelling": "checked",
        "grammar": "checked",
        "qualified": true,
    })
    .to_string()
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StatusRequest {
    locale: String,
}

pub fn dictionary_status(request_json: &str) -> String {
    let request: StatusRequest = match serde_json::from_str(request_json) {
        Ok(request) => request,
        Err(error) => return self::error("invalid_json", error.to_string()),
    };
    let Some(supported) = SupportedLocale::resolve(&request.locale) else {
        return error(
            "unsupported_language",
            format!("{} is outside the PF-01 allowlist", request.locale),
        );
    };
    let installed_now = match supported {
        SupportedLocale::PtBr => craft_proof::pt::has_dictionary(),
        SupportedLocale::EnUs | SupportedLocale::EnGb => true,
    };
    let guard = lock();
    let installed = guard.installed.get(supported.tag());
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "locale": supported.tag(),
        "qualified": supported.qualified(),
        "installed": installed_now,
        "generation": guard.generation,
        "dictionary": installed.map(|entry| entry.dictionary.clone()),
        "spelling": if installed_now { "checked" } else { "unavailable" },
        "grammar": "checked",
    })
    .to_string()
}

// ---------------------------------------------------------------------------
// Checking
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct CheckRequest {
    text: String,
    #[serde(default)]
    spans: Vec<SpanInput>,
    #[serde(default)]
    spelling: Option<bool>,
    #[serde(default)]
    grammar: Option<bool>,
    #[serde(default)]
    suggestions: Option<bool>,
    #[serde(default)]
    list_item: Option<bool>,
    #[serde(default)]
    dictionary_generation: Option<u64>,
    #[serde(default)]
    options: Option<OptionsInput>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SpanInput {
    start: u32,
    end: u32,
    #[serde(default)]
    language: String,
    #[serde(default)]
    skip: bool,
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct OptionsInput {
    ignore_uppercase: Option<bool>,
    ignore_numbers: Option<bool>,
    ignore_internet: Option<bool>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum FeatureState {
    Checked,
    Skipped,
    Unavailable,
}

impl FeatureState {
    fn as_str(self) -> &'static str {
        match self {
            Self::Checked => "checked",
            Self::Skipped => "skipped",
            Self::Unavailable => "unavailable",
        }
    }
}

#[derive(Debug, Clone)]
struct PreparedSpan {
    start: u32,
    end: u32,
    byte: Range<usize>,
    lang: ProofLang,
    canonical: String,
    spelling: FeatureState,
    grammar: FeatureState,
    spelling_reason: Option<&'static str>,
    grammar_reason: Option<&'static str>,
    qualified: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct CoverageOut {
    start: u32,
    end: u32,
    language: String,
    spelling: &'static str,
    grammar: &'static str,
    qualified: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    spelling_reason: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    grammar_reason: Option<&'static str>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct IssueOut {
    start: u32,
    end: u32,
    kind: &'static str,
    language: String,
    message: String,
    suggestions: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    rule_id: Option<String>,
}

/// Conservative guard for the upstream Vietnamese heuristic that can turn
/// English spans into `ProofLang::Other` without telling the caller.
fn looks_vietnamese(text: &str) -> bool {
    text.chars().any(|ch| {
        matches!(
            ch,
            '\u{1EA0}'..='\u{1EF9}' | 'đ' | 'Đ' | 'ơ' | 'Ơ' | 'ư' | 'Ư'
        )
    })
}

fn prepare_span(
    span: &SpanInput,
    index: &Utf16Index,
    installed_pt: bool,
    vietnamese_text: bool,
) -> Result<PreparedSpan, String> {
    let byte = index
        .byte_range(span.start..span.end)
        .ok_or_else(|| format!("invalid span {}..{}", span.start, span.end))?;
    let canonical = span.language.trim().to_string();

    if span.skip {
        return Ok(PreparedSpan {
            start: span.start,
            end: span.end,
            byte,
            lang: ProofLang::Other,
            canonical,
            spelling: FeatureState::Skipped,
            grammar: FeatureState::Skipped,
            spelling_reason: Some("skipped"),
            grammar_reason: Some("skipped"),
            qualified: false,
        });
    }

    let Some(supported) = SupportedLocale::resolve(&canonical) else {
        return Ok(PreparedSpan {
            start: span.start,
            end: span.end,
            byte,
            lang: ProofLang::Other,
            canonical,
            spelling: FeatureState::Unavailable,
            grammar: FeatureState::Unavailable,
            spelling_reason: Some("unsupported_language"),
            grammar_reason: Some("unsupported_language"),
            qualified: false,
        });
    };

    let mut prepared = PreparedSpan {
        start: span.start,
        end: span.end,
        byte,
        lang: supported.proof_lang(),
        canonical: supported.tag().to_string(),
        spelling: FeatureState::Checked,
        grammar: FeatureState::Checked,
        spelling_reason: None,
        grammar_reason: None,
        qualified: supported.qualified(),
    };

    if supported == SupportedLocale::PtBr && !installed_pt {
        prepared.spelling = FeatureState::Unavailable;
        prepared.spelling_reason = Some("dictionary_unavailable");
    }
    if supported.is_english() && vietnamese_text {
        // Upstream may silently treat English as Other; do not claim it was checked.
        prepared.spelling = FeatureState::Unavailable;
        prepared.grammar = FeatureState::Unavailable;
        prepared.spelling_reason = Some("upstream_vietnamese_detection");
        prepared.grammar_reason = Some("upstream_vietnamese_detection");
        prepared.qualified = false;
    }
    Ok(prepared)
}

fn contains(span: &PreparedSpan, start: u32, end: u32) -> bool {
    span.start <= start && end <= span.end
}

fn issue_allowed(span: &PreparedSpan, kind: &str) -> bool {
    match kind {
        "spelling" => span.spelling == FeatureState::Checked,
        "grammar" => span.grammar == FeatureState::Checked,
        _ => false,
    }
}

pub fn check_paragraph(request_json: &str) -> String {
    let request: CheckRequest = match serde_json::from_str(request_json) {
        Ok(request) => request,
        Err(error) => return self::error("invalid_json", error.to_string()),
    };

    let spelling_enabled = request.spelling.unwrap_or(true);
    let grammar_enabled = request.grammar.unwrap_or(false);
    if !spelling_enabled && !grammar_enabled {
        return error(
            "invalid_request",
            "spelling and grammar are both disabled; refusing a meaningless all-clear",
        );
    }

    let index = Utf16Index::new(&request.text);
    if request.text.len() > MAX_PARAGRAPH_BYTES {
        return error(
            "paragraph_too_large",
            format!(
                "paragraph is {} UTF-8 bytes; PF-01 cap is {MAX_PARAGRAPH_BYTES}",
                request.text.len()
            ),
        );
    }

    {
        let guard = lock();
        if let Some(expected) = request.dictionary_generation
            && expected != guard.generation
        {
            return error(
                "stale_dictionary_generation",
                format!(
                    "request generation {expected} does not match {}",
                    guard.generation
                ),
            );
        }
    }

    if request.text.is_empty() {
        if !request.spans.is_empty() {
            return error("invalid_spans", "empty text must not carry spans");
        }
        return json!({
            "ok": true,
            "protocol": PROTOCOL_VERSION,
            "status": "ok",
            "issues": [],
            "coverage": [],
            "dictionaryGeneration": lock().generation,
        })
        .to_string();
    }

    if request.spans.is_empty() {
        return error(
            "invalid_spans",
            "non-empty text requires a contiguous span partition covering 100%",
        );
    }

    let installed_pt = craft_proof::pt::has_dictionary();
    let vietnamese_text = looks_vietnamese(&request.text);

    let mut prepared: Vec<PreparedSpan> = Vec::with_capacity(request.spans.len());
    for (position, span) in request.spans.iter().enumerate() {
        if span.start >= span.end {
            return error(
                "invalid_spans",
                format!(
                    "span {position} is empty or reversed: {}..{}",
                    span.start, span.end
                ),
            );
        }
        let expected_start = prepared.last().map_or(0, |previous| previous.end);
        if span.start != expected_start {
            return error(
                "invalid_spans",
                format!(
                    "span {position} starts at {} but the partition expects {expected_start}",
                    span.start
                ),
            );
        }
        let prepared_span = match prepare_span(span, &index, installed_pt, vietnamese_text) {
            Ok(span) => span,
            Err(message) => return error("invalid_spans", message),
        };
        prepared.push(prepared_span);
    }
    if prepared.last().map(|span| span.end) != Some(index.len_utf16()) {
        return error(
            "invalid_spans",
            format!(
                "partition covers 0..{} but text is 0..{}",
                prepared.last().map_or(0, |span| span.end),
                index.len_utf16()
            ),
        );
    }

    // Coverage reports what this request actually checked. Disabled features are
    // "skipped", never "checked".
    for span in &mut prepared {
        if !spelling_enabled && span.spelling != FeatureState::Skipped {
            span.spelling = FeatureState::Skipped;
            span.spelling_reason = Some("disabled");
        }
        if !grammar_enabled && span.grammar != FeatureState::Skipped {
            span.grammar = FeatureState::Skipped;
            span.grammar_reason = Some("disabled");
        }
    }

    // Adjacent spans with identical language and feature state form one logical
    // segment. A word split between two runs of the same language stays one word,
    // and an issue may cover the whole segment instead of being dropped at the
    // run boundary.
    let mut segments: Vec<PreparedSpan> = Vec::with_capacity(prepared.len());
    for span in prepared {
        if let Some(previous) = segments.last_mut()
            && previous.lang == span.lang
            && previous.canonical == span.canonical
            && previous.spelling == span.spelling
            && previous.grammar == span.grammar
            && previous.spelling_reason == span.spelling_reason
            && previous.grammar_reason == span.grammar_reason
            && previous.qualified == span.qualified
            && previous.byte.end == span.byte.start
        {
            previous.end = span.end;
            previous.byte.end = span.byte.end;
            continue;
        }
        segments.push(span);
    }

    // craft-proof takes byte spans; segments are already merged.
    let upstream_spans: Vec<(Range<usize>, ProofLang)> = segments
        .iter()
        .map(|span| (span.byte.clone(), span.lang))
        .collect();

    let options = request.options.unwrap_or_default();
    let options = Options {
        ignore_uppercase: options.ignore_uppercase.unwrap_or(true),
        ignore_numbers: options.ignore_numbers.unwrap_or(true),
        ignore_internet: options.ignore_internet.unwrap_or(true),
    };
    let list_item = request.list_item.unwrap_or(false);
    let with_suggestions = request.suggestions.unwrap_or(false);

    let raw_issues = craft_proof::check_text_with(
        &request.text,
        &upstream_spans,
        &options,
        grammar_enabled,
        list_item,
    );

    let mut issues: Vec<IssueOut> = Vec::new();
    for issue in raw_issues {
        let kind = match issue.kind {
            IssueKind::Spelling => "spelling",
            IssueKind::Grammar => "grammar",
        };
        if kind == "spelling" && !spelling_enabled {
            continue;
        }
        if kind == "grammar" && !grammar_enabled {
            continue;
        }
        let Some(utf16_range) = index.utf16_range(issue.start..issue.end) else {
            continue;
        };
        let Some(span) = segments
            .iter()
            .find(|span| contains(span, utf16_range.start, utf16_range.end))
        else {
            continue;
        };
        if !issue_allowed(span, kind) {
            continue;
        }
        let issue_tag = canonical_tag(issue.lang);
        if issue_tag != Some(span.canonical.as_str()) {
            continue;
        }
        // Upstream leaves `Issue::suggestions` empty for spelling; generate the
        // bounded suggestion list the same way the standalone `suggest` entry
        // point does.
        let suggestions = if kind == "spelling" && with_suggestions {
            let word = &request.text[issue.start..issue.end];
            craft_proof::suggest_in(word, MAX_SUGGESTIONS, span.lang)
        } else {
            issue.suggestions
        };
        issues.push(IssueOut {
            start: utf16_range.start,
            end: utf16_range.end,
            kind,
            language: span.canonical.clone(),
            message: issue.message,
            suggestions,
            rule_id: None,
        });
    }

    // Coverage: one entry per logical segment.
    let mut coverage: Vec<CoverageOut> = Vec::new();
    for span in &segments {
        let next = CoverageOut {
            start: span.start,
            end: span.end,
            language: span.canonical.clone(),
            spelling: span.spelling.as_str(),
            grammar: span.grammar.as_str(),
            qualified: span.qualified
                && span.spelling != FeatureState::Unavailable
                && span.grammar != FeatureState::Unavailable,
            spelling_reason: span.spelling_reason,
            grammar_reason: span.grammar_reason,
        };
        coverage.push(next);
    }

    let requested: Vec<FeatureState> = coverage
        .iter()
        .flat_map(|entry| {
            let mut states = Vec::with_capacity(2);
            if spelling_enabled {
                states.push(match entry.spelling {
                    "checked" => FeatureState::Checked,
                    "skipped" => FeatureState::Skipped,
                    _ => FeatureState::Unavailable,
                });
            }
            if grammar_enabled {
                states.push(match entry.grammar {
                    "checked" => FeatureState::Checked,
                    "skipped" => FeatureState::Skipped,
                    _ => FeatureState::Unavailable,
                });
            }
            states
        })
        .collect();
    let any_checked = requested.contains(&FeatureState::Checked);
    let all_checked = requested
        .iter()
        .all(|state| *state == FeatureState::Checked);
    let status = if !any_checked {
        "unavailable"
    } else if !all_checked {
        "partial"
    } else {
        "ok"
    };

    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "status": status,
        "issues": issues,
        "coverage": coverage,
        "dictionaryGeneration": lock().generation,
    })
    .to_string()
}

// ---------------------------------------------------------------------------
// Suggestions
// ---------------------------------------------------------------------------

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SuggestRequest {
    word: String,
    language: String,
    #[serde(default)]
    max: Option<usize>,
}

pub fn suggest(request_json: &str) -> String {
    let request: SuggestRequest = match serde_json::from_str(request_json) {
        Ok(request) => request,
        Err(error) => return self::error("invalid_json", error.to_string()),
    };
    let Some(supported) = SupportedLocale::resolve(&request.language) else {
        return error(
            "unsupported_language",
            format!("{} is outside the PF-01 allowlist", request.language),
        );
    };
    let word = request.word.trim();
    if word.is_empty() {
        return error("invalid_word", "empty word");
    }
    if supported == SupportedLocale::PtBr && !craft_proof::pt::has_dictionary() {
        return error(
            "dictionary_unavailable",
            "pt-BR dictionary is not installed in this worker",
        );
    }
    let max = request
        .max
        .unwrap_or(MAX_SUGGESTIONS)
        .clamp(1, MAX_SUGGESTIONS);
    let suggestions = craft_proof::suggest_in(word, max, supported.proof_lang());
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "word": word,
        "language": supported.tag(),
        "qualified": supported.qualified(),
        "suggestions": suggestions,
    })
    .to_string()
}

// ---------------------------------------------------------------------------
// Lexicon / session
// ---------------------------------------------------------------------------

fn validated_word(word: &str) -> Result<String, String> {
    craft_proof::custom_word(word).ok_or_else(|| {
        "word is empty, too long or contains whitespace/control characters".to_string()
    })
}

pub fn add_word(word: &str) -> String {
    let normalized = match validated_word(word) {
        Ok(word) => word,
        Err(message) => return error("invalid_word", message),
    };
    craft_proof::add_word(&normalized);
    let mut guard = lock();
    guard.added_words.insert(normalized.clone());
    guard.generation = guard.generation.wrapping_add(1);
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "action": "add",
        "word": normalized,
        "generation": guard.generation,
    })
    .to_string()
}

pub fn remove_word(word: &str) -> String {
    let normalized = match validated_word(word) {
        Ok(word) => word,
        Err(message) => return error("invalid_word", message),
    };
    let removed = craft_proof::remove_word(&normalized);
    let mut guard = lock();
    guard.added_words.remove(&normalized);
    if removed {
        guard.generation = guard.generation.wrapping_add(1);
    }
    if !removed {
        return error(
            "word_not_found",
            format!("{normalized} is not in the user dictionary"),
        );
    }
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "action": "remove",
        "word": normalized,
        "generation": guard.generation,
    })
    .to_string()
}

pub fn ignore_word(word: &str) -> String {
    let normalized = match validated_word(word) {
        Ok(word) => word,
        Err(message) => return error("invalid_word", message),
    };
    craft_proof::ignore_word(&normalized);
    let mut guard = lock();
    guard.ignored_words.insert(normalized.clone());
    guard.generation = guard.generation.wrapping_add(1);
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "action": "ignore",
        "word": normalized,
        "generation": guard.generation,
    })
    .to_string()
}

pub fn reset_session() -> String {
    let mut guard = lock();
    let words: Vec<String> = guard.added_words.iter().cloned().collect();
    let mut removed = 0usize;
    for word in &words {
        if craft_proof::remove_word(word) {
            removed += 1;
        }
    }
    guard.added_words.clear();
    guard.ignored_words.clear();
    guard.session_generation = guard.session_generation.wrapping_add(1);
    guard.generation = guard.generation.wrapping_add(1);
    json!({
        "ok": true,
        "protocol": PROTOCOL_VERSION,
        "sessionGeneration": guard.session_generation,
        "removedWords": removed,
        "ignoredWordsCleared": false,
        "note": "craft-proof exposes no API to clear the Ignore All list; recreate the worker to reset it",
        "generation": guard.generation,
    })
    .to_string()
}

// ---------------------------------------------------------------------------
// Helpers used by tests and the native probe
// ---------------------------------------------------------------------------

pub fn parse_response(value: &str) -> Value {
    serde_json::from_str(value).unwrap_or_else(|_| json!({ "ok": false, "raw": value }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_text_is_valid_and_needs_no_spans() {
        let response = parse_response(&check_paragraph(
            r#"{"text":"","spans":[],"spelling":true,"dictionaryGeneration":0}"#,
        ));
        assert_eq!(response["ok"], true);
        assert_eq!(response["status"], "ok");
        assert_eq!(response["issues"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn non_empty_text_without_spans_is_rejected() {
        let response = parse_response(&check_paragraph(
            r#"{"text":"Olá","spans":[],"spelling":true,"dictionaryGeneration":0}"#,
        ));
        assert_eq!(response["ok"], false);
        assert_eq!(response["error"]["code"], "invalid_spans");
    }

    #[test]
    fn gaps_and_overlaps_are_rejected() {
        let gap = parse_response(&check_paragraph(
            r#"{"text":"abc","spans":[{"start":0,"end":1,"language":"pt-BR"},{"start":2,"end":3,"language":"pt-BR"}],"dictionaryGeneration":0}"#,
        ));
        assert_eq!(gap["error"]["code"], "invalid_spans");
        let overlap = parse_response(&check_paragraph(
            r#"{"text":"abc","spans":[{"start":0,"end":2,"language":"pt-BR"},{"start":1,"end":3,"language":"pt-BR"}],"dictionaryGeneration":0}"#,
        ));
        assert_eq!(overlap["error"]["code"], "invalid_spans");
    }

    #[test]
    fn surrogate_split_is_rejected() {
        let response = parse_response(&check_paragraph(
            r#"{"text":"A😀B","spans":[{"start":0,"end":2,"language":"pt-BR"},{"start":2,"end":4,"language":"pt-BR"}],"dictionaryGeneration":0}"#,
        ));
        assert_eq!(response["error"]["code"], "invalid_spans");
    }

    #[test]
    fn unsupported_locale_is_unchecked_not_mapped() {
        let response = parse_response(&check_paragraph(
            r#"{"text":"texto","spans":[{"start":0,"end":5,"language":"pt-PT"}],"spelling":true,"dictionaryGeneration":0}"#,
        ));
        assert_eq!(response["ok"], true);
        assert_eq!(response["status"], "unavailable");
        assert_eq!(response["coverage"][0]["language"], "pt-PT");
        assert_eq!(response["coverage"][0]["spelling"], "unavailable");
        assert_eq!(
            response["coverage"][0]["spellingReason"],
            "unsupported_language"
        );
        assert_eq!(response["issues"].as_array().unwrap().len(), 0);
    }

    #[test]
    fn oversized_paragraph_is_rejected_in_utf8_bytes() {
        let text = "a".repeat(MAX_PARAGRAPH_BYTES + 1);
        let request = json!({
            "text": text,
            "spans": [{ "start": 0, "end": MAX_PARAGRAPH_BYTES + 1, "language": "pt-BR" }],
            "spelling": true,
            "dictionaryGeneration": 0,
        })
        .to_string();
        let response = parse_response(&check_paragraph(&request));
        assert_eq!(response["error"]["code"], "paragraph_too_large");
    }

    #[test]
    fn both_features_disabled_is_rejected() {
        let response = parse_response(&check_paragraph(
            r#"{"text":"abc","spans":[{"start":0,"end":3,"language":"pt-BR"}],"spelling":false,"grammar":false,"dictionaryGeneration":0}"#,
        ));
        assert_eq!(response["error"]["code"], "invalid_request");
    }

    #[test]
    fn invalid_dictionary_payload_is_a_typed_error() {
        let response = parse_response(&load_dictionary("pt-BR", b"", b""));
        assert_eq!(response["ok"], false);
        assert_eq!(response["error"]["code"], "invalid_dictionary");

        let response = parse_response(&load_dictionary("pt-BR", b"\xff\xfe", b"\xff\xfe"));
        assert_eq!(response["ok"], false);
        assert!(
            response["error"]["code"] == "dictionary_decode_error"
                || response["error"]["code"] == "dictionary_parse_error",
            "{response}"
        );
    }

    #[test]
    fn decoder_handles_bom_utf8_and_declared_legacy_encoding() {
        let (aff, dic) = decode_dictionary(
            b"\xef\xbb\xbfSET UTF-8\nFLAG UTF-8\n",
            b"\xef\xbb\xbf1\ncaf\xc3\xa9\n",
        )
        .expect("UTF-8 dictionary");
        assert!(aff.contains("SET UTF-8"));
        assert!(dic.contains("café"));

        let (aff, dic) =
            decode_dictionary(b"SET ISO8859-1\n", b"1\ncaf\xe9\n").expect("legacy dictionary");
        assert!(aff.contains("SET ISO8859-1"));
        assert!(dic.contains("café"));
    }

    #[test]
    fn dictionary_install_is_limited_to_pt_br_and_allowlisted_tags() {
        let response = parse_response(&load_dictionary("pt-PT", b"x", b"y"));
        assert_eq!(response["error"]["code"], "unsupported_language");
        let response = parse_response(&load_dictionary("en-US", b"x", b"y"));
        assert_eq!(response["error"]["code"], "unsupported_dictionary_install");
        let response = parse_response(&dictionary_status(r#"{"locale":"pt-PT"}"#));
        assert_eq!(response["error"]["code"], "unsupported_language");
    }

    #[test]
    fn invalid_words_are_rejected_without_panicking() {
        for word in ["", "   ", "two words", "line\nbreak"] {
            let response = parse_response(&add_word(word));
            assert_eq!(response["ok"], false, "{word:?}");
            assert_eq!(response["error"]["code"], "invalid_word", "{word:?}");
        }
    }

    #[test]
    fn stale_generation_is_rejected() {
        let guard = lock();
        let current = guard.generation;
        drop(guard);
        let response = parse_response(&check_paragraph(&format!(
            r#"{{"text":"abc","spans":[{{"start":0,"end":3,"language":"en-US"}}],"spelling":true,"dictionaryGeneration":{}}}"#,
            current.wrapping_add(99)
        )));
        assert_eq!(response["error"]["code"], "stale_dictionary_generation");
    }
}
