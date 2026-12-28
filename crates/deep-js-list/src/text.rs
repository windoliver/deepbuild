pub(crate) fn is_word(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || byte == b'_'
}

fn is_js_space(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n' | '\u{b}' | '\u{c}' | '\r' | ' ' | '\u{a0}' | '\u{1680}' | '\u{2000}'
            ..='\u{200a}'
                | '\u{2028}'
                | '\u{2029}'
                | '\u{202f}'
                | '\u{205f}'
                | '\u{3000}'
                | '\u{feff}'
    )
}

fn spaces_then(text: &str, from: usize, next: char) -> bool {
    text[from..].chars().find(|c| !is_js_space(*c)) == Some(next)
}

fn word_starts_at(text: &str, at: usize) -> bool {
    at == 0 || !is_word(text.as_bytes()[at - 1])
}

fn word_ends_at(text: &str, at: usize) -> bool {
    text.as_bytes().get(at).is_none_or(|b| !is_word(*b))
}

fn found<'t>(text: &'t str, word: &'t str) -> impl Iterator<Item = usize> + 't {
    memchr::memmem::find_iter(text.as_bytes(), word.as_bytes())
}

fn called(text: &str, word: &str) -> bool {
    found(text, word).any(|at| word_starts_at(text, at) && spaces_then(text, at + word.len(), '('))
}

fn dot_only(text: &str) -> bool {
    found(text, ".only").any(|at| word_ends_at(text, at + 5))
}

pub(crate) fn marks_test(body: &str, node: bool) -> bool {
    called(body, "skip") || (node && called(body, "todo"))
}

pub(crate) fn focuses_any(source: &str) -> bool {
    dot_only(source) || called(source, "fit") || called(source, "fdescribe")
}

pub(crate) fn may_focus(source: &str) -> bool {
    dot_only(source)
        || found(source, "only")
            .any(|at| word_starts_at(source, at) && spaces_then(source, at + 4, ':'))
}

pub(crate) struct Lines<'s> {
    source: &'s [u8],
    at: usize,
    line: u32,
}

impl<'s> Lines<'s> {
    pub(crate) fn new(source: &'s str) -> Self {
        Lines {
            source: source.as_bytes(),
            at: 0,
            line: 1,
        }
    }

    pub(crate) fn line_of(&mut self, offset: usize) -> u32 {
        if offset < self.at {
            self.at = 0;
            self.line = 1;
        }
        let bytes = self.source;
        for i in
            memchr::memchr3_iter(b'\n', b'\r', 0xE2, &bytes[self.at..offset]).map(|i| i + self.at)
        {
            let ends = match bytes[i] {
                b'\n' => true,
                b'\r' => bytes.get(i + 1) != Some(&b'\n'),
                _ => {
                    bytes.get(i + 1) == Some(&0x80) && matches!(bytes.get(i + 2), Some(0xA8 | 0xA9))
                }
            };
            self.line += u32::from(ends);
        }
        self.at = offset;
        self.line
    }
}

pub fn push_json(out: &mut String, text: &str) {
    out.push('"');
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}
