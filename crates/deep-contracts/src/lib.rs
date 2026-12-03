//! The contract types deep-hook and the app read, generated from the JSON Schemas in
//! `packages/contracts/schemas` (the `generated` module), and the small runtime they build on: a JSON
//! value, its parser, its RFC 8785 text, and the helpers each generated `Contract` impl calls.

extern crate self as deep_contracts;

use std::collections::BTreeMap;
use std::fmt::Write;

// Written by generateRust in @deepbuild/contracts; the acceptance tests hold it equal to the generator's output.
// Its struct fields spell the schemas' keys as written (readBy, SessionStart), so a key and its field never differ.
#[allow(clippy::all, non_snake_case)]
#[rustfmt::skip]
pub mod generated;
pub use generated::roundtrip;

/// A JSON value. An object keeps its members in the order read; RFC 8785 text sorts them.
#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Null,
    Bool(bool),
    Number(f64),
    String(String),
    Array(Vec<Value>),
    Object(Vec<(String, Value)>),
}

/// A generated type's JSON form: decoding refuses a missing field, an unlisted field or a wrong type,
/// naming the field's JSON Pointer.
pub trait Contract: Sized {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String>;
    fn write_json(&self, out: &mut String);

    fn from_json(value: &Value, at: &str) -> Result<Self, String> {
        Self::read(Doc::of(&jcs(value))?.root(), &Path::Root(at))
    }
}

pub enum Path<'a> {
    Root(&'a str),
    Key(&'a Path<'a>, &'a str),
    Index(&'a Path<'a>, usize),
}

impl std::fmt::Display for Path<'_> {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Path::Root(at) => f.write_str(at),
            Path::Key(at, key) => write!(f, "{at}/{}", key.replace('~', "~0").replace('/', "~1")),
            Path::Index(at, i) => write!(f, "{at}/{i}"),
        }
    }
}

fn here(at: &Path) -> String {
    match at {
        Path::Root("") => "/".to_string(),
        _ => at.to_string(),
    }
}

/// A `seq`: on the wire a canonical decimal string from 0 to 2^63 - 1, in code a 64-bit integer.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub struct Seq(i64);

impl Seq {
    /// None for a negative number, which no seq is.
    pub fn new(seq: i64) -> Option<Seq> {
        (seq >= 0).then_some(Seq(seq))
    }

    pub fn get(self) -> i64 {
        self.0
    }
}

pub fn parse(text: &str) -> Result<Value, String> {
    read(text, false)
}

/// As `parse`, but a lone surrogate escape such as `"\ud800"` reads as U+FFFD, the replacement character: a
/// JavaScript JSON writer emits one for a string that holds half a pair, so a hook payload may carry it (#2042).
pub fn parse_lossy(text: &str) -> Result<Value, String> {
    read(text, true)
}

fn read(text: &str, lossy: bool) -> Result<Value, String> {
    Ok(tree(Doc::read(text, lossy)?.root(), lossy))
}

fn tree(node: Node<'_>, lossy: bool) -> Value {
    match node.first() {
        b'n' => Value::Null,
        b't' => Value::Bool(true),
        b'f' => Value::Bool(false),
        b'"' => Value::String(node.decoded(lossy).unwrap_or_default().into_owned()),
        b'[' => Value::Array(
            node.items()
                .into_iter()
                .flatten()
                .map(|item| tree(item, lossy))
                .collect(),
        ),
        b'{' => object(node, lossy),
        _ => Value::Number(node.number().unwrap_or(f64::NAN)),
    }
}

fn object(node: Node<'_>, lossy: bool) -> Value {
    /// The most members an object's keys are scanned for a repeat, before a table holds them.
    const SCANNED: usize = 16;
    let mut members: Vec<(String, Value)> = Vec::new();
    // A table of the keys only once a scan of them would cost more: most objects are small.
    let mut index = OpenAddressedKeys::default();
    for (key, item) in node.members().into_iter().flatten() {
        let key = key.into_owned();
        let value = tree(item, lossy);
        // As JSON.parse does, a repeated key keeps its last value.
        let at = if index.slots.is_empty() {
            members.iter().position(|(k, _)| *k == key)
        } else {
            index.find(&members, &key)
        };
        match at {
            Some(i) => members[i].1 = value,
            None => {
                members.push((key, value));
                if members.len() > SCANNED {
                    index.hold(&members);
                }
            }
        }
    }
    Value::Object(members)
}

#[derive(Default)]
struct OpenAddressedKeys {
    hasher: std::hash::RandomState,
    slots: Vec<usize>,
}

impl OpenAddressedKeys {
    fn slot(&self, members: &[(String, Value)], key: &str) -> usize {
        let mask = self.slots.len() - 1;
        let mut i = std::hash::BuildHasher::hash_one(&self.hasher, key) as usize & mask;
        while self.slots[i] != usize::MAX && members[self.slots[i]].0 != key {
            i = (i + 1) & mask;
        }
        i
    }

    fn find(&self, members: &[(String, Value)], key: &str) -> Option<usize> {
        Some(self.slots[self.slot(members, key)]).filter(|&i| i != usize::MAX)
    }

    fn hold(&mut self, members: &[(String, Value)]) {
        if members.len() * 2 <= self.slots.len() {
            let i = self.slot(members, &members[members.len() - 1].0);
            self.slots[i] = members.len() - 1;
            return;
        }
        self.slots = vec![usize::MAX; (members.len() * 4).next_power_of_two()];
        for (place, (key, _)) in members.iter().enumerate() {
            let i = self.slot(members, key);
            self.slots[i] = place;
        }
    }
}

struct Parser<'a> {
    bytes: &'a [u8],
    at: usize,
    /// A lone surrogate escape reads as U+FFFD instead of refusing the text.
    lossy: bool,
    /// Set when a lone surrogate was read as U+FFFD.
    replaced: bool,
    spans: Vec<(usize, usize)>,
}

