//! wasm-bindgen boundary for the isolated Oasis proofing engine.
//!
//! Every function returns a JSON string. The JS/worker layer never receives a
//! Rust trap for a payload error: validation failures are typed JSON errors.
//! The crate contains no Oasis document model, layout, selection, history or
//! OOXML logic.

pub mod engine;
pub mod locale;
pub mod utf16;

use wasm_bindgen::prelude::*;

/// Install a readable panic message in browser consoles. Not needed for native
/// builds; the wasm entry point calls it once.
#[wasm_bindgen]
pub fn init_panic_hook() {
    #[cfg(target_arch = "wasm32")]
    console_error_panic_hook::set_once();
}

#[wasm_bindgen]
pub fn api_version() -> String {
    engine::api_version()
}

#[wasm_bindgen]
pub fn engine_info() -> String {
    engine::engine_info()
}

/// Install a Hunspell dictionary in memory. Returns a JSON result with the new
/// dictionary generation; callers must confirm `installed` and
/// `has_dictionary` before reporting the locale ready.
#[wasm_bindgen]
pub fn load_dictionary(locale: &str, aff_bytes: &[u8], dic_bytes: &[u8]) -> String {
    engine::load_dictionary(locale, aff_bytes, dic_bytes)
}

#[wasm_bindgen]
pub fn dictionary_status(request_json: &str) -> String {
    engine::dictionary_status(request_json)
}

#[wasm_bindgen]
pub fn check_paragraph(request_json: &str) -> String {
    engine::check_paragraph(request_json)
}

#[wasm_bindgen]
pub fn suggest(request_json: &str) -> String {
    engine::suggest(request_json)
}

#[wasm_bindgen]
pub fn add_word(word: &str) -> String {
    engine::add_word(word)
}

#[wasm_bindgen]
pub fn remove_word(word: &str) -> String {
    engine::remove_word(word)
}

#[wasm_bindgen]
pub fn ignore_word(word: &str) -> String {
    engine::ignore_word(word)
}

#[wasm_bindgen]
pub fn reset_session() -> String {
    engine::reset_session()
}
