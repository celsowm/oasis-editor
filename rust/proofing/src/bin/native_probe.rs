//! Native differential probe.
//!
//! Runs the exact same engine core as the wasm build and prints one response per
//! fixture case. The Node test compares this output with the wasm module.
//!
//! Usage: native_probe <fixtures.json> [--dict-dir DIR]
//! `OASIS_PT_DICT_DIR` is also accepted.

use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use oasis_proofing_wasm::engine;
use serde_json::{Value, json};

fn dict_dir(args: &[String]) -> Option<PathBuf> {
    if let Some(index) = args.iter().position(|arg| arg == "--dict-dir") {
        return args.get(index + 1).map(PathBuf::from);
    }
    env::var_os("OASIS_PT_DICT_DIR").map(PathBuf::from)
}

fn fail(message: impl std::fmt::Display) -> ExitCode {
    eprintln!("native_probe: {message}");
    ExitCode::FAILURE
}

fn load_pt_dictionary(dir: &Path) -> Result<u64, String> {
    let aff =
        fs::read(dir.join("pt_BR.aff")).map_err(|error| format!("reading pt_BR.aff: {error}"))?;
    let dic =
        fs::read(dir.join("pt_BR.dic")).map_err(|error| format!("reading pt_BR.dic: {error}"))?;
    let response: Value = serde_json::from_str(&engine::load_dictionary("pt-BR", &aff, &dic))
        .map_err(|error| format!("load_dictionary JSON: {error}"))?;
    if response["ok"] != true || response["installed"] != true {
        return Err(format!("load_dictionary failed: {response}"));
    }
    response["generation"]
        .as_u64()
        .ok_or_else(|| "load_dictionary returned no generation".to_string())
}

fn main() -> ExitCode {
    let args: Vec<String> = env::args().skip(1).collect();
    let Some(fixtures_path) = args.first() else {
        return fail("usage: native_probe <fixtures.json> [--dict-dir DIR]");
    };
    let source = match fs::read_to_string(fixtures_path) {
        Ok(source) => source,
        Err(error) => return fail(format!("reading {fixtures_path}: {error}")),
    };
    let fixtures: Value = match serde_json::from_str(&source) {
        Ok(fixtures) => fixtures,
        Err(error) => return fail(format!("parsing fixtures: {error}")),
    };

    let generation = match dict_dir(&args) {
        Some(dir) => match load_pt_dictionary(&dir) {
            Ok(generation) => generation,
            Err(message) => return fail(message),
        },
        None => {
            eprintln!("native_probe: OASIS_PT_DICT_DIR not set; running without a dictionary");
            0
        }
    };

    let Some(cases) = fixtures["cases"].as_array() else {
        return fail("fixtures JSON has no cases array");
    };
    let mut results = Vec::with_capacity(cases.len());
    for case in cases {
        let name = case["name"].as_str().unwrap_or("<unnamed>");
        let mut request = case["request"].clone();
        if let Some(object) = request.as_object_mut() {
            object.insert("dictionaryGeneration".into(), json!(generation));
        }
        let request_json = match serde_json::to_string(&request) {
            Ok(json) => json,
            Err(error) => return fail(format!("{name}: serializing request: {error}")),
        };
        let response_json = engine::check_paragraph(&request_json);
        let response: Value = match serde_json::from_str(&response_json) {
            Ok(response) => response,
            Err(error) => return fail(format!("{name}: parsing response: {error}")),
        };
        results.push(json!({ "name": name, "response": response }));
    }

    match serde_json::to_string(&results) {
        Ok(json) => {
            println!("{json}");
            ExitCode::SUCCESS
        }
        Err(error) => fail(format!("serializing results: {error}")),
    }
}