impl Parser<'_> {
    #[cold]
    fn error(&self, what: &str) -> String {
        format!("not JSON: {what} at byte {}", self.at)
    }

    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.at).copied()
    }

    fn space(&mut self) {
        while matches!(self.peek(), Some(b' ' | b'\t' | b'\n' | b'\r')) {
            self.at += 1;
        }
    }

    fn expect(&mut self, byte: u8) -> Result<(), String> {
        if self.peek() != Some(byte) {
            return Err(self.expected(byte));
        }
        self.at += 1;
        Ok(())
    }

    #[cold]
    fn expected(&self, byte: u8) -> String {
        self.error(&format!("expected {:?}", byte as char))
    }

    fn word(&mut self, word: &str) -> Result<(), String> {
        if !self.bytes[self.at..].starts_with(word.as_bytes()) {
            return Err(self.error("expected a value"));
        }
        self.at += word.len();
        Ok(())
    }

    fn digits(&mut self) -> usize {
        let start = self.at;
        while matches!(self.peek(), Some(b'0'..=b'9')) {
            self.at += 1;
        }
        self.at - start
    }

    fn number(&mut self) -> Result<(), String> {
        let start = self.at;
        if self.peek() == Some(b'-') {
            self.at += 1;
        }
        if self.peek() == Some(b'0') {
            self.at += 1;
        } else if self.digits() == 0 {
            return Err(self.error("expected digits"));
        }
        if self.peek() == Some(b'.') {
            self.at += 1;
            if self.digits() == 0 {
                return Err(self.error("expected digits after the point"));
            }
        }
        if matches!(self.peek(), Some(b'e' | b'E')) {
            self.at += 1;
            if matches!(self.peek(), Some(b'+' | b'-')) {
                self.at += 1;
            }
            if self.digits() == 0 {
                return Err(self.error("expected exponent digits"));
            }
        }
        let text = std::str::from_utf8(&self.bytes[start..self.at]).map_err(|e| e.to_string())?;
        match text.parse::<f64>() {
            Ok(number) if number.is_finite() => Ok(()),
            _ => Err(self.error("a number with no finite double")),
        }
    }

    fn hex4(&mut self) -> Result<u32, String> {
        let text = self
            .bytes
            .get(self.at..self.at + 4)
            .filter(|b| b.iter().all(u8::is_ascii_hexdigit))
            .and_then(|b| std::str::from_utf8(b).ok())
            .ok_or_else(|| self.error("a \\u escape without four hex digits"))?;
        let code = u32::from_str_radix(text, 16).map_err(|_| self.error("a bad \\u escape"))?;
        self.at += 4;
        Ok(code)
    }

    fn string(&mut self) -> Result<String, String> {
        let mut out = Vec::new();
        self.text(&mut out, true)?;
        String::from_utf8(out).map_err(|e| e.to_string())
    }

    fn text(&mut self, out: &mut Vec<u8>, keep: bool) -> Result<(), String> {
        self.expect(b'"')?;
        loop {
            // The run up to the next quote, escape or control character goes over in one copy.
            let start = self.at;
            while self
                .bytes
                .get(self.at)
                .is_some_and(|b| !matches!(b, b'"' | b'\\' | 0x00..=0x1f))
            {
                self.at += 1;
            }
            if keep {
                out.extend_from_slice(&self.bytes[start..self.at]);
            }
            let byte = self
                .peek()
                .ok_or_else(|| self.error("an unterminated string"))?;
            self.at += 1;
            match byte {
                b'"' => break,
                b'\\' => {
                    let escape = self.peek().ok_or_else(|| self.error("a cut escape"))?;
                    self.at += 1;
                    let c = match escape {
                        b'"' => '"',
                        b'\\' => '\\',
                        b'/' => '/',
                        b'b' => '\u{8}',
                        b'f' => '\u{c}',
                        b'n' => '\n',
                        b'r' => '\r',
                        b't' => '\t',
                        b'u' => {
                            let high = self.hex4()?;
                            let code = if (0xD800..0xDC00).contains(&high) {
                                let mark = self.at;
                                let low = if self.bytes[self.at..].starts_with(b"\\u") {
                                    self.at += 2;
                                    Some(self.hex4()?).filter(|low| (0xDC00..0xE000).contains(low))
                                } else {
                                    None
                                };
                                match low {
                                    Some(low) => 0x10000 + ((high - 0xD800) << 10) + (low - 0xDC00),
                                    // The escape after a lone high half is read on its own, as JavaScript reads it.
                                    None if self.lossy => {
                                        self.at = mark;
                                        self.replaced = true;
                                        0xFFFD
                                    }
                                    None => return Err(self.error("a lone surrogate")),
                                }
                            } else {
                                high
                            };
                            match char::from_u32(code) {
                                Some(c) => c,
                                None if self.lossy => {
                                    self.replaced = true;
                                    '\u{FFFD}'
                                }
                                None => return Err(self.error("a lone surrogate")),
                            }
                        }
                        _ => return Err(self.error("an unknown escape")),
                    };
                    if keep {
                        let mut buffer = [0; 4];
                        out.extend_from_slice(c.encode_utf8(&mut buffer).as_bytes());
                    }
                }
                _ => return Err(self.error("a control character in a string")),
            }
        }
        Ok(())
    }

    fn skip(&mut self, depth: usize) -> Result<(), String> {
        if depth > 256 {
            return Err(self.error("nesting too deep"));
        }
        let (close, object) = match self.peek() {
            Some(b'{') => (b'}', true),
            Some(b'[') => (b']', false),
            Some(b'"') => return self.text(&mut Vec::new(), false),
            Some(b't') => return self.word("true"),
            Some(b'f') => return self.word("false"),
            Some(b'n') => return self.word("null"),
            Some(b'-' | b'0'..=b'9') => return self.number(),
            _ => return Err(self.error("expected a value")),
        };
        let span = self.spans.len();
        self.spans.push((self.at, 0));
        self.at += 1;
        self.space();
        if self.peek() == Some(close) {
            self.at += 1;
            self.spans[span].1 = self.at;
            return Ok(());
        }
        loop {
            self.space();
            if object {
                self.replaced = false;
                self.text(&mut Vec::new(), false)?;
                // Two keys apart by their lone halves would read as one, and keep one value of the two: refused.
                if self.replaced {
                    return Err(self.error("a lone surrogate in a key"));
                }
                self.space();
                self.expect(b':')?;
                self.space();
            }
            self.skip(depth + 1)?;
            self.space();
            match self.peek() {
                Some(b',') => self.at += 1,
                Some(c) if c == close => {
                    self.at += 1;
                    self.spans[span].1 = self.at;
                    return Ok(());
                }
                _ if object => return Err(self.error("expected , or }")),
                _ => return Err(self.error("expected , or ]")),
            }
        }
    }
}

