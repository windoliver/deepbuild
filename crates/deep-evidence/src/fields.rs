// The header, field-name and auth-scheme rules are ported from makecindy/cindy
// apps/desktop/src/main/log-upload/redact.ts at commit 82d44ec3eedb923e268ae963114a09849ee62655.
//
// Copyright 2026 XD Inc.
// Licensed under the Apache License, Version 2.0 (the "License"); you may not use this file except in
// compliance with the License. You may obtain a copy of the License at
// http://www.apache.org/licenses/LICENSE-2.0
// Unless required by applicable law or agreed to in writing, software distributed under the License is
// distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and limitations under the License.
//
// Changed from the original: names are split into parts and a secret word must be a whole part, so
// `input_tokens` keeps its value; the rules are a scan from keyword hits instead of regexes, and keep the
// field name and quotes with the value masked; Cindy's email, home-path and URL-query rules are not ported.
// Ported again to Rust from packages/evidence/src/fields.ts (#4597), masking the same bytes.

use crate::text::{is_js_space, Text};
use std::collections::HashMap;

pub const FIELD_TRIGGERS: [&[u8]; 8] = [
    b"passw",
    b"pwd",
    b"secret",
    b"token",
    b"key",
    b"credential",
    b"authorization",
    b"cookie",
];

const WORDS: [&[u8]; 14] = [
    b"password",
    b"passwd",
    b"pwd",
    b"secret",
    b"token",
    b"credential",
    b"credentials",
    b"authorization",
    b"cookie",
    b"apikey",
    b"accesskey",
    b"clientsecret",
    b"privatekey",
    b"sessionkey",
];
const PAIRS: [(&[u8], &[u8]); 5] = [
    (b"api", b"key"),
    (b"access", b"key"),
    (b"client", b"secret"),
    (b"private", b"key"),
    (b"session", b"key"),
];
const HEADERS: [&[u8]; 5] = [
    b"authorization",
    b"proxy-authorization",
    b"cookie",
    b"set-cookie",
    b"x-api-key",
];
const SCHEMES: [&[u8]; 9] = [
    b"bearer",
    b"basic",
    b"digest",
    b"negotiate",
    b"ntlm",
    b"token",
    b"bot",
    b"apikey",
    b"aws4-hmac-sha256",
];
const FILE_TYPES: [&[u8]; 46] = [
    b"c", b"cc", b"cfg", b"cjs", b"conf", b"cpp", b"cs", b"css", b"dart", b"ex", b"exs", b"go",
    b"h", b"hpp", b"html", b"ini", b"java", b"js", b"json", b"jsx", b"kt", b"log", b"lua", b"md",
    b"mjs", b"php", b"pl", b"proto", b"py", b"rb", b"rs", b"scala", b"sh", b"sql", b"svelte",
    b"swift", b"tf", b"toml", b"ts", b"tsx", b"txt", b"vue", b"xml", b"yaml", b"yml", b"zig",
];
const MAX_TYPE: isize = 256;
const TYPE_WORDS: usize = 3;
const OPERATOR: &[u8] = b"#<>=!|&?-+*/%^~:";
const MAX_ESCAPE: isize = 15;
const SPACED_KEY: isize = 64;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Range {
    pub from: isize,
    pub to: isize,
    pub replacement: Option<Vec<u8>>,
}

impl Range {
    pub fn plain(from: isize, to: isize) -> Range {
        Range {
            from,
            to,
            replacement: None,
        }
    }
}

