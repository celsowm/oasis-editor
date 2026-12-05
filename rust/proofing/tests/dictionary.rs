//! Dictionary-backed PF-01 fixtures. Skipped unless `OASIS_PT_DICT_DIR` points at
//! the hash-verified cache from `npm run proofing:dictionary`. One test owns the
//! process-wide craft-proof state so fixture operations cannot interleave.

use std::env;
use std::fs;
use std::path::PathBuf;

use oasis_proofing_wasm::engine;
use serde_json::Value;

fn parse(value: String) -> Value {
    serde_json::from_str(&value).expect("engine returned invalid JSON")
}

fn span(start: u32, end: u32, language: &str) -> Value {
    serde_json::json!({ "start": start, "end": end, "language": language })
}

fn check(text: &str, spans: Vec<Value>, spelling: bool, grammar: bool) -> Value {
    let generation = parse(engine::dictionary_status(r#"{"locale":"pt-BR"}"#))["generation"]
        .as_u64()
        .expect("generation");
    parse(engine::check_paragraph(
        &serde_json::json!({
            "text": text,
            "spans": spans,
            "spelling": spelling,
            "grammar": grammar,
            "dictionaryGeneration": generation,
        })
        .to_string(),
    ))
}

fn issue_texts(text: &str, response: &Value) -> Vec<String> {
    let Some(issues) = response["issues"].as_array() else {
        panic!("response has no issues array: {response}");
    };
    issues
        .iter()
        .map(|issue| {
            let start = issue["start"].as_u64().unwrap() as usize;
            let end = issue["end"].as_u64().unwrap() as usize;
            let utf16: Vec<u16> = text.encode_utf16().collect();
            String::from_utf16(&utf16[start..end]).expect("valid issue range")
        })
        .collect()
}

#[test]
fn pt_br_dictionary_fixtures() {
    let Some(dir) = env::var_os("OASIS_PT_DICT_DIR").map(PathBuf::from) else {
        eprintln!("skipping: OASIS_PT_DICT_DIR is not set");
        return;
    };
    let aff = fs::read(dir.join("pt_BR.aff")).expect("pt_BR.aff");
    let dic = fs::read(dir.join("pt_BR.dic")).expect("pt_BR.dic");

    let before = parse(engine::dictionary_status(r#"{"locale":"pt-BR"}"#));
    assert_eq!(before["installed"], false, "{before}");
    let unavailable = check(
        "O autor apresentou a contestaçao.",
        vec![span(0, 33, "pt-BR")],
        true,
        false,
    );
    assert_eq!(unavailable["status"], "unavailable", "{unavailable}");
    assert_eq!(unavailable["issues"].as_array().unwrap().len(), 0);
    assert_eq!(unavailable["coverage"][0]["spelling"], "unavailable");
    assert_eq!(
        unavailable["coverage"][0]["spellingReason"],
        "dictionary_unavailable"
    );

    let loaded = parse(engine::load_dictionary("pt-BR", &aff, &dic));
    assert_eq!(loaded["ok"], true, "{loaded}");
    assert_eq!(loaded["installed"], true);
    assert_eq!(loaded["qualified"], true);
    let generation = loaded["generation"].as_u64().expect("generation");
    assert!(generation >= 1);

    let status = parse(engine::dictionary_status(r#"{"locale":"pt-BR"}"#));
    assert_eq!(status["installed"], true);
    assert_eq!(status["generation"], generation);

    // 1. Misspelling with a missing accent, exact UTF-16 range.
    let text = "O autor apresentou a contestaçao.";
    let response = check(
        text,
        vec![span(0, text.encode_utf16().count() as u32, "pt-BR")],
        true,
        false,
    );
    assert_eq!(response["ok"], true);
    assert_eq!(response["status"], "ok", "{response}");
    let issues = issue_texts(text, &response);
    assert_eq!(issues, vec!["contestaçao"], "{response}");
    let issue = &response["issues"][0];
    assert_eq!(issue["kind"], "spelling");
    assert_eq!(issue["language"], "pt-BR");
    assert_eq!(issue["start"].as_u64(), Some(21));
    assert_eq!(issue["end"].as_u64(), Some(32));

    let suggestions = parse(engine::suggest(
        &serde_json::json!({ "word": "contestaçao", "language": "pt-BR", "max": 6 }).to_string(),
    ));
    assert_eq!(suggestions["ok"], true, "{suggestions}");
    assert!(
        suggestions["suggestions"]
            .as_array()
            .unwrap()
            .iter()
            .any(|value| value == "contestação"),
        "{suggestions}"
    );

    // 2. Correct words, including a hyphenated compound and a legal-style sentence.
    for correct in [
        "O autor apresentou a contestação.",
        "Nos termos do artigo 5º, o direito é assegurado.",
        "A guarda-roupa está organizada.",
    ] {
        let response = check(
            correct,
            vec![span(0, correct.encode_utf16().count() as u32, "pt-BR")],
            true,
            false,
        );
        assert_eq!(response["status"], "ok", "{correct}: {response}");
        assert_eq!(
            issue_texts(correct, &response),
            Vec::<String>::new(),
            "{correct}"
        );
    }

    // 3. Accent suggestion (`saude` -> `saúde`). `seje` is flagged too, but VERO
    // 3.2 does not rank `seja` for it, so only the issue and the suggestion bound
    // are asserted here.
    let text = "A saude é importante.";
    let response = check(
        text,
        vec![span(0, text.encode_utf16().count() as u32, "pt-BR")],
        true,
        false,
    );
    assert_eq!(issue_texts(text, &response), vec!["saude"], "{response}");
    let suggestions = parse(engine::suggest(
        &serde_json::json!({ "word": "saude", "language": "pt-BR" }).to_string(),
    ));
    assert!(
        suggestions["suggestions"]
            .as_array()
            .unwrap()
            .iter()
            .any(|value| value == "saúde"),
        "saude: {suggestions}"
    );

    let text = "A seje é importante.";
    let response = check(
        text,
        vec![span(0, text.encode_utf16().count() as u32, "pt-BR")],
        true,
        false,
    );
    assert_eq!(issue_texts(text, &response), vec!["seje"], "{response}");
    let suggestions = parse(engine::suggest(
        &serde_json::json!({ "word": "seje", "language": "pt-BR" }).to_string(),
    ));
    let bounded = suggestions["suggestions"].as_array().unwrap();
    assert!(!bounded.is_empty() && bounded.len() <= 6, "{suggestions}");

    // 4. noProof/skip regions hide marks but report partial coverage.
    let text = "A contestaçao está correta.";
    let mut spans = vec![
        span(0, 2, "pt-BR"),
        serde_json::json!({ "start": 2, "end": 13, "language": "pt-BR", "skip": true }),
        span(13, text.encode_utf16().count() as u32, "pt-BR"),
    ];
    let response = check(text, spans.clone(), true, false);
    assert_eq!(response["status"], "partial", "{response}");
    assert_eq!(
        issue_texts(text, &response),
        Vec::<String>::new(),
        "{response}"
    );
    assert_eq!(response["coverage"][1]["spelling"], "skipped");
    assert_eq!(response["coverage"][1]["spellingReason"], "skipped");

    // 5. Mixed language: a word split between bold/regular runs is still one word.
    spans = vec![
        span(0, 23, "pt-BR"),
        span(23, text.encode_utf16().count() as u32, "pt-BR"),
    ];
    let response = check(text, spans, true, false);
    assert_eq!(
        issue_texts(text, &response),
        vec!["contestaçao"],
        "{response}"
    );

    // 6. User dictionary add/remove.
    let word = "litisconsorcialzz";
    let text = format!("O termo {word} aparece.");
    let response = check(
        &text,
        vec![span(0, text.encode_utf16().count() as u32, "pt-BR")],
        true,
        false,
    );
    assert_eq!(issue_texts(&text, &response), vec![word]);
    let added = parse(engine::add_word(word));
    assert_eq!(added["ok"], true, "{added}");
    let response = check(
        &text,
        vec![span(0, text.encode_utf16().count() as u32, "pt-BR")],
        true,
        false,
    );
    assert_eq!(
        issue_texts(&text, &response),
        Vec::<String>::new(),
        "{response}"
    );
    let removed = parse(engine::remove_word(word));
    assert_eq!(removed["ok"], true, "{removed}");
    let response = check(
        &text,
        vec![span(0, text.encode_utf16().count() as u32, "pt-BR")],
        true,
        false,
    );
    assert_eq!(issue_texts(&text, &response), vec![word], "{response}");

    // 7. Grammar rules (Portuguese), grammar-only mode has no spelling marks.
    let grammar_text = "Ele ele apresentou o pedido.";
    let response = check(
        grammar_text,
        vec![span(0, grammar_text.encode_utf16().count() as u32, "pt-BR")],
        false,
        true,
    );
    let kinds: Vec<&str> = response["issues"]
        .as_array()
        .unwrap()
        .iter()
        .map(|issue| issue["kind"].as_str().unwrap())
        .collect();
    assert!(
        kinds.iter().all(|kind| *kind == "grammar"),
        "grammar-only must not report spelling: {response}"
    );
    assert!(!kinds.is_empty(), "expected a grammar issue: {response}");
}