/// RFC 8785 (JCS) text: members sorted by their keys' UTF-16 code units, numbers in ECMAScript's form.
pub fn jcs(value: &Value) -> String {
    let mut out = String::new();
    write_value(value, &mut out);
    out
}

fn write_value(value: &Value, out: &mut String) {
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => out.push_str(&number(*n)),
        Value::String(s) => write_string(s, out),
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_value(item, out);
            }
            out.push(']');
        }
        Value::Object(members) => {
            let mut sorted: Vec<&(String, Value)> = members.iter().collect();
            sorted.sort_by(|a, b| a.0.encode_utf16().cmp(b.0.encode_utf16()));
            out.push('{');
            for (i, (key, item)) in sorted.into_iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                write_string(key, out);
                out.push(':');
                write_value(item, out);
            }
            out.push('}');
        }
    }
}

pub fn write_string(text: &str, out: &mut String) {
    out.push('"');
    let plain = |b: &u8| *b >= 0x20 && *b != b'"' && *b != b'\\';
    if text.as_bytes().iter().all(plain) {
        out.push_str(text);
        out.push('"');
        return;
    }
    for c in text.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\u{8}' => out.push_str("\\b"),
            '\u{c}' => out.push_str("\\f"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", c as u32);
            }
            c => out.push(c),
        }
    }
    out.push('"');
}

fn scientific(text: &str) -> (String, i32) {
    let (mantissa, exponent) = text.split_once('e').expect("LowerExp writes an exponent");
    let exponent = exponent
        .parse()
        .expect("LowerExp writes an integer exponent");
    (mantissa.chars().filter(|c| *c != '.').collect(), exponent)
}

/// The shortest digits that read back as `n`; of two equally near, the even one, as ECMAScript picks.
fn shortest(n: f64) -> (String, i32) {
    let (digits, exponent) = scientific(&format!("{n:e}"));
    let k = digits.len();
    if digits.as_bytes()[k - 1] % 2 == 0 || !format!("{n:.k$e}").contains("5e") {
        return (digits, exponent);
    }
    // A tie only when the exact value has one more digit, a 5; 1100 places hold any double exactly.
    let (exact, exact_exponent) = scientific(&format!("{n:.1100e}"));
    let (head, tail) = exact.split_at(k);
    if exact_exponent != exponent || !tail.starts_with('5') || tail[1..].bytes().any(|b| b != b'0')
    {
        return (digits, exponent);
    }
    let other = if digits == head {
        let mut up = head.as_bytes().to_vec();
        let mut i = k;
        while i > 0 && up[i - 1] == b'9' {
            up[i - 1] = b'0';
            i -= 1;
        }
        if i == 0 {
            return (digits, exponent);
        }
        up[i - 1] += 1;
        String::from_utf8(up).expect("ASCII digits")
    } else {
        head.to_string()
    };
    match format!("{}.{}e{exponent}", &other[..1], &other[1..]).parse::<f64>() {
        Ok(back) if back == n => (other, exponent),
        _ => (digits, exponent),
    }
}

/// ECMAScript's Number::toString for a finite double.
fn number(n: f64) -> String {
    if n == 0.0 {
        return "0".to_string();
    }
    let sign = if n < 0.0 { "-" } else { "" };
    let (digits, exponent) = shortest(n.abs());
    let k = digits.len() as i32;
    let point = exponent + 1;
    let body = if k <= point && point <= 21 {
        format!("{digits}{}", "0".repeat((point - k) as usize))
    } else if 0 < point && point <= 21 {
        format!(
            "{}.{}",
            &digits[..point as usize],
            &digits[point as usize..]
        )
    } else if -6 < point && point <= 0 {
        format!("0.{}{digits}", "0".repeat((-point) as usize))
    } else {
        let e = point - 1;
        let mantissa = if k == 1 {
            digits
        } else {
            format!("{}.{}", &digits[..1], &digits[1..])
        };
        format!("{mantissa}e{}{}", if e > 0 { "+" } else { "-" }, e.abs())
    };
    format!("{sign}{body}")
}

pub struct Doc<'a> {
    text: &'a str,
    root: usize,
    spans: Vec<(usize, usize)>,
}

impl<'a> Doc<'a> {
    #[inline]
    pub fn of(text: &'a str) -> Result<Doc<'a>, String> {
        Doc::read(text, false)
    }

    fn read(text: &'a str, lossy: bool) -> Result<Doc<'a>, String> {
        let mut parser = Parser {
            bytes: text.as_bytes(),
            at: 0,
            lossy,
            replaced: false,
            spans: Vec::new(),
        };
        parser.space();
        let root = parser.at;
        parser.skip(0)?;
        parser.space();
        if parser.at != parser.bytes.len() {
            return Err(parser.error("text after the value"));
        }
        Ok(Doc {
            text,
            root,
            spans: parser.spans,
        })
    }

    #[inline]
    pub fn root(&self) -> Node<'_> {
        Node::at(self.text, &self.spans, self.root)
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Node<'a> {
    text: &'a str,
    spans: &'a [(usize, usize)],
    at: usize,
    end: usize,
}

const fn space(byte: u8) -> bool {
    matches!(byte, b' ' | b'\t' | b'\n' | b'\r')
}

impl<'a> Node<'a> {
    #[inline]
    fn at(text: &'a str, spans: &'a [(usize, usize)], at: usize) -> Node<'a> {
        let bytes = text.as_bytes();
        let end = match bytes[at] {
            b'{' | b'[' => {
                let i = spans.partition_point(|&(start, _)| start < at);
                spans[i].1
            }
            b'"' => {
                let mut end = at + 1;
                loop {
                    match bytes[end] {
                        b'"' => break end + 1,
                        b'\\' => end += 2,
                        _ => end += 1,
                    }
                }
            }
            _ => {
                let mut end = at;
                while end < bytes.len()
                    && !matches!(bytes[end], b',' | b'}' | b']')
                    && !space(bytes[end])
                {
                    end += 1;
                }
                end
            }
        };
        Node {
            text,
            spans,
            at,
            end,
        }
    }

    fn first(self) -> u8 {
        self.text.as_bytes()[self.at]
    }

    fn next(self, mut at: usize) -> usize {
        let bytes = self.text.as_bytes();
        while at < bytes.len() && space(bytes[at]) {
            at += 1;
        }
        at
    }

    pub fn source(self) -> &'a str {
        &self.text[self.at..self.end]
    }

