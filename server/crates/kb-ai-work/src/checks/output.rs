//! The end of what a command printed, made safe to store and show: colours and control characters gone, bytes that
//! are not UTF-8 replaced, secrets masked, at most [`TAIL_LINES`] lines and [`TAIL_BYTES`] bytes.

use std::collections::VecDeque;
use std::sync::LazyLock;

use kb_base::secrets::redact;
use regex::Regex;

/// The most lines a check keeps of a command's output.
pub const TAIL_LINES: usize = 200;
/// The most bytes a check keeps of a command's output.
pub const TAIL_BYTES: usize = 64 * 1024;

/// Terminal escape sequences: colours and cursor moves (CSI), titles and links (OSC), and the two-byte ones.
static ESCAPES: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\x1b\[[0-?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?|\x1b[ -/]*[0-~]").expect("a fixed pattern")
});

/// A word that a test runner, a linter or a compiler begins its bad news with.
static BAD_NEWS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)\b(?:fail(?:ed|ure|s)?|errors?|panicked)\b|[✗✕×✘]").expect("a fixed pattern"));
/// The good news in the same words: "0 failed".
static NONE_FAILED: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"(?i)\b(?:0|no) (?:fail|error)").expect("a fixed pattern"));
/// The most characters of [`what_failed`].
const MOST_SAID: usize = 160;

/// The line of an output that says what failed: the first one with a word for it, else the last one that says anything.
pub(super) fn what_failed(tail: &str) -> Option<String> {
    let lines = || tail.lines().map(str::trim).filter(|line| !line.is_empty());
    let line =
        lines().find(|line| BAD_NEWS.is_match(line) && !NONE_FAILED.is_match(line)).or_else(|| lines().next_back())?;
    let said: String = line.chars().take(MOST_SAID).collect();
    Some(if said.len() < line.len() { format!("{}…", said.trim_end()) } else { said })
}

/// Collects the end of an output that arrives in pieces.
#[derive(Debug, Default)]
pub struct Tail {
    lines: VecDeque<String>,
    bytes: usize,
    pending: Vec<u8>,
    cut: bool,
}

/// One line as it would stand on a terminal: what a carriage return overwrote is gone, so are colours and control
/// characters, and secrets are masked.
fn clean(raw: &[u8]) -> String {
    let text = String::from_utf8_lossy(raw);
    let text = text.trim_end_matches(['\r', '\n']);
    let shown = text.rsplit('\r').next().unwrap_or_default();
    let plain = ESCAPES.replace_all(shown, "");
    let printable: String = plain.chars().filter(|c| *c == '\t' || !c.is_control()).collect();
    redact(&printable)
}

/// The last `max` bytes of `text`, starting on a character.
fn end_of(text: &str, max: usize) -> &str {
    let mut at = text.len().saturating_sub(max);
    while !text.is_char_boundary(at) {
        at += 1;
    }
    &text[at..]
}

impl Tail {
    fn keep(&mut self, mut line: String) {
        if line.len() > TAIL_BYTES {
            line = end_of(&line, TAIL_BYTES).to_string();
            self.cut = true;
        }
        self.bytes += line.len() + 1;
        self.lines.push_back(line);
        while self.lines.len() > TAIL_LINES || self.bytes > TAIL_BYTES + 1 {
            let Some(gone) = self.lines.pop_front() else { break };
            self.bytes -= gone.len() + 1;
            self.cut = true;
            // the oldest line that does not fit whole still gives its end
            if self.lines.len() < TAIL_LINES && self.bytes < TAIL_BYTES {
                let end = end_of(&gone, TAIL_BYTES - self.bytes).to_string();
                self.bytes += end.len() + 1;
                self.lines.push_front(end);
                break;
            }
        }
    }

    /// Takes the next piece of output; a piece may end in the middle of a line or of a character.
    pub fn push(&mut self, chunk: &[u8]) {
        let mut rest = chunk;
        while let Some(at) = rest.iter().position(|b| *b == b'\n') {
            self.pending.extend_from_slice(&rest[..at]);
            rest = &rest[at + 1..];
            let line = std::mem::take(&mut self.pending);
            self.keep(clean(&line));
        }
        self.pending.extend_from_slice(rest);
        // a line with no end (a progress bar, a minified file): only its end matters
        if self.pending.len() > 2 * TAIL_BYTES {
            self.pending.drain(..self.pending.len() - TAIL_BYTES);
            self.cut = true;
        }
    }