fn is_name_char(c: Option<u8>) -> bool {
    matches!(
        c,
        Some(b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'_' | b'.' | b'-')
    )
}
fn is_quote(c: Option<u8>) -> bool {
    matches!(c, Some(b'"' | b'\'' | b'`'))
}
fn is_word(c: Option<u8>) -> bool {
    matches!(c, Some(b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'_'))
}
fn is_blank(c: Option<u8>) -> bool {
    matches!(c, Some(b' ' | b'\t'))
}
fn layered(n: isize) -> bool {
    (n & (n + 1)) == 0
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Layer {
    Quote,
    Escaped,
    Outer,
}

fn layer(n: isize, p: isize) -> Layer {
    if n < p || (n - p) % (p + 1) != 0 {
        return Layer::Outer;
    }
    if ((n - p) / (p + 1)) % 2 != 0 {
        Layer::Escaped
    } else {
        Layer::Quote
    }
}

fn skip_blanks(t: Text, mut at: isize) -> isize {
    while is_blank(t.get(at)) {
        at += 1;
    }
    at
}

fn lower(bytes: &[u8]) -> Vec<u8> {
    bytes.to_ascii_lowercase()
}

fn split_parts(name: &[u8]) -> Vec<Vec<u8>> {
    let separator = |c: u8| matches!(c, b'_' | b'.' | b' ' | b':' | b'-');
    let mut pieces: Vec<&[u8]> = Vec::new();
    let mut from = 0;
    let mut i = 0;
    while i < name.len() {
        if separator(name[i]) {
            pieces.push(&name[from..i]);
            while i < name.len() && separator(name[i]) {
                i += 1;
            }
            from = i;
        } else {
            i += 1;
        }
    }
    pieces.push(&name[from..]);
    let mut parts = Vec::new();
    for piece in pieces {
        let at = |k: usize| piece.get(k).copied();
        let mut from = 0;
        for q in 1..piece.len() {
            let before = piece[q - 1];
            let here = piece[q];
            let lower_then_upper = (before.is_ascii_lowercase() || before.is_ascii_digit())
                && here.is_ascii_uppercase();
            let acronym_end = before.is_ascii_uppercase()
                && here.is_ascii_uppercase()
                && at(q + 1).is_some_and(|c| c.is_ascii_lowercase());
            if lower_then_upper || acronym_end {
                parts.push(lower(&piece[from..q]));
                from = q;
            }
        }
        parts.push(lower(&piece[from..]));
    }
    parts
}

#[derive(Default)]
pub struct Names(HashMap<Vec<u8>, bool>);

impl Names {
    fn secret(&mut self, name: &[u8]) -> bool {
        if let Some(&known) = self.0.get(name) {
            return known;
        }
        let parts = split_parts(name);
        let secret = parts.iter().enumerate().any(|(i, part)| {
            WORDS.contains(&&part[..])
                || PAIRS
                    .iter()
                    .any(|(a, b)| part == a && parts.get(i + 1).is_some_and(|next| next == b))
        });
        if self.0.len() >= 4096 {
            self.0.clear();
        }
        self.0.insert(name.to_vec(), secret);
        secret
    }
}

fn json_escape(name: &[u8]) -> usize {
    match name.first() {
        Some(b'b' | b'f' | b'n' | b'r' | b't' | b'B' | b'F' | b'N' | b'R' | b'T') => 1,
        Some(b'u' | b'U') if name.len() >= 5 && name[1..5].iter().all(u8::is_ascii_hexdigit) => 5,
        _ => 0,
    }
}

fn scheme(t: Text, at: isize) -> bool {
    SCHEMES.iter().any(|word| {
        let end = at + word.len() as isize;
        t.slice(at, end).eq_ignore_ascii_case(word)
            && end <= t.len()
            && (end == t.len() || matches!(t.get(end), Some(b' ' | b'\t' | b'\r' | b'\n')))
    })
}

fn json_literal(t: Text, at: isize) -> isize {
    let mut end = -1;
    let mut i = at;
    if t.is(i, b'-') {
        i += 1;
    }
    if t.get(i).is_some_and(|c| c.is_ascii_digit()) {
        i += 1;
        while matches!(
            t.get(i),
            Some(b'0'..=b'9' | b'.' | b'e' | b'E' | b'+' | b'-')
        ) {
            i += 1;
        }
        end = i;
    } else {
        for word in [&b"true"[..], b"false", b"null"] {
            if t.starts(at, word) {
                end = at + word.len() as isize;
                break;
            }
        }
    }
    if end < 0 {
        return -1;
    }
    match t.get(end) {
        None => end,
        Some(c) if is_js_space(c) || matches!(c, b',' | b'}' | b']' | b'\\') => end,
        _ => -1,
    }
}

fn position(t: Text, at: isize) -> bool {
    let mut i = at;
    while t.get(i).is_some_and(|c| c.is_ascii_digit()) {
        i += 1;
    }
    i > at
        && !matches!(
            t.get(i),
            Some(b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'_' | b'.')
        )
}

fn compound(t: Text, at: isize) -> isize {
    let c = t.get(at);
    if (t.starts(at, b"??") || t.starts(at, b"||")) && t.is(at + 2, b'=') {
        return at + 2;
    }
    if matches!(c, Some(b'?' | b'+')) && t.is(at + 1, b'=') {
        return at + 1;
    }
    if c == Some(b':') {
        if t.is(at + 1, b':') && t.starts(at + 2, b":=") {
            return at + 2;
        }
        if t.starts(at + 1, b":=") {
            return at + 1;
        }
    }
    -1
}

fn string_prefix(t: Text, at: isize) -> isize {
    let letter = |i: isize| {
        matches!(
            t.get(i),
            Some(b'b' | b'f' | b'r' | b'u' | b'B' | b'F' | b'R' | b'U')
        )
    };
    let n = if letter(at) && letter(at + 1) {
        2
    } else if letter(at) {
        1
    } else {
        return -1;
    };
    let mut q = at + n;
    while t.is(q, b'\\') {
        q += 1;
    }
    if matches!(t.get(q), Some(b'"' | b'\'')) {
        at + n
    } else {
        -1
    }
}

fn digits_then_end(value: &[u8]) -> bool {
    let d = value.iter().take_while(|c| c.is_ascii_digit()).count();
    d > 0
        && (d == value.len()
            || matches!(
                value[d],
                b'.' | b',' | b';' | b':' | b'!' | b'?' | b')' | b']'
            ))
}

pub fn field_ranges(
    text: &[u8],
    hits: &[isize],
    mask: &[u8],
    names: &mut Names,
    mut unfinished: Option<&mut Vec<isize>>,
) -> Vec<Range> {
    let t = Text(text);
    let mut ranges: Vec<Range> = Vec::new();
    let mut read: isize = 0;
    let mut line = Line::default();
    let mut brackets = Brackets::default();
    let push = |ranges: &mut Vec<Range>, read: &mut isize, range: Range| {
        *read = (*read).max(range.to);
        if range.to > range.from || range.replacement.is_some() {
            ranges.push(range);
        }
    };
    for &hit in hits {
        if hit < read {
            continue;
        }
        let mut start = hit;
        while start > read
            && is_name_char(t.get(start - 1))
            && !(t.is(start - 2, b'\\')
                && !t.is(start - 1, b'u')
                && escaped(t, start - 1, {
                    line.end(t, hit);
                    line.escape
                }))
        {
            start -= 1;
        }
        let mut at = hit;
        while is_name_char(t.get(at))
            || (t.is(at, b':') && t.is(at + 1, b':') && is_name_char(t.get(at + 2)))
        {
            at += if t.is(at, b':') { 2 } else { 1 };
        }
        if t.is(start - 1, b' ') || t.is(at, b' ') {
            (start, at) = spaced_key(t, start, at, read);
        }
        read = at;
        let mut name = t.slice(start, at);
        if t.is(start - 1, b'\\') {
            let skip = json_escape(name);
            if skip > 0 && names.secret(&name[skip..]) {
                start += skip as isize;
                name = &name[skip..];
            }
        }
        if !names.secret(name) {
            continue;
        }
        let ldif = t.starts(at, b"::") && is_blank(t.get(at + 2));
        if ldif {
            at += 1;
        } else if t.starts(at, b"::") && !matches!(t.get(at + 2).unwrap_or(b'='), b'=' | b':') {
            continue;
        }
        let before = t.get(start - 1);
        let mut slashes = 0;
        if is_quote(before) {
            while slashes < MAX_ESCAPE && t.is(start - 2 - slashes, b'\\') {
                slashes += 1;
            }
        }
        let key_quote: Vec<u8> = match before {
            Some(q) if is_quote(before) && layered(slashes) => {
                let mut quote = vec![b'\\'; slashes as usize];
                quote.push(q);
                quote
            }
            _ => Vec::new(),
        };
        let quoted_key = !key_quote.is_empty() && t.starts(at, &key_quote);
        if quoted_key {
            at += key_quote.len() as isize;
        }
        let member = !quoted_key && matches!(t.get(at), Some(b'?' | b'!')) && t.is(at + 1, b':');
        if member {
            at += 1;
        }
        let spaced = is_blank(t.get(at));
        at = skip_blanks(t, at);
        if !quoted_key {
            at = at.max(compound(t, at));
        }
        let separator = t.get(at);
        if separator != Some(b':') && separator != Some(b'=') {
            continue;
        }
        if separator == Some(b':') {
            let extension = match name.iter().rposition(|&c| c == b'.') {
                Some(dot) => &name[dot + 1..],
                None => name,
            };
            if FILE_TYPES.contains(&&lower(extension)[..]) && position(t, at + 1) {
                continue;
            }
        }
        if separator == Some(b'=') && t.is(at + 1, b'=') {
            continue;
        }
        let colon = separator == Some(b':') && is_blank(t.get(at + 1));
        let arrow = separator == Some(b'=') && t.is(at + 1, b'>');
        if arrow || (separator == Some(b':') && t.is(at + 1, b'=')) {
            at += 1;
        }
        if separator == Some(b'=') && !spaced && is_blank(t.get(at + 1)) {
            continue;
        }
        at = skip_blanks(t, at + 1);
        let eol = line.end(t, at);
        if at >= eol {
            continue;
        }
        if !quoted_key && separator == Some(b':') && HEADERS.contains(&&lower(name)[..]) {
            ranges.push(Range::plain(at, eol));
            continue;
        }
        if ldif {
            let mut end = eol;
            loop {
                let next = if t.starts(end, b"\r\n") {
                    end + 2
                } else if t.is(end, b'\n') {
                    end + 1
                } else {
                    -1
                };
                if next < 0 || !t.is(next, b' ') || t.is(next + 1, b' ') {
                    break;
                }
                let newline = t.find(b'\n', next);
                end = if newline < 0 {
                    t.len()
                } else if t.is(newline - 1, b'\r') {
                    newline - 1
                } else {
                    newline
                };
            }
            push(&mut ranges, &mut read, Range::plain(at, end));
            continue;
        }
        let url = t.starts(start - 3, b"://") || t.starts(start - 5, b":\\/\\/");
        if !quoted_key && !url && !ldif && separator == Some(b':') {
            let kind = annotation_end(t, at, eol);
            if kind > 0 {
                push(&mut ranges, &mut read, Range::plain(at, kind));
                at = skip_blanks(t, skip_blanks(t, kind) + 1);
            } else if member {
                continue;
            }
            if at >= eol {
                continue;
            }
        }
        let mut tagged = false;
        if colon {
            let limit = eol.min(at + MAX_TYPE);
            let mut v = at;
            let mut tags = at;
            let mut count = 0;
            while v < limit
                && matches!(t.get(v), Some(b'!' | b'&'))
                && !holds_field(t, hits, v, eol, names)
            {
                while v < limit && !is_blank(t.get(v)) && !is_quote(t.get(v)) {
                    v += 1;
                }
                if is_quote(t.get(v)) {
                    v = at;
                    break;
                }
                tags = v;
                count += 1;
                v = skip_blanks(t, v);
            }
            let mut q = v;
            while q - v < MAX_ESCAPE && t.is(q, b'\\') {
                q += 1;
            }
            let opens = v > at
                && v < eol
                && is_quote(t.get(q))
                && !matches!(
                    t.get(q + 1).unwrap_or(b' '),
                    b' ' | b'\t' | b')' | b';' | b',' | b'}' | b']'
                )
                && t.get(q + 1) != t.get(q);
            let quote = t.slice(v, q + 1).to_vec();
            let (close, closed) = if opens {
                closing_quote(t, q + 1, eol, &quote)
            } else {
                (0, false)
            };
            if closed {
                push(&mut ranges, &mut read, Range::plain(at, tags));
                let after = t.get(skip_blanks(t, close + quote.len() as isize));
                if matches!(after.unwrap_or(b'.'), b':' | b'=') {
                    continue;
                }
                at = v;
            } else if count > 1 && v < eol && !is_quote(t.get(q)) {
                push(&mut ranges, &mut read, Range::plain(at, tags));
                if holds_field(t, hits, v, eol, names) {
                    continue;
                }
                at = v;
                tagged = true;
            } else if v == at && t.is(at, b'&') && holds_field(t, hits, at, eol, names) {
                continue;
            }
        }
        let prefix = string_prefix(t, at);
        if prefix > 0 {
            at = prefix;
        }
        let mut quote_at = at;
        while quote_at - at < MAX_ESCAPE && t.is(quote_at, b'\\') {
            quote_at += 1;
        }
        let value_quote: Vec<u8> = if is_quote(t.get(quote_at)) && layered(quote_at - at) {
            t.slice(at, quote_at + 1).to_vec()
        } else {
            Vec::new()
        };
        if arrow && value_quote.is_empty() {
            continue;
        }
        let triple = value_quote.repeat(3);
        if !value_quote.is_empty() && t.starts(at, &triple) {
            let close = t.find_seq(&triple, at + triple.len() as isize);
            let end = if close < 0 || close > eol { eol } else { close };
            push(
                &mut ranges,
                &mut read,
                Range::plain(at + triple.len() as isize, end),
            );
            continue;
        }
        if !value_quote.is_empty()
            && !quoted_key
            && matches!(t.get(quote_at + 1).unwrap_or(b'\n'), b')' | b';' | b',')
        {
            continue;
        }
        if !value_quote.is_empty() {
            let from = at + value_quote.len() as isize;
            let (close, _) = closing_quote(t, from, eol, &value_quote);
            push(&mut ranges, &mut read, Range::plain(from, close));
            continue;
        }
        if scheme(t, at) {
            push(&mut ranges, &mut read, Range::plain(at, eol));
            continue;
        }
        let json: Option<Vec<u8>> = (quoted_key && key_quote.ends_with(b"\"")).then(|| {
            let mut json = key_quote.clone();
            json.extend_from_slice(mask);
            json.extend_from_slice(&key_quote);
            json
        });
        let mut scan = at;
        if !tagged && matches!(t.get(at), Some(b'{' | b'[')) {
            let mut escape: Vec<u8> = key_quote[..key_quote.len().saturating_sub(1)].to_vec();
            if !quoted_key {
                let mut quote = skip_blanks(t, at + 1);
                let mut k = quote;
                while t.is(k, b'\\') {
                    while t.is(k, b'\\') {
                        k += 1;
                    }
                    if !matches!(t.get(k), Some(b'n' | b't' | b'r')) {
                        break;
                    }
                    k = skip_blanks(t, k + 1);
                    quote = k;
                }
                let mut after = quote;
                while after - quote < MAX_ESCAPE && t.is(after, b'\\') {
                    after += 1;
                }
                if after > quote && t.is(after, b'"') && layered(after - quote) {
                    escape = t.slice(quote, after).to_vec();
                }
            }
            let (far, closed) = if json.is_some() && escape.is_empty() && !line.quoted() {
                brackets.end(t, at)
            } else {
                (-1, false)
            };
            if closed {
                push(
                    &mut ranges,
                    &mut read,
                    Range {
                        from: at,
                        to: far,
                        replacement: json,
                    },
                );
                continue;
            }
            if far >= 0 && (far >= t.len() || t.slice(far, t.len()).iter().all(|&c| is_js_space(c)))
            {
                if let Some(unfinished) = unfinished.as_deref_mut() {
                    unfinished.push(start);
                }
            }
            let limit = if !escape.is_empty() && (json.is_some() || !quoted_key) {
                line.newline
            } else {
                eol
            };
            let (end, ended) = nested_end(t, at, limit, &escape);
            let mut next = end;
            while t.is(next, b'\\') {
                next += 1;
            }
            if !(ended
                && !quoted_key
                && end < eol
                && !is_quote(t.get(next))
                && !t.any(end, b" \t\r\x0c\x0b;,.)]}"))
            {
                let range = if ended {
                    Range {
                        from: at,
                        to: end,
                        replacement: json,
                    }
                } else {
                    Range::plain(at, end.max(far))
                };
                push(&mut ranges, &mut read, range);
                continue;
            }
            scan = end;
        }
        let words = colon && !url;
        let next_word = |end: isize, names: &mut Names| -> isize {
            let next = skip_blanks(t, end);
            if next >= eol
                || t.any(next, OPERATOR)
                || t.any(next, b" \t\r\x0c\x0b;,\"'`)]}\\")
                || holds_field(t, hits, next, eol, names)
            {
                -1
            } else {
                next
            }
        };
        let literal = if json.is_some() {
            json_literal(t, at)
        } else {
            -1
        };
        let after = if literal > 0 && words && is_blank(t.get(literal)) {
            next_word(literal, names)
        } else {
            -1
        };
        if literal > 0 && after < 0 {
            push(
                &mut ranges,
                &mut read,
                Range {
                    from: at,
                    to: literal,
                    replacement: json,
                },
            );
            continue;
        }
        let query = t.is(start - 1, b'?')
            || t.is(start - 1, b'&')
            || (t.starts(start - 5, b"u0026") && t.is(start - 6, b'\\'));
        let stops: &[u8] = if url {
            b" \t\r\x0c\x0b\"'`<>"
        } else {
            b" \t\r\x0c\x0b;,\"'`"
        };
        let mut open: Vec<u8> = Vec::new();
        let mut end = scan;
        loop {
            if words && is_blank(t.get(end)) {
                let next = next_word(end, names);
                if next >= 0 {
                    end = next;
                }
            }
            if !(end < eol
                && !t.any(end, stops)
                && !(t.is(end, b'&') && (query || (end == at && !words))))
            {
                break;
            }
            let c = t.get(end).unwrap_or(0);
            if (url && matches!(c, b'/' | b'?' | b'#')) || (query && c == b'#') {
                break;
            }
            let opener = match c {
                b')' => Some(b'('),
                b']' => Some(b'['),
                b'}' => Some(b'{'),
                _ => None,
            };
            if let Some(opener) = opener {
                if open.last() != Some(&opener) {
                    let mut next = end;
                    while next < eol && t.any(next, b")]}.!?:") {
                        next += 1;
                    }
                    if next == eol || t.any(next, b" \t\r\x0c\x0b;,\"'") {
                        break;
                    }
                    end = next;
                    continue;
                }
                open.pop();
            } else if matches!(c, b'(' | b'[' | b'{') {
                open.push(c);
            }
            if c != b'\\' {
                end += 1;
                continue;
            }
            let mut j = end;
            while j < eol && t.is(j, b'\\') {
                j += 1;
            }
            let n = j - end;
            let p = line.escape;
            if (query && t.starts(j, b"u0026")) || (url && t.is(j, b'/')) {
                break;
            }
            if words && (j >= eol || t.is(j, b'"')) {
                break;
            }
            if j < eol && t.is(j, b'"') {
                let kind = layer(n, p);
                if kind != Layer::Outer {
                    end = j - if kind == Layer::Quote { p } else { 2 * p + 1 };
                }
                break;
            }
            if j < eol && t.is(j, b'\'') {
                end += n - (n % if p != 0 { p + 1 } else { 2 });
                break;
            }
            end = (j + 1).min(eol);
        }
        if url {
            let value = t.slice(at, end);
            match value.iter().rposition(|&c| c == b'@') {
                Some(host) => end = at + host as isize,
                None if digits_then_end(value) => continue,
                None => {}
            }
        }
        while end > at && t.any(end - 1, b".!?:") && (end == eol || t.any(end, b" \t\r\n")) {
            end -= 1;
        }
        push(&mut ranges, &mut read, Range::plain(at, end));
    }
    ranges
}

fn first_hit(hits: &[isize], at: isize) -> usize {
    hits.partition_point(|&hit| hit < at)
}

fn holds_field(t: Text, hits: &[isize], from: isize, eol: isize, names: &mut Names) -> bool {
    let mut h = first_hit(hits, from);
    let mut k = from;
    while k < eol && !is_blank(t.get(k)) && h < hits.len() {
        if !is_name_char(t.get(k)) {
            k += 1;
            continue;
        }
        let name = k;
        while is_name_char(t.get(k)) {
            k += 1;
        }
        let mut hit = false;
        while h < hits.len() && hits[h] < k {
            hit = hit || hits[h] >= name;
            h += 1;
        }
        if hit && field_at(t, name, k, names) {
            return true;
        }
    }
    false
}

fn field_at(t: Text, start: isize, end: isize, names: &mut Names) -> bool {
    let name = t.slice(start, end);
    let skip = if t.is(start - 1, b'\\') {
        json_escape(name)
    } else {
        0
    };
    if !names.secret(name) && !(skip > 0 && names.secret(&name[skip..])) {
        return false;
    }
    let mut close = end;
    while close - end < MAX_ESCAPE && t.is(close, b'\\') {
        close += 1;
    }
    let at = skip_blanks(
        t,
        if is_quote(t.get(close)) {
            close + 1
        } else {
            end
        },
    );
    let c = t.get(at);
    c == Some(b':')
        || c == Some(b'=')
        || compound(t, at) > 0
        || (matches!(c, Some(b'?' | b'!')) && t.is(at + 1, b':'))
}

fn spaced_key(t: Text, start: isize, at: isize, read: isize) -> (isize, isize) {
    let mut from = start;
    let mut to = at;
    while from > read
        && start - from < SPACED_KEY
        && (is_name_char(t.get(from - 1)) || t.is(from - 1, b' '))
    {
        from -= 1;
    }
    while to - at < SPACED_KEY && (is_name_char(t.get(to)) || t.is(to, b' ')) {
        to += 1;
    }
    let separator = t.get(skip_blanks(t, to + 1));
    if is_quote(t.get(from - 1))
        && t.get(to) == t.get(from - 1)
        && matches!(separator, Some(b':' | b'='))
    {
        (from, to)
    } else {
        (start, at)
    }
}

fn escaped(t: Text, at: isize, p: isize) -> bool {
    let mut n = 0;
    while t.is(at - 1 - n, b'\\') {
        n += 1;
    }
    n % (p + 1) == 0 && (n / (p + 1)) % 2 == 1
}

#[derive(Clone, Copy)]
struct Open {
    quote: isize,
    stop: isize,
    from: isize,
}

struct Line {
    newline: isize,
    start: isize,
    json: bool,
    apostrophes: bool,
    pos: isize,
    open: Vec<Open>,
    escape: isize,
}

impl Default for Line {
    fn default() -> Self {
        Line {
            newline: -1,
            start: 0,
            json: false,
            apostrophes: false,
            pos: 0,
            open: Vec::new(),
            escape: 0,
        }
    }
}

impl Line {
    fn quoted(&self) -> bool {
        self.json && !self.open.is_empty()
    }

    fn end(&mut self, t: Text, at: isize) -> isize {
        if self.newline < at {
            self.start = t.rfind(b'\n', at - 1) + 1;
            let found = t.find(b'\n', at);
            self.newline = if found < 0 { t.len() } else { found };
            let mut first = skip_blanks(t, self.start);
            let second = t.get(skip_blanks(t, first + 1));
            self.json = (t.is(first, b'{') && matches!(second, Some(b'"' | b'\'' | b'}')))
                || (t.is(first, b'[') && matches!(second, Some(b'{' | b'[' | b'"' | b'\'' | b']')))
                || (t.is(first, b'"') && pretty_line(t, first, self.newline));
            self.apostrophes = second == Some(b'\'');
            let mut k = first;
            while !self.json && k < self.newline - 1 {
                if (t.is(k, b'{') && t.is(k + 1, b'"'))
                    || (t.is(k, b'[') && matches!(t.get(k + 1), Some(b'{' | b'"')))
                {
                    first = k;
                    self.json = true;
                }
                k += 1;
            }
            self.pos = if self.json { first } else { self.start };
            self.open.clear();
        }
        let eol = self.newline - if t.is(self.newline - 1, b'\r') { 1 } else { 0 };
        self.escape = 0;
        if !self.json {
            return eol;
        }
        while self.pos < at {
            let c = t.get(self.pos);
            let top = self.open.last().map(|o| o.quote);
            if top == Some(-1) {
                if c == Some(b'\'') {
                    self.open.pop();
                }
                self.pos += if c == Some(b'\\') { 2 } else { 1 };
                continue;
            }
            if c == Some(b'\'') && top.is_none() && self.apostrophes {
                self.open.push(Open {
                    quote: -1,
                    stop: -1,
                    from: self.pos + 1,
                });
                self.pos += 1;
                continue;
            }
            if c != Some(b'\\') && c != Some(b'"') {
                self.pos += 1;
                continue;
            }
            let mut j = self.pos;
            while j < eol && t.is(j, b'\\') {
                j += 1;
            }
            let run = self.pos;
            let n = j - run;
            self.pos = j + 1;
            if !t.is(j, b'"') {
                continue;
            }
            match top {
                None => {
                    if n % 2 == 0 {
                        self.open.push(Open {
                            quote: 0,
                            stop: -1,
                            from: self.pos,
                        });
                    }
                }
                Some(top) => {
                    if layer(n, top) == Layer::Quote {
                        self.open.pop();
                    } else if layer(n, 2 * top + 1) == Layer::Quote {
                        let from = self.open.last().map_or(0, |o| o.from);
                        if string_starts(t, run, from) {
                            self.open.push(Open {
                                quote: 2 * top + 1,
                                stop: -1,
                                from: self.pos,
                            });
                        }
                    } else if layer(n, top) == Layer::Outer {
                        while let Some(popped) = self.open.pop() {
                            if layer(n, popped.quote) == Layer::Quote {
                                break;
                            }
                        }
                    }
                }
            }
        }
        for level in (0..self.open.len()).rev() {
            let pos = self.pos;
            let string = &mut self.open[level];
            if string.stop < at {
                string.stop = string_end(t, at.max(pos), eol, string.quote);
            }
            let mut quote = at;
            while t.is(quote, b'\\') {
                quote += 1;
            }
            let own = if string.quote < 0 {
                t.is(at, b'\'')
            } else {
                t.is(quote, b'"') && layer(quote - at, string.quote) == Layer::Quote
            };
            let after = if string.stop == at && own {
                skip_blanks(t, quote + 1)
            } else {
                -1
            };
            let newline =
                string.stop == at && quote > at && matches!(t.get(quote), Some(b'n' | b'r'));
            if string.stop > at
                || newline
                || (after >= 0 && (after >= eol || t.any(after, b",}]:")))
            {
                self.escape = string.quote.max(0);
                return string.stop;
            }
        }
        self.escape = 0;
        eol
    }
}

fn string_starts(t: Text, run: isize, from: isize) -> bool {
    let mut k = run - 1;
    while k >= from {
        if is_blank(t.get(k)) {
            k -= 1;
        } else if matches!(t.get(k), Some(b'n' | b't' | b'r')) && t.is(k - 1, b'\\') {
            k -= 1;
            while k >= from && t.is(k, b'\\') {
                k -= 1;
            }
        } else {
            break;
        }
    }
    k >= from && t.any(k, b"{[,:")
}

fn pretty_line(t: Text, first: isize, newline: isize) -> bool {
    let mut i = first + 1;
    while i < newline && !t.is(i, b'"') {
        i += if t.is(i, b'\\') { 2 } else { 1 };
    }
    if i >= newline {
        return false;
    }
    let mut next = skip_blanks(t, i + 1);
    if t.is(next, b':') {
        return true;
    }
    if t.is(next, b',') {
        next = skip_blanks(t, next + 1);
    }
    if t.is(next, b'\r') {
        next += 1;
    }
    next >= newline
}

fn string_end(t: Text, from: isize, eol: isize, p: isize) -> isize {
    let mut i = from;
    if p < 0 {
        while i < eol
            && !t.is(i, b'\'')
            && !(t.is(i, b'\\') && matches!(t.get(i + 1), Some(b'n' | b'r')))
        {
            i += if t.is(i, b'\\') { 2 } else { 1 };
        }
        return i.min(eol);
    }
    while i < eol {
        if !t.is(i, b'\\') && !t.is(i, b'"') {
            i += 1;
            continue;
        }
        let mut j = i;
        while j < eol && t.is(j, b'\\') {
            j += 1;
        }
        let n = j - i;
        if t.is(j, b'"') {
            match layer(n, p) {
                Layer::Quote => return j - p,
                Layer::Outer => return i,
                Layer::Escaped => {}
            }
        } else if n != 0
            && matches!(t.get(j), Some(b'n' | b'r'))
            && (n % (p + 1) != 0 || (n / (p + 1)) % 2 != 0)
        {
            return if n % (p + 1) != 0 { i } else { j - p - 1 };
        }
        i = j + 1;
    }
    i.min(eol)
}

fn annotation_end(t: Text, at: isize, eol: isize) -> isize {
    let limit = eol.min(at + MAX_TYPE);
    let mut open: Vec<u8> = Vec::new();
    let mut words = 0;
    let mut word = false;
    let mut member = false;
    let mut end = at;
    let mut i = at;
    while i < limit {
        let c = t.get(i).unwrap_or(0);
        if c == b' ' || c == b'\t' {
            word = false;
            i += 1;
            continue;
        }
        let top = open.is_empty();
        if top && !word && !matches!(c, b'|' | b'&' | b'=') && !(c == b'-' && t.is(i + 1, b'>')) {
            if member {
                words = 0;
                member = false;
            }
            words += 1;
            if words > TYPE_WORDS {
                return -1;
            }
        }
        word = true;
        let mut q = i;
        while q < limit && t.is(q, b'\\') {
            q += 1;
        }
        if q > i && !is_quote(t.get(q)) {
            return -1;
        }
        if is_quote(t.get(q)) && !(t.is(q, b'\'') && (t.is(i - 1, b'&') || t.is(i - 1, b'<'))) {
            let quote = t.slice(i, q + 1);
            let close = Text(t.slice(q + 1, limit)).find_seq(quote, 0);
            if close < 0 {
                return -1;
            }
            i = q + close + quote.len() as isize;
            end = i + 1;
            i += 1;
            continue;
        }
        if (c == b'=' || c == b'-') && t.is(i + 1, b'>') {
            i += 1;
            word = false;
            end = i + 1;
            i += 1;
            continue;
        }
        if c == b'=' && top {
            let valued = skip_blanks(t, i + 1) < eol || is_blank(t.get(i - 1));
            return if end > at && !t.is(i + 1, b'=') && !t.any(i - 1, b"!<>") && valued {
                end
            } else {
                -1
            };
        }
        match c {
            b'[' | b'(' | b'{' | b'<' => {
                if c == b'<' && t.is(i + 1, b'=') {
                    return -1;
                }
                open.push(c);
            }
            b']' | b')' | b'}' | b'>' => {
                let opener = match c {
                    b']' => b'[',
                    b')' => b'(',
                    b'}' => b'{',
                    _ => b'<',
                };
                if open.pop() != Some(opener) {
                    return -1;
                }
            }
            _ => {
                if top && (c == b',' || c == b';' || c == b'#' || (c == b'/' && t.is(i + 1, b'/')))
                {
                    return -1;
                }
            }
        }
        if c == b'|' || c == b'&' {
            word = false;
            member = member || top;
        }
        end = i + 1;
        i += 1;
    }
    -1
}

fn nested_end(t: Text, from: isize, limit: isize, escape: &[u8]) -> (isize, bool) {
    let mut depth = 0;
    let mut i = from;
    while i < limit {
        let c = t.get(i);
        if c == Some(b'\\') || c == Some(b'"') || (escape.is_empty() && is_quote(c)) {
            let mut j = i;
            while j < limit && t.is(j, b'\\') {
                j += 1;
            }
            let quote = t.get(j);
            if j >= limit || !(quote == Some(b'"') || (escape.is_empty() && is_quote(quote))) {
                i = j + 1;
                continue;
            }
            match layer(j - i, escape.len() as isize) {
                Layer::Outer => return (i, false),
                Layer::Escaped => {
                    i = j + 1;
                    continue;
                }
                Layer::Quote => {}
            }
            let mut quoted = escape.to_vec();
            quoted.push(quote.unwrap_or(b'"'));
            let (close, closed) = closing_quote(t, j + 1, limit, &quoted);
            if !closed {
                return (close, false);
            }
            i = close + escape.len() as isize;
        } else if c == Some(b'{') || c == Some(b'[') {
            depth += 1;
        } else if c == Some(b'}') || c == Some(b']') {
            depth -= 1;
            if depth == 0 {
                return (i + 1, true);
            }
        }
        i += 1;
    }
    (limit, false)
}

fn closing_quote(t: Text, from: isize, end: isize, quote: &[u8]) -> (isize, bool) {
    let p = quote.len() as isize - 1;
    let q = quote[p as usize];
    let mut i = from;
    while i < end {
        if !t.is(i, b'\\') && !t.is(i, q) {
            i += 1;
            continue;
        }
        if p == 0
            && q == b'\''
            && t.is(i, q)
            && t.is(i + 1, q)
            && i > from
            && i + 2 < end
            && is_word(t.get(i - 1))
            && is_word(t.get(i + 2))
        {
            i += 2;
            continue;
        }
        let mut j = i;
        while j < end && t.is(j, b'\\') {
            j += 1;
        }
        if j >= end || !t.is(j, q) {
            i = j + 1;
            continue;
        }
        match layer(j - i, p) {
            Layer::Outer => return (i, false),
            Layer::Quote => return (j - p, true),
            Layer::Escaped => {}
        }
        i = j + 1;
    }
    (end, false)
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Expect {
    Key,
    Colon,
    Value,
    After,
}

#[derive(Default)]
struct Brackets {
    pos: isize,
    closer: HashMap<isize, isize>,
}

impl Brackets {
    fn end(&mut self, t: Text, at: isize) -> (isize, bool) {
        if at < self.pos {
            return match self.closer.get(&at) {
                Some(&close) => (close, true),
                None => (-1, false),
            };
        }
        let mut open: Vec<isize> = Vec::new();
        let mut good = at;
        let mut expect = Expect::Value;
        let mut empty = false;
        self.pos = at;
        while self.pos < t.len() {
            let c = t.get(self.pos).unwrap_or(0);
            if matches!(c, b' ' | b'\t' | b'\r' | b'\n') {
                self.pos += 1;
                continue;
            }
            if c == b',' {
                if expect != Expect::After {
                    return (good, false);
                }
                expect = match open.last() {
                    Some(&opener) if t.is(opener, b'{') => Expect::Key,
                    _ => Expect::Value,
                };
                good = self.pos + 1;
                self.pos += 1;
                continue;
            }
            if c == b':' {
                if expect != Expect::Colon {
                    return (good, false);
                }
                expect = Expect::Value;
                good = self.pos + 1;
                self.pos += 1;
                continue;
            }
            if c == b'}' || c == b']' {
                let opener = open.pop();
                let matching = if c == b'}' { b'{' } else { b'[' };
                let Some(opener) = opener.filter(|&o| t.is(o, matching)) else {
                    return (good, false);
                };
                if expect != Expect::After && !empty {
                    return (good, false);
                }
                self.closer.insert(opener, self.pos + 1);
                if opener == at {
                    self.pos += 1;
                    return (self.pos, true);
                }
                expect = Expect::After;
                empty = false;
                good = self.pos + 1;
                self.pos += 1;
                continue;
            }
            if if expect == Expect::Key {
                c != b'"'
            } else {
                expect != Expect::Value
            } {
                return (good, false);
            }
            if c == b'{' || c == b'[' {
                open.push(self.pos);
                expect = if c == b'{' {
                    Expect::Key
                } else {
                    Expect::Value
                };
                empty = true;
                good = self.pos + 1;
                self.pos += 1;
                continue;
            }
            empty = false;
            if c == b'"' {
                let mut i = self.pos + 1;
                while i < t.len() && !t.is(i, b'"') && !t.is(i, b'\n') {
                    i += if t.is(i, b'\\') && !t.is(i + 1, b'\n') {
                        2
                    } else {
                        1
                    };
                }
                if !t.is(i, b'"') {
                    self.pos = i;
                    return (i, false);
                }
                self.pos = i;
                if expect == Expect::Key {
                    expect = Expect::Colon;
                } else {
                    expect = Expect::After;
                    good = i + 1;
                }
                self.pos += 1;
                continue;
            }
            let word = if matches!(c, b'-' | b'0'..=b'9' | b't' | b'f' | b'n') {
                json_literal(t, self.pos)
            } else {
                -1
            };
            if word < 0 {
                return (good, false);
            }
            self.pos = word;
            expect = Expect::After;
            good = word;
        }
        (self.pos, false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fields(text: &str) -> Vec<(isize, isize)> {
        let bytes = text.as_bytes();
        let mut hits = Vec::new();
        for at in 0..bytes.len() {
            if FIELD_TRIGGERS.iter().any(|w| {
                bytes[at..].len() >= w.len() && bytes[at..at + w.len()].eq_ignore_ascii_case(w)
            }) {
                hits.push(at as isize);
            }
        }
        field_ranges(bytes, &hits, b"[REDACTED]", &mut Names::default(), None)
            .into_iter()
            .map(|r| (r.from, r.to))
            .collect()
    }

    #[test]
    fn a_secret_named_field_masks_its_value_and_keeps_its_name() {
        assert_eq!(fields("password=hunter2 next"), vec![(9, 16)]);
        assert_eq!(fields("{\"token\": \"abc\"}"), vec![(11, 14)]);
    }

    #[test]
    fn a_name_whose_parts_hold_no_secret_word_keeps_its_value() {
        assert_eq!(fields("input_tokens=12"), vec![]);
        assert_eq!(fields("src/token.rs:10:5"), vec![]);
    }

    #[test]
    fn a_closed_json_object_under_a_secret_key_becomes_one_mask() {
        let text = "{\"token\": {\"a\": 1}}";
        let mut hits = vec![2];
        hits.sort();
        let ranges = field_ranges(text.as_bytes(), &hits, b"M", &mut Names::default(), None);
        assert_eq!(
            ranges,
            vec![Range {
                from: 10,
                to: 18,
                replacement: Some(b"\"M\"".to_vec())
            }]
        );
    }
}