    pub fn is_null(self) -> bool {
        self.first() == b'n'
    }

    pub fn bool(self) -> Option<bool> {
        match self.first() {
            b't' => Some(true),
            b'f' => Some(false),
            _ => None,
        }
    }

    #[inline]
    pub fn number(self) -> Option<f64> {
        matches!(self.first(), b'-' | b'0'..=b'9')
            .then(|| self.source().parse().unwrap_or(f64::NAN))
    }

    pub fn str(self) -> Option<std::borrow::Cow<'a, str>> {
        self.decoded(false)
    }

    fn decoded(self, lossy: bool) -> Option<std::borrow::Cow<'a, str>> {
        if self.first() != b'"' {
            return None;
        }
        let raw = &self.text[self.at + 1..self.end - 1];
        if !raw.as_bytes().contains(&b'\\') {
            return Some(std::borrow::Cow::Borrowed(raw));
        }
        let mut parser = Parser {
            bytes: self.text.as_bytes(),
            at: self.at,
            lossy,
            replaced: false,
            spans: Vec::new(),
        };
        parser.string().ok().map(std::borrow::Cow::Owned)
    }

    pub fn value(self) -> Value {
        tree(self, false)
    }

    fn list(self, open: u8) -> Option<List<'a>> {
        (self.first() == open).then(|| List {
            node: self,
            at: self.next(self.at + 1),
        })
    }

    pub fn items(self) -> Option<impl Iterator<Item = Node<'a>>> {
        self.list(b'[').map(|list| list.map(|(_, item)| item))
    }

    pub fn members(self) -> Option<impl Iterator<Item = (std::borrow::Cow<'a, str>, Node<'a>)>> {
        self.list(b'{')
            .map(|list| list.map(|(key, item)| (key.and_then(Node::str).unwrap_or_default(), item)))
    }

    pub fn entries(self) -> Option<Vec<(std::borrow::Cow<'a, str>, Node<'a>)>> {
        let mut entries: Vec<(std::borrow::Cow<'a, str>, Node<'a>)> = Vec::new();
        for (key, item) in self.members()? {
            match entries.iter_mut().find(|(k, _)| *k == key) {
                Some(entry) => entry.1 = item,
                None => entries.push((key, item)),
            }
        }
        Some(entries)
    }
}

struct List<'a> {
    node: Node<'a>,
    at: usize,
}

impl<'a> Iterator for List<'a> {
    type Item = (Option<Node<'a>>, Node<'a>);

    fn next(&mut self) -> Option<Self::Item> {
        let bytes = self.node.text.as_bytes();
        if matches!(bytes[self.at], b'}' | b']') {
            return None;
        }
        let (text, spans) = (self.node.text, self.node.spans);
        let mut key = None;
        let mut at = self.at;
        if self.node.first() == b'{' {
            let name = Node::at(text, spans, at);
            key = Some(name);
            at = self.node.next(self.node.next(name.end) + 1);
        }
        let item = Node::at(text, spans, at);
        let after = self.node.next(item.end);
        self.at = if bytes[after] == b',' {
            self.node.next(after + 1)
        } else {
            after
        };
        Some((key, item))
    }
}

pub fn decode<T: Contract>(text: &str) -> Result<T, String> {
    T::read(Doc::of(text)?.root(), &Path::Root(""))
}

pub fn encode<T: Contract>(
    node: Node<'_>,
    rule: Option<&dyn Rule>,
    out: &mut String,
) -> Result<(), String> {
    let at = Path::Root("");
    if let Some(rule) = rule {
        rule.check(node, &at)?;
    }
    T::read(node, &at)?.write_json(out);
    Ok(())
}

pub fn slots<'a, const N: usize>(
    node: Node<'a>,
    at: &Path<'_>,
    listed: [&str; N],
) -> Result<[Option<Node<'a>>; N], String> {
    let mut slots = [None; N];
    fill(node, at, &listed, &mut slots)?;
    Ok(slots)
}

fn fill<'a>(
    node: Node<'a>,
    at: &Path<'_>,
    listed: &[&str],
    slots: &mut [Option<Node<'a>>],
) -> Result<(), String> {
    let Some(members) = node.members() else {
        return Err(format!("{}: expected an object", here(at)));
    };
    for (key, item) in members {
        match listed.iter().position(|k| *k == key) {
            Some(i) => slots[i] = Some(item),
            None => return Err(format!("{}: field is not listed", Path::Key(at, &key))),
        }
    }
    Ok(())
}

pub fn req<T: Contract>(slot: Option<Node<'_>>, at: &Path<'_>, key: &str) -> Result<T, String> {
    let path = Path::Key(at, key);
    match slot {
        Some(node) => T::read(node, &path),
        None => Err(format!("{path}: required field is missing")),
    }
}

pub fn opt<T: Contract>(
    slot: Option<Node<'_>>,
    at: &Path<'_>,
    key: &str,
) -> Result<Option<T>, String> {
    slot.map(|node| T::read(node, &Path::Key(at, key)))
        .transpose()
}