    /// The kept lines, and whether anything before them was left out.
    pub fn finish(mut self) -> (String, bool) {
        if !self.pending.is_empty() {
            let line = std::mem::take(&mut self.pending);
            self.keep(clean(&line));
        }
        let joined = Vec::from(self.lines).join("\n");
        (joined, self.cut)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tail(chunks: &[&[u8]]) -> (String, bool) {
        let mut tail = Tail::default();
        for chunk in chunks {
            tail.push(chunk);
        }
        tail.finish()
    }

    #[test]
    fn the_line_that_says_what_failed_is_found() {
        for (tail, line) in [
            (
                " RUN  v2\n FAIL  filters.test.ts > opens the same filters\nTests 1 failed",
                "FAIL  filters.test.ts > opens the same filters",
            ),
            ("test a ... ok\ntest result: 4 passed; 0 failed\ntest b ... FAILED", "test b ... FAILED"),
            ("  ✗ giữ bộ lọc\nerror: 1 test", "✗ giữ bộ lọc"),
            ("one\nit does not fit\n\n", "it does not fit"),
        ] {
            assert_eq!(what_failed(tail).as_deref(), Some(line), "{tail}");
        }
        assert_eq!(what_failed(" \n"), None);
        let long = what_failed(&format!("error {}", "ệ".repeat(400))).expect("a line");
        assert_eq!((long.chars().count(), long.ends_with('…')), (161, true));
    }

    #[test]
    fn colours_control_characters_and_overwritten_text_are_removed() {
        let (text, cut) =
            tail(&[b"\x1b[31mred\x1b[0m done\r\n", b"10%\r50%\r100%\n", b"\x1b]0;title\x07bell\x07\x08\ttab"]);
        assert_eq!(text, "red done\n100%\nbell\ttab");
        assert!(!cut);
    }

    #[test]
    fn bytes_that_are_not_utf8_are_replaced_and_a_split_character_survives() {
        let word = "lọc".as_bytes();
        let (text, _) = tail(&[&word[..2], &word[2..], b"\xff\xfe!"]);
        assert_eq!(text, "lọc\u{fffd}\u{fffd}!");
    }

    #[test]
    fn secrets_are_masked() {
        let (text, _) = tail(&[b"API_TOKEN=abc123456789\nkey sk-ant-abcdefgh12345\n"]);
        assert_eq!(text, "API_TOKEN=••••••••\nkey sk-••••");
    }

    #[test]
    fn only_the_last_200_lines_are_kept() {
        let all: String = (1..=500).map(|n| format!("line {n}\n")).collect();
        let (text, cut) = tail(&[all.as_bytes()]);
        assert!(cut);
        assert_eq!(text.lines().count(), TAIL_LINES);
        assert!(text.starts_with("line 301\n") && text.ends_with("line 500"), "{text}");
    }

    #[test]
    fn a_long_line_before_the_last_one_keeps_its_end() {
        let long = format!("{}\nEND\n", "a".repeat(300_000));
        let (text, cut) = tail(&[long.as_bytes()]);
        assert!(cut);
        assert_eq!(text.len(), TAIL_BYTES);
        assert!(text.starts_with("aaaa") && text.ends_with("a\nEND"), "{}", &text[text.len() - 20..]);
    }

    #[test]
    fn at_most_64_kib_are_kept_also_of_one_endless_line() {
        let long = "é".repeat(200_000);
        let (text, cut) = tail(&[long.as_bytes()]);
        assert!(cut);
        assert!(text.len() <= TAIL_BYTES, "{}", text.len());
        assert!(text.ends_with('é'));
        let lines: String = (0..100).map(|n| format!("{n} {}\n", "x".repeat(2000))).collect();
        let (text, cut) = tail(&[lines.as_bytes()]);
        assert!(cut && text.len() <= TAIL_BYTES + 1 && text.ends_with(&format!("99 {}", "x".repeat(2000))));
    }
}
