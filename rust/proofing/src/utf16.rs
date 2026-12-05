//! UTF-16 ↔ UTF-8 byte boundary map.
//!
//! Oasis positions are half-open UTF-16 `[start, end)`; craft-proof reports
//! UTF-8 byte offsets. One map per paragraph converts both directions. A position
//! that falls inside a surrogate pair (or any non-boundary) is rejected instead
//! of being rounded.

use std::ops::Range;

#[derive(Debug, Clone)]
pub struct Utf16Index {
    /// `(utf16 offset, byte offset)` for every char start, plus the end sentinel.
    points: Vec<(u32, usize)>,
    len_utf16: u32,
}

impl Utf16Index {
    pub fn new(text: &str) -> Self {
        let mut points = Vec::with_capacity(text.chars().count() + 1);
        let mut utf16 = 0u32;
        for (byte, ch) in text.char_indices() {
            points.push((utf16, byte));
            utf16 += ch.len_utf16() as u32;
        }
        points.push((utf16, text.len()));
        Self {
            points,
            len_utf16: utf16,
        }
    }

    pub fn len_utf16(&self) -> u32 {
        self.len_utf16
    }

    /// UTF-16 boundary → byte offset. `None` for surrogate halves, reversed or
    /// out-of-bounds values.
    pub fn byte_offset(&self, utf16: u32) -> Option<usize> {
        self.points
            .binary_search_by_key(&utf16, |&(u16_offset, _)| u16_offset)
            .ok()
            .map(|index| self.points[index].1)
    }

    /// Byte boundary → UTF-16 offset. `None` when `byte` is not a char boundary.
    pub fn utf16_offset(&self, byte: usize) -> Option<u32> {
        self.points
            .binary_search_by_key(&byte, |&(_, byte_offset)| byte_offset)
            .ok()
            .map(|index| self.points[index].0)
    }

    /// Byte range → half-open UTF-16 range, rejecting non-boundaries.
    pub fn utf16_range(&self, range: Range<usize>) -> Option<Range<u32>> {
        let start = self.utf16_offset(range.start)?;
        let end = self.utf16_offset(range.end)?;
        (start < end).then_some(start..end)
    }

    /// UTF-16 range → byte range, rejecting non-boundaries and reversed ranges.
    pub fn byte_range(&self, range: Range<u32>) -> Option<Range<usize>> {
        let start = self.byte_offset(range.start)?;
        let end = self.byte_offset(range.end)?;
        (start < end).then_some(start..end)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn roundtrip(text: &str) {
        let index = Utf16Index::new(text);
        assert_eq!(index.len_utf16(), text.encode_utf16().count() as u32);
        for (byte, _) in text
            .char_indices()
            .chain(std::iter::once((text.len(), ' ')))
        {
            let utf16 = index.utf16_offset(byte).expect("char boundary");
            assert_eq!(index.byte_offset(utf16), Some(byte));
        }
    }

    #[test]
    fn ascii_and_accents_roundtrip() {
        roundtrip("");
        roundtrip("O autor apresentou a contestaçao.");
        roundtrip("coração, saúde, seje");
    }

    #[test]
    fn astral_and_zwj_roundtrip() {
        roundtrip("A 😀 B 👩‍💻 C");
    }

    #[test]
    fn decomposed_combining_marks_roundtrip() {
        roundtrip("tambie\u{301}n");
    }

    #[test]
    fn surrogate_halves_are_rejected() {
        let index = Utf16Index::new("A😀B");
        // 😀 occupies UTF-16 [1, 3); 2 is the low surrogate, not a boundary.
        assert_eq!(index.byte_offset(0), Some(0));
        assert_eq!(index.byte_offset(1), Some(1));
        assert_eq!(index.byte_offset(2), None);
        assert_eq!(index.byte_offset(3), Some(5));
        assert_eq!(index.byte_offset(4), Some(6));
        assert_eq!(index.byte_range(1..2), None);
        assert_eq!(index.byte_range(2..3), None);
        assert_eq!(index.byte_range(1..3), Some(1..5));
    }

    #[test]
    fn empty_and_invalid_ranges() {
        let index = Utf16Index::new("");
        assert_eq!(index.len_utf16(), 0);
        assert_eq!(index.byte_range(0..0), None);
        assert_eq!(index.byte_range(0..1), None);
        let index = Utf16Index::new("abc");
        assert_eq!(index.byte_range(0..4), None);
        #[allow(clippy::reversed_empty_ranges)]
        let reversed = 2..1;
        assert_eq!(index.byte_range(reversed), None);
    }
}