pub fn rule(
    slot: Option<Node<'_>>,
    at: &Path<'_>,
    key: &str,
    rule: &dyn Rule,
) -> Result<(), String> {
    slot.map_or(Ok(()), |node| rule.check(node, &Path::Key(at, key)))
}

pub fn constant(node: Node<'_>, at: &Path<'_>, text: &str) -> Result<(), String> {
    if node.source() == text || jcs(&node.value()) == text {
        Ok(())
    } else {
        Err(format!("{}: expected {text}", here(at)))
    }
}

pub fn string<'a>(node: Node<'a>, at: &Path<'_>) -> Result<std::borrow::Cow<'a, str>, String> {
    node.str()
        .ok_or_else(|| format!("{}: expected a string", here(at)))
}

pub fn tag(node: Node<'_>, at: &Path<'_>, key: &str) -> Result<String, String> {
    let Some(entries) = node.entries() else {
        return Err(format!("{}: expected an object", here(at)));
    };
    match entries.into_iter().find(|(k, _)| k == key) {
        Some((_, tag)) => Ok(jcs(&tag.value())),
        None => Err(format!("{}: required field is missing", Path::Key(at, key))),
    }
}

pub struct Members<'a> {
    out: &'a mut String,
    open: bool,
}

impl<'a> Members<'a> {
    pub fn open(out: &'a mut String) -> Self {
        Members { out, open: false }
    }

    pub fn req<T: Contract>(&mut self, key: &str, value: &T) {
        self.out.push(if self.open { ',' } else { '{' });
        self.open = true;
        write_string(key, self.out);
        self.out.push(':');
        value.write_json(self.out);
    }

    pub fn opt<T: Contract>(&mut self, key: &str, value: &Option<T>) {
        if let Some(value) = value {
            self.req(key, value);
        }
    }

    pub fn close(self) {
        self.out.push_str(if self.open { "}" } else { "{}" });
    }
}

#[macro_export]
#[doc(hidden)]
macro_rules! key {
    ($field:ident) => {
        stringify!($field)
    };
    ($field:ident $key:literal) => {
        $key
    };
}

#[macro_export]
#[doc(hidden)]
macro_rules! slot {
    (req $type:ty) => { $type };
    (opt $type:ty) => { Option<$type> };
}

#[macro_export]
#[doc(hidden)]
macro_rules! ruled {
    ($at:ident $field:ident ($($key:literal)?)) => {};
    ($at:ident $field:ident ($($key:literal)?) $rule:ident) => {
        $crate::rule($field, $at, $crate::key!($field $($key)?), &$rule)?;
    };
}

#[macro_export]
macro_rules! record {
    ($name:ident { $(pub $field:ident: $type:ty => $kind:ident $($key:literal)? $(, $rule:ident)?;)* } [$($wkind:ident $wfield:ident $($wkey:literal)?),*]) => {
        #[derive(Debug, Clone, PartialEq)]
        pub struct $name {
            $(pub $field: $crate::slot!($kind $type),)*
        }

        impl $crate::Contract for $name {
            fn read(node: $crate::Node<'_>, at: &$crate::Path<'_>) -> Result<Self, String> {
                let [$($field),*] = $crate::slots(node, at, [$($crate::key!($field $($key)?)),*])?;
                $($crate::ruled!(at $field ($($key)?) $($rule)?);)*
                Ok(Self { $($field: $crate::$kind($field, at, $crate::key!($field $($key)?))?,)* })
            }
            fn write_json(&self, out: &mut String) {
                #[allow(unused_mut)]
                let mut members = $crate::Members::open(out);
                $(members.$wkind($crate::key!($wfield $($wkey)?), &self.$wfield);)*
                members.close();
            }
        }
    };
}

#[macro_export]
macro_rules! enumeration {
    ($name:ident [$($value:literal => Ok(Self::$variant:ident)),*]) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub enum $name {
            $($variant,)*
        }

        impl $name {
            pub const ALL: &'static [Self] = &[$(Self::$variant),*];

            pub fn as_str(self) -> &'static str {
                match self {
                    $(Self::$variant => $value,)*
                }
            }
        }

        impl $crate::Contract for $name {
            fn read(node: $crate::Node<'_>, at: &$crate::Path<'_>) -> Result<Self, String> {
                match &*$crate::string(node, at)? {
                    $($value => Ok(Self::$variant),)*
                    other => Err(format!("{at}: {other:?} is not one of the listed values")),
                }
            }
            fn write_json(&self, out: &mut String) {
                $crate::write_string(self.as_str(), out);
            }
            #[inline]
            fn from_json(value: &$crate::Value, at: &str) -> Result<Self, String> {
                match value {
                    $($crate::Value::String(s) if s == $value => Ok(Self::$variant),)*
                    $crate::Value::String(other) => Err(format!("{at}: {other:?} is not one of the listed values")),
                    _ => Err(format!("{}: expected a string", if at.is_empty() { "/" } else { at })),
                }
            }
        }
    };
}

#[macro_export]
#[doc(hidden)]
macro_rules! present {
    ({$($on:tt)*} {$($off:tt)*}) => { $($on)* };
}

#[macro_export]
#[doc(hidden)]
macro_rules! absent {
    ({$($on:tt)*} {$($off:tt)*}) => { $($off)* };
}

#[cfg(not(feature = "hook"))]
pub use crate::absent as hook;
#[cfg(not(feature = "hub"))]
pub use crate::absent as hub;
#[cfg(not(feature = "app"))]
pub use crate::absent as app;
#[cfg(not(feature = "canvas"))]
pub use crate::absent as canvas;
#[cfg(feature = "hook")]
pub use crate::present as hook;
#[cfg(feature = "hub")]
pub use crate::present as hub;
#[cfg(feature = "app")]
pub use crate::present as app;
#[cfg(feature = "canvas")]
pub use crate::present as canvas;

impl Contract for Value {
    fn read(node: Node<'_>, _: &Path<'_>) -> Result<Self, String> {
        Ok(node.value())
    }
    fn write_json(&self, out: &mut String) {
        write_value(self, out);
    }
}

impl Contract for bool {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        node.bool()
            .ok_or_else(|| format!("{}: expected a boolean", here(at)))
    }
    fn write_json(&self, out: &mut String) {
        out.push_str(if *self { "true" } else { "false" });
    }
}

impl Contract for i64 {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        match node.number() {
            Some(n) if n.fract() == 0.0 && n.abs() <= 9007199254740991.0 => Ok(n as i64),
            _ => Err(format!(
                "{}: expected an integer within ±(2^53 - 1)",
                here(at)
            )),
        }
    }
    fn write_json(&self, out: &mut String) {
        let _ = write!(out, "{self}");
    }
}

impl Contract for f64 {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        node.number()
            .ok_or_else(|| format!("{}: expected a number", here(at)))
    }
    fn write_json(&self, out: &mut String) {
        out.push_str(&number(*self));
    }
}

impl Contract for String {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        string(node, at).map(std::borrow::Cow::into_owned)
    }
    fn write_json(&self, out: &mut String) {
        write_string(self, out);
    }
}

impl Contract for Seq {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        let canonical = |s: &str| {
            s == "0"
                || (s.starts_with(|c: char| ('1'..='9').contains(&c))
                    && s.bytes().all(|b| b.is_ascii_digit()))
        };
        match node.str() {
            Some(s) if canonical(&s) => s
                .parse::<i64>()
                .map(Seq)
                .map_err(|_| format!("{}: a seq runs to 9223372036854775807", here(at))),
            _ => Err(format!("{}: a seq is a canonical decimal string", here(at))),
        }
    }
    fn write_json(&self, out: &mut String) {
        let _ = write!(out, "\"{}\"", self.0);
    }
}

impl<T: Contract> Contract for Option<T> {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        if node.is_null() {
            return Ok(None);
        }
        T::read(node, at).map(Some)
    }
    fn write_json(&self, out: &mut String) {
        match self {
            Some(value) => value.write_json(out),
            None => out.push_str("null"),
        }
    }
}

impl<T: Contract> Contract for Vec<T> {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        let Some(items) = node.items() else {
            return Err(format!("{}: expected an array", here(at)));
        };
        items
            .enumerate()
            .map(|(i, item)| T::read(item, &Path::Index(at, i)))
            .collect()
    }
    fn write_json(&self, out: &mut String) {
        out.push('[');
        for (i, item) in self.iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            item.write_json(out);
        }
        out.push(']');
    }
}

impl<T: Contract> Contract for BTreeMap<String, T> {
    fn read(node: Node<'_>, at: &Path<'_>) -> Result<Self, String> {
        let Some(entries) = node.entries() else {
            return Err(format!("{}: expected an object", here(at)));
        };
        entries
            .into_iter()
            .map(|(key, item)| Ok((key.to_string(), T::read(item, &Path::Key(at, &key))?)))
            .collect()
    }
    fn write_json(&self, out: &mut String) {
        let mut sorted: Vec<(&String, &T)> = self.iter().collect();
        sorted.sort_by(|a, b| a.0.encode_utf16().cmp(b.0.encode_utf16()));
        out.push('{');
        for (i, (key, item)) in sorted.into_iter().enumerate() {
            if i > 0 {
                out.push(',');
            }
            write_string(key, out);
            out.push(':');
            item.write_json(out);
        }
        out.push('}');
    }
}

#[derive(Debug)]
enum Inst {
    Char(Vec<(u32, u32)>),
    Split(usize, usize),
    Jmp(usize),
    Match,
}

#[derive(Default)]
struct Scratch {
    seen: Vec<usize>,
    current: Vec<usize>,
    next: Vec<usize>,
    stack: Vec<usize>,
}

thread_local! {
    static SCRATCH: std::cell::RefCell<Scratch> = std::cell::RefCell::default();
}

fn run(program: &[Inst], text: &str) -> bool {
    SCRATCH.with_borrow_mut(|scratch| {
        let Scratch {
            seen,
            current,
            next,
            stack,
        } = scratch;
        seen.clear();
        seen.resize(program.len(), usize::MAX);
        current.clear();
        let mut add = |list: &mut Vec<usize>, seen: &mut [usize], start: usize, step: usize| {
            stack.push(start);
            while let Some(pc) = stack.pop() {
                if seen[pc] == step {
                    continue;
                }
                seen[pc] = step;
                match program[pc] {
                    Inst::Jmp(to) => stack.push(to),
                    Inst::Split(x, y) => {
                        stack.push(y);
                        stack.push(x);
                    }
                    _ => list.push(pc),
                }
            }
        };
        add(current, seen, 0, 0);
        for (step, c) in text.chars().enumerate() {
            next.clear();
            for &pc in current.iter() {
                if let Inst::Char(ranges) = &program[pc] {
                    if ranges
                        .iter()
                        .any(|&(lo, hi)| (lo..=hi).contains(&(c as u32)))
                    {
                        add(next, seen, pc + 1, step + 1);
                    }
                }
            }
            std::mem::swap(current, next);
            if current.is_empty() {
                return false;
            }
        }
        current.iter().any(|&pc| matches!(program[pc], Inst::Match))
    })
}

enum Re {
    Class(Vec<(u32, u32)>),
    Seq(Vec<Re>),
    Alt(Vec<Re>),
    Repeat(Box<Re>, usize, Option<usize>),
}

fn merged(mut ranges: Vec<(u32, u32)>) -> Vec<(u32, u32)> {
    ranges.sort();
    let mut out: Vec<(u32, u32)> = Vec::new();
    for (lo, hi) in ranges {
        match out.last_mut() {
            Some(last) if lo <= last.1 + 1 => last.1 = last.1.max(hi),
            _ => out.push((lo, hi)),
        }
    }
    out
}

fn complement(ranges: Vec<(u32, u32)>) -> Vec<(u32, u32)> {
    let mut out = Vec::new();
    let mut next = 0;
    for (lo, hi) in merged(ranges) {
        if lo > next {
            out.push((next, lo - 1));
        }
        next = hi + 1;
    }
    if next <= 0x10ffff {
        out.push((next, 0x10ffff));
    }
    out
}

struct Source {
    chars: Vec<char>,
    at: usize,
}

impl Source {
    fn peek(&self) -> Option<char> {
        self.chars.get(self.at).copied()
    }

    fn take(&mut self) -> char {
        self.at += 1;
        self.chars[self.at - 1]
    }

    fn escape(&mut self) -> Vec<(u32, u32)> {
        let digit = vec![(0x30, 0x39)];
        let word = vec![(0x30, 0x39), (0x41, 0x5a), (0x5f, 0x5f), (0x61, 0x7a)];
        let space = vec![
            (0x09, 0x0d),
            (0x20, 0x20),
            (0xa0, 0xa0),
            (0x1680, 0x1680),
            (0x2000, 0x200a),
            (0x2028, 0x2029),
            (0x202f, 0x202f),
            (0x205f, 0x205f),
            (0x3000, 0x3000),
            (0xfeff, 0xfeff),
        ];
        let c = self.take();
        match c {
            'd' => digit,
            'D' => complement(digit),
            'w' => word,
            'W' => complement(word),
            's' => space,
            'S' => complement(space),
            'n' => vec![(10, 10)],
            't' => vec![(9, 9)],
            'r' => vec![(13, 13)],
            'f' => vec![(12, 12)],
            'v' => vec![(11, 11)],
            c => vec![(c as u32, c as u32)],
        }
    }

    fn class(&mut self) -> Re {
        let negated = self.peek() == Some('^');
        if negated {
            self.at += 1;
        }
        let mut ranges = Vec::new();
        while self.peek() != Some(']') {
            let from = match self.take() {
                '\\' => self.escape(),
                c => vec![(c as u32, c as u32)],
            };
            if self.peek() == Some('-') && self.chars.get(self.at + 1).is_some_and(|c| *c != ']') {
                self.at += 1;
                let to = match self.take() {
                    '\\' => self.escape(),
                    c => vec![(c as u32, c as u32)],
                };
                ranges.push((from[0].0, to[0].0));
            } else {
                ranges.extend(from);
            }
        }
        self.at += 1;
        Re::Class(if negated {
            complement(ranges)
        } else {
            merged(ranges)
        })
    }

    fn count(&mut self) -> usize {
        let mut n = 0;
        while let Some(d) = self.peek().and_then(|c| c.to_digit(10)) {
            self.at += 1;
            n = n * 10 + d as usize;
        }
        n
    }

    fn alt(&mut self) -> Re {
        let mut options = vec![self.seq()];
        while self.peek() == Some('|') {
            self.at += 1;
            options.push(self.seq());
        }
        if options.len() == 1 {
            options.pop().expect("one option")
        } else {
            Re::Alt(options)
        }
    }

    fn seq(&mut self) -> Re {
        let mut items = Vec::new();
        while let Some(c) = self.peek().filter(|c| *c != '|' && *c != ')') {
            self.at += 1;
            let mut node = match c {
                '(' => {
                    let inner = self.alt();
                    self.at += 1;
                    inner
                }
                '[' => self.class(),
                '\\' => Re::Class(self.escape()),
                c => Re::Class(vec![(c as u32, c as u32)]),
            };
            match self.peek() {
                Some(q @ ('?' | '*' | '+')) => {
                    self.at += 1;
                    node = Re::Repeat(
                        Box::new(node),
                        usize::from(q == '+'),
                        (q == '?').then_some(1),
                    );
                }
                Some('{') => {
                    self.at += 1;
                    let min = self.count();
                    let mut max = Some(min);
                    if self.peek() == Some(',') {
                        self.at += 1;
                        max = (self.peek() != Some('}')).then(|| self.count());
                    }
                    self.at += 1;
                    node = Re::Repeat(Box::new(node), min, max);
                }
                _ => {}
            }
            items.push(node);
        }
        if items.len() == 1 {
            items.pop().expect("one item")
        } else {
            Re::Seq(items)
        }
    }
}

fn emit(node: &Re, program: &mut Vec<Inst>) {
    match node {
        Re::Class(ranges) => program.push(Inst::Char(ranges.clone())),
        Re::Seq(items) => items.iter().for_each(|item| emit(item, program)),
        Re::Alt(options) => {
            let mut jumps = Vec::new();
            for (k, option) in options.iter().enumerate() {
                if k + 1 < options.len() {
                    let split = program.len();
                    program.push(Inst::Split(split + 1, 0));
                    emit(option, program);
                    jumps.push(program.len());
                    program.push(Inst::Jmp(0));
                    program[split] = Inst::Split(split + 1, program.len());
                } else {
                    emit(option, program);
                }
            }
            for j in jumps {
                program[j] = Inst::Jmp(program.len());
            }
        }
        Re::Repeat(inner, min, max) => {
            for _ in 0..*min {
                emit(inner, program);
            }
            match max {
                None => {
                    let split = program.len();
                    program.push(Inst::Split(0, 0));
                    emit(inner, program);
                    program.push(Inst::Jmp(split));
                    program[split] = Inst::Split(split + 1, program.len());
                }
                Some(max) => {
                    let mut splits = Vec::new();
                    for _ in *min..*max {
                        splits.push(program.len());
                        program.push(Inst::Split(0, 0));
                        emit(inner, program);
                    }
                    for s in splits {
                        program[s] = Inst::Split(s + 1, program.len());
                    }
                }
            }
        }
    }
}

fn compile(pattern: &str) -> Vec<Inst> {
    let chars: Vec<char> = pattern.chars().collect();
    let mut source = Source {
        chars: chars[1..chars.len() - 1].to_vec(),
        at: 0,
    };
    let mut program = Vec::new();
    emit(&source.seq(), &mut program);
    program.push(Inst::Match);
    program
}

pub trait Pattern: Sync {
    fn matches(&self, text: &str) -> bool;
}

pub struct Program {
    source: &'static str,
    compiled: std::sync::OnceLock<Vec<Inst>>,
}

impl Program {
    pub const fn new(source: &'static str) -> Self {
        Program {
            source,
            compiled: std::sync::OnceLock::new(),
        }
    }
}

impl Pattern for Program {
    fn matches(&self, text: &str) -> bool {
        run(self.compiled.get_or_init(|| compile(self.source)), text)
    }
}

pub struct Hex(pub &'static str, pub usize);

impl Pattern for Hex {
    fn matches(&self, text: &str) -> bool {
        text.strip_prefix(self.0).is_some_and(|hex| {
            hex.len() == self.1 && hex.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        })
    }
}

pub struct Handle(pub &'static [&'static str], pub bool);

impl Pattern for Handle {
    fn matches(&self, text: &str) -> bool {
        handle(text, self.0, self.1)
    }
}

pub struct Word(pub &'static [(u8, u8)], pub &'static [(u8, u8)]);

impl Pattern for Word {
    fn matches(&self, text: &str) -> bool {
        let within = |set: &[(u8, u8)], b: u8| set.iter().any(|&(lo, hi)| (lo..=hi).contains(&b));
        text.as_bytes().split_first().is_some_and(|(first, rest)| {
            within(self.0, *first) && rest.iter().all(|b| within(self.1, *b))
        })
    }
}

pub struct Line;

impl Pattern for Line {
    fn matches(&self, text: &str) -> bool {
        !text.is_empty() && !text.contains('\n')
    }
}

fn handle(text: &str, kinds: &[&str], named: bool) -> bool {
    let Some((kind, rest)) = text.split_once(':') else {
        return false;
    };
    let (id, name) = match rest.split_once('#') {
        Some((id, name)) if named => (id, Some(name.as_bytes())),
        _ => (rest, None),
    };
    kinds.contains(&kind)
        && !id.is_empty()
        && id.bytes().all(|b| b.is_ascii_alphanumeric())
        && name.is_none_or(|name| {
            name.first().is_some_and(u8::is_ascii_alphanumeric)
                && name
                    .iter()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'_' | b'-'))
        })
}

#[derive(Debug)]
pub enum Format {
    Ulid,
}

pub trait Rule: Sync {
    fn check(&self, node: Node<'_>, at: &Path<'_>) -> Result<(), String>;
}

pub struct StringRule {
    pub min: Option<usize>,
    pub max: Option<usize>,
    pub format: Option<Format>,
    pub pattern: Option<&'static dyn Pattern>,
}

pub struct NumberRule {
    pub min: Option<f64>,
    pub max: Option<f64>,
}

pub struct ArrayRule {
    pub min: Option<usize>,
    pub max: Option<usize>,
    pub items: Option<&'static dyn Rule>,
}

pub struct MapRule {
    pub keys: &'static dyn Pattern,
    pub values: Option<&'static dyn Rule>,
}

pub struct Nullable(pub &'static dyn Rule);

fn ulid(text: &str) -> bool {
    let bytes = text.as_bytes();
    bytes.len() == 26
        && (b'0'..=b'7').contains(&bytes[0])
        && bytes[1..]
            .iter()
            .all(|b| b.is_ascii_digit() || (b.is_ascii_uppercase() && !b"ILOU".contains(b)))
}

fn refused(at: &Path<'_>, what: &str) -> Result<(), String> {
    Err(format!("{}: {what}", here(at)))
}

pub struct Ulid;

impl Rule for Ulid {
    fn check(&self, node: Node<'_>, at: &Path<'_>) -> Result<(), String> {
        match node.str() {
            Some(s) if !ulid(&s) => refused(at, "not a ulid"),
            _ => Ok(()),
        }
    }
}

impl Rule for Nullable {
    #[inline]
    fn check(&self, node: Node<'_>, at: &Path<'_>) -> Result<(), String> {
        if node.is_null() {
            return Ok(());
        }
        self.0.check(node, at)
    }
}

impl Rule for StringRule {
    fn check(&self, node: Node<'_>, at: &Path<'_>) -> Result<(), String> {
        let Some(s) = node.str() else { return Ok(()) };
        if matches!(self.format, Some(Format::Ulid)) && !ulid(&s) {
            return refused(at, "not a ulid");
        }
        if self.pattern.is_some_and(|p| !p.matches(&s)) {
            return refused(at, "does not match the pattern");
        }
        let length = s.chars().count();
        if self.min.is_some_and(|m| length < m) || self.max.is_some_and(|m| length > m) {
            return refused(at, "length is out of range");
        }
        Ok(())
    }
}

impl Rule for NumberRule {
    fn check(&self, node: Node<'_>, at: &Path<'_>) -> Result<(), String> {
        match node.number() {
            Some(n) if self.min.is_some_and(|m| n < m) || self.max.is_some_and(|m| n > m) => {
                refused(at, "out of range")
            }
            _ => Ok(()),
        }
    }
}

impl Rule for ArrayRule {
    fn check(&self, node: Node<'_>, at: &Path<'_>) -> Result<(), String> {
        let Some(values) = node.items() else {
            return Ok(());
        };
        let count = values.count();
        if self.min.is_some_and(|m| count < m) || self.max.is_some_and(|m| count > m) {
            return refused(at, "item count is out of range");
        }
        match self.items {
            Some(rule) => node
                .items()
                .into_iter()
                .flatten()
                .enumerate()
                .try_for_each(|(i, item)| rule.check(item, &Path::Index(at, i))),
            None => Ok(()),
        }
    }
}

impl Rule for MapRule {
    fn check(&self, node: Node<'_>, at: &Path<'_>) -> Result<(), String> {
        let Some(entries) = node.entries() else {
            return Ok(());
        };
        entries.into_iter().try_for_each(|(key, item)| {
            let path = Path::Key(at, &key);
            if !self.keys.matches(&key) {
                return Err(format!("{path}: key does not match the pattern"));
            }
            self.values.map_or(Ok(()), |rule| rule.check(item, &path))
        })
    }
}
