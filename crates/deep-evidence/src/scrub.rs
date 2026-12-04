// The pattern rules are gitleaks v8.30.1's (MIT License, Copyright (c) 2019 Zachary Rice; see
// packages/evidence/gitleaks/LICENSE), as packages/evidence/build-patterns.mjs converts them to JavaScript;
// `Rules::parse` reads that conversion and `rust_regex` gives each the meaning JavaScript gives it.

use crate::fields::{field_ranges, Names, Range, FIELD_TRIGGERS};
use crate::text::Text;
use aho_corasick::{AhoCorasick, AhoCorasickKind, MatchKind};
use regex::bytes::{Regex, RegexBuilder};
use std::collections::HashMap;
use std::sync::Arc;

pub const MASK: &[u8] = b"[REDACTED]";
const MULTILINE_WINDOW: isize = 65_536;
const CACHED: usize = 4;
const PART: usize = 1 << 20;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
enum Group {
    First,
    Number(usize),
}

struct Rule {
    group: Group,
    multiline: bool,
    regex: Regex,
}

fn compile(source: &str) -> Result<Regex, String> {
    let translated =
        rust_regex(source).ok_or_else(|| format!("rule {source:?} uses a construct Rust lacks"))?;
    RegexBuilder::new(&translated)
        .unicode(false)
        .size_limit(1 << 28)
        .dfa_size_limit(1 << 28)
        .build()
        .map_err(|e| format!("rule {source:?}: {e}"))
}

struct Needle {
    rules: Vec<usize>,
    field: bool,
    short: bool,
}

pub struct Rules {
    rules: Vec<Rule>,
    keywords: AhoCorasick,
    needles: Vec<Needle>,
    longest: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Final {
    No,
    Yes,
    Stable,
    Growing,
}

impl Final {
    fn truthy(self) -> bool {
        self != Final::No
    }
}

#[derive(Debug, PartialEq, Eq)]
pub struct Found {
    pub at: isize,
    pub len: isize,
    pub field: bool,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Prefix {
    pub end: isize,
    pub bytes: Vec<u8>,
    pub continuable: bool,
    pub stale: bool,
    pub matches: Vec<Found>,
}

impl Prefix {
    fn none() -> Prefix {
        Prefix {
            end: 0,
            bytes: Vec::new(),
            continuable: false,
            stale: false,
            matches: Vec::new(),
        }
    }
}

struct Scanned {
    masks: Vec<Range>,
    fields: Vec<Range>,
    matches: Vec<Range>,
    hits: Vec<(isize, u32)>,
    unfinished: Vec<isize>,
}

pub struct Scrubber {
    rules: Rules,
    cached: Vec<(Vec<Vec<u8>>, Arc<Values>)>,
    names: Names,
}

impl Rules {
    pub fn parse(text: &str) -> Result<Rules, String> {
        let mut rules = Vec::new();
        let mut keywords: Vec<Vec<u8>> = Vec::new();
        let mut needles: Vec<Needle> = Vec::new();
        let mut index: HashMap<Vec<u8>, usize> = HashMap::new();
        let mut needle = |word: Vec<u8>, needles: &mut Vec<Needle>| -> usize {
            *index.entry(word.clone()).or_insert_with(|| {
                needles.push(Needle {
                    rules: Vec::new(),
                    field: false,
                    short: word.len() < 3,
                });
                keywords.push(word);
                needles.len() - 1
            })
        };
        for line in text.split('\n').filter(|line| !line.is_empty()) {
            let [group, multiline, words, source] = line.splitn(4, '\t').collect::<Vec<_>>()[..]
            else {
                return Err(format!("unreadable rule {line:?}"));
            };
            let group = match group {
                "first" => Group::First,
                n => Group::Number(n.parse().map_err(|_| format!("unreadable group {n:?}"))?),
            };
            let r = rules.len();
            let mut seen: Vec<&str> = Vec::new();
            for word in words.split('\x1f').filter(|w| !w.is_empty()) {
                if seen.contains(&word) {
                    continue;
                }
                seen.push(word);
                let n = needle(word.to_ascii_lowercase().into_bytes(), &mut needles);
                needles[n].rules.push(r);
            }
            rules.push(Rule {
                group,
                multiline: multiline == "1",
                regex: compile(source)?,
            });
        }
        for trigger in FIELD_TRIGGERS {
            let n = needle(trigger.to_vec(), &mut needles);
            needles[n].field = true;
        }
        let longest = keywords.iter().map(Vec::len).max().unwrap_or(1);
        let keywords = AhoCorasick::builder()
            .ascii_case_insensitive(true)
            .match_kind(MatchKind::Standard)
            .kind(Some(AhoCorasickKind::DFA))
            .build(&keywords)
            .map_err(|e| e.to_string())?;
        Ok(Rules {
            rules,
            keywords,
            needles,
            longest,
        })
    }
}

enum Form {
    Exact(Vec<u8>),
    Url(Vec<u8>),
}

struct Values {
    finder: Option<AhoCorasick>,
    forms: Vec<Vec<Form>>,
    longest: usize,
}

const BASE64: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64(bytes: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (chunk[0] as u32) << 16
            | (chunk.get(1).copied().unwrap_or(0) as u32) << 8
            | chunk.get(2).copied().unwrap_or(0) as u32;
        for k in 0..4 {
            out.push(if k <= chunk.len() {
                BASE64[(n >> (18 - 6 * k) & 63) as usize]
            } else {
                b'='
            });
        }
    }
    out
}

fn forms(value: &[u8]) -> Vec<Vec<u8>> {
    let mut out: Vec<Vec<u8>> = vec![value.to_vec()];
    for lead in 0..3usize {
        let mut padded = vec![0u8; lead];
        padded.extend_from_slice(value);
        let b64 = base64(&padded);
        let from = (8 * lead).div_ceil(6);
        let to = (8 * (lead + value.len())) / 6;
        if to > from {
            let core = b64[from..to].to_vec();
            let safe: Vec<u8> = core
                .iter()
                .map(|&c| match c {
                    b'+' => b'-',
                    b'/' => b'_',
                    c => c,
                })
                .collect();
            for form in [core, safe] {
                if !out.contains(&form) {
                    out.push(form);
                }
            }
        }
    }
    out
}

fn unreserved(b: u8) -> bool {
    b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~')
}

fn url_heads(value: &[u8]) -> Vec<Vec<u8>> {
    if value.iter().all(|&b| unreserved(b)) {
        return Vec::new();
    }
    let mut chars: Vec<(u8, bool)> = Vec::new();
    for &b in value.iter().take(3) {
        if unreserved(b) {
            chars.push((b, false));
        } else {
            chars.push((b'%', false));
            for digit in format!("{b:02x}").bytes() {
                chars.push((digit, digit.is_ascii_alphabetic()));
            }
        }
    }
    chars.truncate(3);
    let mut heads = vec![Vec::new()];
    for (c, either) in chars {
        heads = heads
            .into_iter()
            .flat_map(|head: Vec<u8>| {
                let cases = if either {
                    vec![c, c.to_ascii_uppercase()]
                } else {
                    vec![c]
                };
                cases.into_iter().map(move |c| {
                    let mut next = head.clone();
                    next.push(c);
                    next
                })
            })
            .collect();
    }
    heads
}

fn url_match(text: &[u8], at: usize, value: &[u8]) -> Option<usize> {
    let mut p = at;
    for &b in value {
        if unreserved(b) {
            if text.get(p) != Some(&b) {
                return None;
            }
            p += 1;
        } else {
            let hex = format!("{b:02x}");
            let hex = hex.as_bytes();
            let ok = text.get(p) == Some(&b'%')
                && text
                    .get(p + 1)
                    .is_some_and(|c| c.eq_ignore_ascii_case(&hex[0]))
                && text
                    .get(p + 2)
                    .is_some_and(|c| c.eq_ignore_ascii_case(&hex[1]));
            if !ok {
                return None;
            }
            p += 3;
        }
    }
    Some(p)
}

impl Values {
    fn new(values: &[Vec<u8>]) -> Values {
        let mut heads: Vec<Vec<u8>> = Vec::new();
        let mut forms: Vec<Vec<Form>> = Vec::new();
        let mut index: HashMap<Vec<u8>, usize> = HashMap::new();
        let mut add = |head: Vec<u8>, form: Form| {
            let n = *index.entry(head.clone()).or_insert_with(|| {
                heads.push(head);
                forms.push(Vec::new());
                forms.len() - 1
            });
            forms[n].push(form);
        };
        for value in values.iter().filter(|v| !v.is_empty()) {
            for form in self::forms(value) {
                add(form[..form.len().min(4)].to_vec(), Form::Exact(form));
            }
            for head in url_heads(value) {
                add(head, Form::Url(value.clone()));
            }
        }
        let longest = heads.iter().map(Vec::len).max().unwrap_or(1);
        let finder = (!heads.is_empty()).then(|| {
            AhoCorasick::builder()
                .match_kind(MatchKind::Standard)
                .build(&heads)
                .expect("value heads build")
        });
        Values {
            finder,
            forms,
            longest,
        }
    }
}

fn rust_class_member(c: char, out: &mut String) {
    let code = c as u32;
    if code > 0xff {
        out.push_str("[^\\x00-\\xFF]");
    } else {
        out.push_str(&format!("\\x{code:02X}"));
    }
}

const SPACE: &str = "\\x09-\\x0D\\x20\\xA0";

enum Atom {
    Char(char),
    Dash,
    Class(String),
}

fn escape_atom(chars: &[char], i: usize, in_class: bool) -> Result<(Atom, usize), String> {
    let Some(&e) = chars.get(i + 1) else {
        return Err("a trailing backslash".into());
    };
    let hex = |from: usize, n: usize| -> Option<char> {
        let digits: String = chars.get(from..from + n)?.iter().collect();
        if digits.len() != n || !digits.chars().all(|c| c.is_ascii_hexdigit()) {
            return None;
        }
        char::from_u32(u32::from_str_radix(&digits, 16).ok()?)
    };
    Ok(match e {
        'd' => (Atom::Class("\\d".into()), 2),
        'D' => (Atom::Class("\\D".into()), 2),
        'w' => (Atom::Class("\\w".into()), 2),
        'W' => (Atom::Class("\\W".into()), 2),
        's' => (
            Atom::Class(if in_class {
                SPACE.into()
            } else {
                format!("[{SPACE}]")
            }),
            2,
        ),
        'S' => (Atom::Class(format!("[^{SPACE}]")), 2),
        't' => (Atom::Char('\t'), 2),
        'n' => (Atom::Char('\n'), 2),
        'r' => (Atom::Char('\r'), 2),
        'f' => (Atom::Char('\x0c'), 2),
        'v' => (Atom::Char('\x0b'), 2),
        'b' if in_class => (Atom::Char('\x08'), 2),
        '0' if !chars.get(i + 2).is_some_and(|c| c.is_ascii_digit()) => (Atom::Char('\0'), 2),
        '1'..='9' => return Err("a backreference".into()),
        'x' => match hex(i + 2, 2) {
            Some(c) => (Atom::Char(c), 4),
            None => (Atom::Char('x'), 2),
        },
        'u' => match hex(i + 2, 4) {
            Some(c) => (Atom::Char(c), 6),
            None => (Atom::Char('u'), 2),
        },
        'c' => match chars.get(i + 2) {
            Some(&l) if l.is_ascii_alphabetic() => {
                (Atom::Char(char::from_u32(l as u32 % 32).unwrap_or('\0')), 3)
            }
            _ => (Atom::Char('\\'), 1),
        },
        other => (Atom::Char(other), 2),
    })
}

fn quantifier(chars: &[char], i: usize) -> Option<usize> {
    let mut j = i + 1;
    let digits = |j: &mut usize| {
        let from = *j;
        while chars.get(*j).is_some_and(|c| c.is_ascii_digit()) {
            *j += 1;
        }
        *j > from
    };
    if !digits(&mut j) {
        return None;
    }
    if chars.get(j) == Some(&',') {
        j += 1;
        digits(&mut j);
    }
    (chars.get(j) == Some(&'}')).then_some(j + 1 - i)
}

fn rust_regex(source: &str) -> Option<String> {
    let chars: Vec<char> = source.chars().collect();
    let mut out = String::new();
    let mut i = 0;
    while i < chars.len() {
        let c = chars[i];
        match c {
            '\\' => {
                if matches!(chars.get(i + 1), Some('b' | 'B')) {
                    out.push('\\');
                    out.push(chars[i + 1]);
                    i += 2;
                    continue;
                }
                let (atom, used) = escape_atom(&chars, i, false).ok()?;
                match atom {
                    Atom::Char(c) => rust_class_member(c, &mut out),
                    Atom::Dash => rust_class_member('-', &mut out),
                    Atom::Class(class) => out.push_str(&class),
                }
                i += used;
            }
            '[' => {
                let (class, used) = rust_class(&chars, i)?;
                out.push_str(&class);
                i += used;
            }
            '.' => {
                out.push_str("[^\\n\\r]");
                i += 1;
            }
            '(' => {
                if chars.get(i + 1) == Some(&'?') {
                    if chars.get(i + 2) != Some(&':') {
                        return None;
                    }
                    out.push_str("(?:");
                    i += 3;
                } else {
                    out.push('(');
                    i += 1;
                }
            }
            ')' | '|' | '*' | '+' | '?' | '^' | '$' => {
                out.push(c);
                i += 1;
            }
            '{' => match quantifier(&chars, i) {
                Some(n) => {
                    out.extend(&chars[i..i + n]);
                    i += n;
                }
                None => {
                    rust_class_member(c, &mut out);
                    i += 1;
                }
            },
            c if c.is_ascii_alphanumeric() => {
                out.push(c);
                i += 1;
            }
            c => {
                rust_class_member(c, &mut out);
                i += 1;
            }
        }
    }
    Some(out)
}

fn rust_class(chars: &[char], at: usize) -> Option<(String, usize)> {
    let mut i = at + 1;
    let negated = chars.get(i) == Some(&'^');
    if negated {
        i += 1;
    }
    let mut atoms: Vec<Atom> = Vec::new();
    while chars.get(i)? != &']' {
        if chars[i] == '\\' {
            let (atom, used) = escape_atom(chars, i, true).ok()?;
            atoms.push(atom);
            i += used;
        } else {
            atoms.push(if chars[i] == '-' {
                Atom::Dash
            } else {
                Atom::Char(chars[i])
            });
            i += 1;
        }
    }
    i += 1;
    let mut body = String::new();
    let mut k = 0;
    while k < atoms.len() {
        let range = match (&atoms[k], atoms.get(k + 1), atoms.get(k + 2)) {
            (Atom::Char(from), Some(Atom::Dash), Some(Atom::Char(to))) => Some((*from, *to)),
            _ => None,
        };
        if let Some((from, to)) = range {
            if from > to {
                return None;
            }
            let to = if (to as u32) > 0xff { '\u{ff}' } else { to };
            if (from as u32) <= 0xff {
                rust_class_member(from, &mut body);
                body.push('-');
                rust_class_member(to, &mut body);
            }
            k += 3;
            continue;
        }
        match &atoms[k] {
            Atom::Char(c) if (*c as u32) <= 0xff => rust_class_member(*c, &mut body),
            Atom::Char(_) => {}
            Atom::Dash => rust_class_member('-', &mut body),
            Atom::Class(class) => body.push_str(class),
        }
        k += 1;
    }
    let class = match (negated, body.is_empty()) {
        (false, true) => "[^\\x00-\\xFF]".to_string(),
        (true, true) => "[\\x00-\\xFF]".to_string(),
        (true, false) => format!("[^{body}]"),
        (false, false) => format!("[{body}]"),
    };
    Some((class, i - at))
}

fn threads() -> usize {
    std::thread::available_parallelism()
        .map_or(1, |n| n.get())
        .min(16)
}

fn parts(len: usize) -> Vec<(usize, usize)> {
    let n = threads().min(len / PART).max(1);
    let step = len.div_ceil(n).max(1);
    (0..n)
        .map(|k| (k * step, ((k + 1) * step).min(len)))
        .filter(|(from, to)| from < to)
        .collect()
}

fn in_parts<T: Send>(len: usize, work: impl Fn(usize, usize) -> T + Sync) -> Vec<T> {
    let parts = parts(len);
    if parts.len() <= 1 {
        return parts.into_iter().map(|(from, to)| work(from, to)).collect();
    }
    std::thread::scope(|scope| {
        let work = &work;
        let running: Vec<_> = parts
            .into_iter()
            .map(|(from, to)| scope.spawn(move || work(from, to)))
            .collect();
        running
            .into_iter()
            .map(|r| r.join().expect("a scrub part"))
            .collect()
    })
}

struct Part {
    masks: Vec<Range>,
    fields: Vec<isize>,
    hits: Vec<(isize, u32)>,
}

impl Scrubber {
    pub fn new(rules: Rules) -> Scrubber {
        Scrubber {
            rules,
            cached: Vec::new(),
            names: Names::default(),
        }
    }

    fn values(&mut self, values: &[Vec<u8>]) -> Option<Arc<Values>> {
        if values.is_empty() {
            return None;
        }
        if let Some((_, found)) = self.cached.iter().find(|(key, _)| key == values) {
            return Some(found.clone());
        }
        let built = Arc::new(Values::new(values));
        if self.cached.len() >= CACHED {
            self.cached.remove(0);
        }
        self.cached.push((values.to_vec(), built.clone()));
        Some(built)
    }

    fn scan(&self, text: &[u8], values: Option<&Values>, patterns: bool) -> Part {
        let rules = &self.rules;
        let lookahead = rules.longest.max(values.map_or(1, |v| v.longest)) - 1;
        let len = text.len();
        let found = in_parts(len, |from, to| {
            let window = &text[from..(to + lookahead).min(len)];
            let mut part = Part {
                masks: Vec::new(),
                fields: Vec::new(),
                hits: Vec::new(),
            };
            if patterns {
                for m in rules.keywords.find_overlapping_iter(window) {
                    let at = from + m.start();
                    let id = m.pattern().as_usize();
                    let needle = &rules.needles[id];
                    if at >= to || (needle.short && at + 3 > len) {
                        continue;
                    }
                    if needle.field {
                        part.fields.push(at as isize);
                    }
                    if !needle.rules.is_empty() {
                        part.hits.push((at as isize, id as u32));
                    }
                }
                part.fields.sort_unstable();
            }
            if let Some(Values {
                finder: Some(finder),
                forms,
                ..
            }) = values
            {
                for m in finder.find_overlapping_iter(window) {
                    let at = from + m.start();
                    if at >= to {
                        continue;
                    }
                    for form in &forms[m.pattern().as_usize()] {
                        let end = match form {
                            Form::Exact(bytes) => {
                                text[at..].starts_with(bytes).then_some(at + bytes.len())
                            }
                            Form::Url(value) => url_match(text, at, value),
                        };
                        if let Some(end) = end {
                            part.masks.push(Range::plain(at as isize, end as isize));
                        }
                    }
                }
            }
            part
        });
        let mut all = Part {
            masks: Vec::new(),
            fields: Vec::new(),
            hits: Vec::new(),
        };
        for part in found {
            all.masks.extend(part.masks);
            all.fields.extend(part.fields);
            all.hits.extend(part.hits);
        }
        all
    }

    fn masks_of(&mut self, text: &[u8], values: &[Vec<u8>], patterns: bool) -> Scanned {
        let tables = self.values(values);
        let Part {
            masks,
            fields,
            hits,
        } = self.scan(text, tables.as_deref(), patterns);
        let mut unfinished = Vec::new();
        let (fields, matches) = if patterns {
            let Scrubber { rules, names, .. } = self;
            if text.len() < PART {
                (
                    field_ranges(text, &fields, MASK, names, Some(&mut unfinished)),
                    pattern_ranges(rules, text, &hits),
                )
            } else {
                std::thread::scope(|scope| {
                    let matches = scope.spawn(|| pattern_ranges(rules, text, &hits));
                    let fields = field_ranges(text, &fields, MASK, names, Some(&mut unfinished));
                    (fields, matches.join().expect("pattern ranges"))
                })
            }
        } else {
            (Vec::new(), Vec::new())
        };
        Scanned {
            masks,
            fields,
            matches,
            hits,
            unfinished,
        }
    }

    pub fn scrub(&mut self, text: &[u8], values: &[Vec<u8>], patterns: bool) -> Vec<u8> {
        let Scanned {
            mut masks,
            fields,
            matches,
            ..
        } = self.masks_of(text, values, patterns);
        masks.extend(fields);
        masks.extend(matches);
        let mut out = Vec::with_capacity(text.len() + 64);
        let mut at = 0;
        for range in merge(masks) {
            out.extend_from_slice(Text(text).slice(at, range.from));
            out.extend_from_slice(range.replacement.as_deref().unwrap_or(MASK));
            at = range.to;
        }
        out.extend_from_slice(Text(text).slice(at, text.len() as isize));
        out
    }

    pub fn pattern_matches(&mut self, text: &[u8]) -> Vec<Found> {
        let Scanned {
            mut fields,
            mut matches,
            ..
        } = self.masks_of(text, &[], true);
        matched(&mut fields, &mut matches)
    }

    pub fn scrub_prefix(
        &mut self,
        text: &[u8],
        values: &[Vec<u8>],
        target: isize,
        last: Final,
        from: isize,
    ) -> Prefix {
        let t = Text(text);
        let len = t.len();
        let lookahead = scrub_reach(values);
        let mut scanned = self.masks_of(text, values, true);
        let opening = if last.truthy() {
            self.opening_at(text, values, &scanned)
        } else {
            len
        };
        let mut safe = if last.truthy() {
            opening.min(t.rfind(b'\n', len - 1) + 1)
        } else {
            (len - lookahead).max(0)
        };
        for &at in &scanned.unfinished {
            safe = safe.min(if at != 0 {
                t.rfind(b'\n', at - 1) + 1
            } else {
                0
            });
        }
        let whole = last == Final::Yes || (last == Final::Stable && opening == len);
        let ceiling = if whole {
            len
        } else if last == Final::Stable {
            opening
        } else {
            safe
        };
        let found = matched(&mut scanned.fields, &mut scanned.matches);
        let mut all = scanned.masks;
        all.extend(scanned.fields);
        all.extend(scanned.matches);
        let ranges = merge(all);
        if from != 0
            && (ranges.iter().any(|r| r.from < from && r.to > from)
                || self.scrub(t.slice(0, from), values, true) != render(text, &ranges, 0, from))
        {
            return Prefix {
                stale: true,
                ..Prefix::none()
            };
        }
        if ceiling <= from {
            return Prefix::none();
        }
        let limit = (from + target).min(ceiling);
        let mut end = if limit > 0 {
            t.rfind(b'\n', limit - 1) + 1
        } else {
            0
        };
        if end <= from {
            let newline = t.find(b'\n', from);
            if newline >= 0 && newline < ceiling {
                end = newline + 1;
            } else if whole {
                end = len;
            } else {
                return Prefix::none();
            }
        }
        let mut forward = false;
        loop {
            let crossing = if end < len {
                ranges.iter().find(|r| r.from < end && r.to >= end)
            } else {
                None
            };
            let Some(crossing) = crossing else { break };
            let (open, close) = (crossing.from, crossing.to);
            let before = if open != 0 {
                t.rfind(b'\n', open - 1) + 1
            } else {
                0
            };
            if !forward && before > from {
                end = before;
                continue;
            }
            forward = true;
            let after = t.find(b'\n', close);
            if after >= 0 && after < ceiling {
                end = after + 1;
            } else if whole {
                end = len;
            } else {
                return Prefix::none();
            }
        }
        Prefix {
            end,
            bytes: render(text, &ranges, from, end),
            continuable: end <= safe,
            stale: false,
            matches: found
                .into_iter()
                .filter(|m| m.at >= from && m.at + m.len <= end)
                .map(|m| Found {
                    at: m.at - from,
                    ..m
                })
                .collect(),
        }
    }

    fn opening_at(&self, bytes: &[u8], values: &[Vec<u8>], scanned: &Scanned) -> isize {
        let t = Text(bytes);
        let len = t.len();
        let mut end = len;
        let line_of = |at: isize| {
            if at != 0 {
                t.rfind(b'\n', at - 1) + 1
            } else {
                0
            }
        };
        for value in values.iter().filter(|v| !v.is_empty()) {
            let first = value[0];
            let mut at = t.find(first, (len - value.len() as isize + 1).max(0));
            while at >= 0 {
                let tail = &bytes[at as usize..];
                if value.starts_with(tail) {
                    end = end.min(line_of(at));
                    break;
                }
                at = t.find(first, at + 1);
            }
        }
        for &(at, id) in &scanned.hits {
            let candidates = &self.rules.needles[id as usize].rules;
            if !candidates.iter().any(|&r| self.rules.rules[r].multiline) {
                continue;
            }
            let start = line_of(at);
            if start >= end || len - start >= MULTILINE_WINDOW {
                continue;
            }
            let nl = t.find(b'\n', at);
            if nl >= 0 && json_parses(t.slice(start, nl)) {
                continue;
            }
            let window = t.slice(start, start + MULTILINE_WINDOW);
            let offset = at - start;
            for &r in candidates {
                let rule = &self.rules.rules[r];
                if !rule.multiline {
                    continue;
                }
                let mut covered = false;
                each_whole_match(rule, window, |from, to| {
                    covered = from <= offset && to > offset;
                    !covered && from <= offset
                });
                if !covered {
                    end = end.min(start);
                    break;
                }
            }
        }
        end
    }
}

fn pattern_ranges(rules: &Rules, text: &[u8], hits: &[(isize, u32)]) -> Vec<Range> {
    let t = Text(text);
    let mut windows: HashMap<isize, Vec<usize>> = HashMap::new();
    for &(at, id) in hits {
        let start = if at > 0 {
            t.rfind(b'\n', at - 1) + 1
        } else {
            0
        };
        let rules = windows.entry(start).or_default();
        for &r in &rules.needles[id as usize].rules {
            if !rules.contains(&r) {
                rules.push(r);
            }
        }
    }
    let windows: Vec<(isize, Vec<usize>)> = windows.into_iter().collect();
    let rules = &rules.rules;
    let run = |windows: &[(isize, Vec<usize>)]| {
        let mut ranges = Vec::new();
        for (start, found) in windows {
            let start = *start;
            let line_end = t.find(b'\n', start);
            for &r in found {
                let rule = &rules[r];
                let end = if rule.multiline {
                    t.len().min(start + MULTILINE_WINDOW)
                } else if line_end < 0 {
                    t.len()
                } else {
                    line_end
                };
                each_match(rule, t.slice(start, end), |from, to| {
                    let quoted =
                        to - from > 1 && t.is(start + from, b'"') && t.is(start + to - 1, b'"');
                    let q = quoted as isize;
                    ranges.push(Range::plain(start + from + q, start + to - q));
                    true
                });
            }
        }
        ranges
    };
    if windows.len() < 256 {
        return run(&windows);
    }
    let n = threads().min(windows.len() / 64).max(1);
    let size = windows.len().div_ceil(n);
    std::thread::scope(|scope| {
        let run = &run;
        let running: Vec<_> = windows
            .chunks(size)
            .map(|chunk| scope.spawn(move || run(chunk)))
            .collect();
        running
            .into_iter()
            .flat_map(|r| r.join().expect("a pattern part"))
            .collect()
    })
}

pub fn scrub_reach(values: &[Vec<u8>]) -> isize {
    values
        .iter()
        .map(|v| v.len() as isize * 3)
        .fold(MULTILINE_WINDOW, isize::max)
}

fn each_whole_match(rule: &Rule, hay: &[u8], mut found: impl FnMut(isize, isize) -> bool) {
    let regex = &rule.regex;
    let mut at = 0;
    while at <= hay.len() {
        let Some(m) = regex.find_at(hay, at) else {
            return;
        };
        if !found(m.start() as isize, m.end() as isize) {
            return;
        }
        at = if m.end() == m.start() {
            m.end() + 1
        } else {
            m.end()
        };
    }
}

fn each_match(rule: &Rule, hay: &[u8], mut found: impl FnMut(isize, isize) -> bool) {
    let regex = &rule.regex;
    if rule.group == Group::Number(0) {
        return each_whole_match(rule, hay, found);
    }
    let mut locations = regex.capture_locations();
    let mut at = 0;
    while at <= hay.len() {
        let Some(m) = regex.captures_read_at(&mut locations, hay, at) else {
            return;
        };
        let group = match rule.group {
            Group::First => (1..locations.len())
                .find(|&n| locations.get(n).is_some_and(|(s, e)| e > s))
                .unwrap_or(0),
            Group::Number(n) => n,
        };
        let (from, to) = locations.get(group).unwrap_or((m.start(), m.end()));
        if !found(from as isize, to as isize) {
            return;
        }
        at = if m.end() == m.start() {
            m.end() + 1
        } else {
            m.end()
        };
    }
}

fn by_merge_order(a: &Range, b: &Range) -> std::cmp::Ordering {
    a.from
        .cmp(&b.from)
        .then(b.to.cmp(&a.to))
        .then(b.replacement.is_some().cmp(&a.replacement.is_some()))
}

fn merge_sorted(ranges: &[Range]) -> Vec<Range> {
    let mut merged: Vec<Range> = Vec::new();
    for range in ranges {
        match merged.last_mut() {
            Some(last) if range.from <= last.to => {
                if range.to > last.to {
                    last.to = range.to;
                    last.replacement = None;
                }
            }
            _ => merged.push(range.clone()),
        }
    }
    merged
}

fn merge(mut ranges: Vec<Range>) -> Vec<Range> {
    ranges.sort_by(by_merge_order);
    merge_sorted(&ranges)
}

fn matched(fields: &mut [Range], matches: &mut [Range]) -> Vec<Found> {
    fields.sort_by(by_merge_order);
    let covered = merge_sorted(fields);
    matches.sort_by(|a, b| a.from.cmp(&b.from).then(a.to.cmp(&b.to)));
    let mut found = Vec::new();
    let mut last: Option<(isize, isize)> = None;
    for range in matches.iter() {
        if last == Some((range.from, range.to)) {
            continue;
        }
        last = Some((range.from, range.to));
        let low = covered.partition_point(|c| c.to <= range.from);
        found.push(Found {
            at: range.from,
            len: range.to - range.from,
            field: low < covered.len() && covered[low].from < range.to,
        });
    }
    found
}

fn render(text: &[u8], ranges: &[Range], start: isize, stop: isize) -> Vec<u8> {
    let t = Text(text);
    let mut out = Vec::with_capacity((stop - start).max(0) as usize + 64);
    let mut at = start;
    for range in ranges {
        if range.to <= start {
            continue;
        }
        if range.from >= stop {
            break;
        }
        out.extend_from_slice(t.slice(at, range.from));
        out.extend_from_slice(range.replacement.as_deref().unwrap_or(MASK));
        at = range.to;
    }
    out.extend_from_slice(t.slice(at, stop));
    out
}

pub fn json_parses(s: &[u8]) -> bool {
    let len = s.len();
    let ws = |i: &mut usize| {
        while *i < len && matches!(s[*i], b' ' | b'\t' | b'\n' | b'\r') {
            *i += 1;
        }
    };
    let string = |i: &mut usize| -> bool {
        if s.get(*i) != Some(&b'"') {
            return false;
        }
        *i += 1;
        loop {
            match s.get(*i) {
                None => return false,
                Some(b'"') => {
                    *i += 1;
                    return true;
                }
                Some(b'\\') => match s.get(*i + 1) {
                    Some(b'"' | b'\\' | b'/' | b'b' | b'f' | b'n' | b'r' | b't') => *i += 2,
                    Some(b'u')
                        if s.get(*i + 2..*i + 6)
                            .is_some_and(|h| h.iter().all(u8::is_ascii_hexdigit)) =>
                    {
                        *i += 6
                    }
                    _ => return false,
                },
                Some(&c) if c < 0x20 => return false,
                Some(_) => *i += 1,
            }
        }
    };
    let digits = |i: &mut usize| -> bool {
        let from = *i;
        while s.get(*i).is_some_and(u8::is_ascii_digit) {
            *i += 1;
        }
        *i > from
    };
    let number = |i: &mut usize| -> bool {
        if s.get(*i) == Some(&b'-') {
            *i += 1;
        }
        match s.get(*i) {
            Some(b'0') => *i += 1,
            Some(b'1'..=b'9') => {
                digits(i);
            }
            _ => return false,
        }
        if s.get(*i) == Some(&b'.') {
            *i += 1;
            if !digits(i) {
                return false;
            }
        }
        if matches!(s.get(*i), Some(b'e' | b'E')) {
            *i += 1;
            if matches!(s.get(*i), Some(b'+' | b'-')) {
                *i += 1;
            }
            if !digits(i) {
                return false;
            }
        }
        true
    };
    let mut i = 0;
    let mut stack: Vec<u8> = Vec::new();
    ws(&mut i);
    loop {
        match s.get(i) {
            Some(b'{') => {
                i += 1;
                ws(&mut i);
                if s.get(i) == Some(&b'}') {
                    i += 1;
                } else {
                    stack.push(b'{');
                    if !string(&mut i) {
                        return false;
                    }
                    ws(&mut i);
                    if s.get(i) != Some(&b':') {
                        return false;
                    }
                    i += 1;
                    ws(&mut i);
                    continue;
                }
            }
            Some(b'[') => {
                i += 1;
                ws(&mut i);
                if s.get(i) == Some(&b']') {
                    i += 1;
                } else {
                    stack.push(b'[');
                    continue;
                }
            }
            Some(b'"') => {
                if !string(&mut i) {
                    return false;
                }
            }
            Some(b't' | b'f' | b'n') => {
                let word: &[u8] = match s[i] {
                    b't' => b"true",
                    b'f' => b"false",
                    _ => b"null",
                };
                if !s[i..].starts_with(word) {
                    return false;
                }
                i += word.len();
            }
            Some(b'-' | b'0'..=b'9') => {
                if !number(&mut i) {
                    return false;
                }
            }
            _ => return false,
        }
        loop {
            ws(&mut i);
            match (stack.last(), s.get(i)) {
                (None, _) => return i == len,
                (Some(_), Some(b',')) => {
                    i += 1;
                    ws(&mut i);
                    if stack.last() == Some(&b'{') {
                        if !string(&mut i) {
                            return false;
                        }
                        ws(&mut i);
                        if s.get(i) != Some(&b':') {
                            return false;
                        }
                        i += 1;
                        ws(&mut i);
                    }
                    break;
                }
                (Some(&b'['), Some(b']')) | (Some(&b'{'), Some(b'}')) => {
                    i += 1;
                    stack.pop();
                }
                _ => return false,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rules() -> Rules {
        Rules::parse(concat!(
            "first\t0\tghp_\tghp_([0-9a-zA-Z]{36})\n",
            "0\t1\t-----begin\t-----BEGIN[ A-Z]{0,20}KEY-----[\\s\\S-]{8,}?KEY-----\n",
        ))
        .unwrap()
    }

    fn scrub(text: &str, values: &[&str]) -> String {
        let values: Vec<Vec<u8>> = values.iter().map(|v| v.as_bytes().to_vec()).collect();
        let mut scrubber = Scrubber::new(rules());
        String::from_utf8(scrubber.scrub(text.as_bytes(), &values, true)).unwrap()
    }

    #[test]
    fn a_held_value_is_masked_raw_url_encoded_and_in_each_base64_offset() {
        let value = "hunter2/x";
        assert_eq!(scrub("a hunter2/x b", &[value]), "a [REDACTED] b");
        assert_eq!(scrub("a hunter2%2Fx b", &[value]), "a [REDACTED] b");
        assert_eq!(scrub("a hunter2%2fx b", &[value]), "a [REDACTED] b");
        for lead in 0..3 {
            let mut padded = vec![7u8; lead];
            padded.extend_from_slice(value.as_bytes());
            let written = String::from_utf8(base64(&padded)).unwrap();
            assert!(
                !scrub(&written, &[value]).contains(&written[4..10]),
                "{lead}"
            );
        }
    }

    #[test]
    fn a_pattern_masks_its_first_nonempty_group() {
        let key = format!("ghp_{}", "a1".repeat(18));
        assert_eq!(scrub(&format!("x {key} y"), &[]), "x ghp_[REDACTED] y");
    }

    #[test]
    fn javascript_regex_meaning_is_kept() {
        assert_eq!(
            rust_regex("a.b\\s[\\w-]\\x41{2}}").unwrap(),
            "a[^\\n\\r]b[\\x09-\\x0D\\x20\\xA0][\\w\\x2D]\\x41{2}\\x7D"
        );
        assert_eq!(rust_regex("(?=x)"), None);
    }

    #[test]
    fn json_parses_as_javascript_does() {
        for good in [
            "{}",
            " [1, -2.5e+3, \"a\\u00e9\", true, null] ",
            "{\"a\":{\"b\":[]}}",
            "\"\u{7f}\"",
        ] {
            assert!(json_parses(good.as_bytes()), "{good}");
        }
        for bad in [
            "",
            "{",
            "[1,]",
            "01",
            "{'a':1}",
            "\"a\tb\"",
            "[1] x",
            "-",
            "1.",
            "{\"a\" 1}",
        ] {
            assert!(!json_parses(bad.as_bytes()), "{bad}");
        }
    }

    #[test]
    fn a_prefix_stops_before_a_line_a_multiline_rule_may_still_reach() {
        let mut scrubber = Scrubber::new(rules());
        let text = b"one\n-----BEGIN RSA KEY-----\nabc";
        let prefix = scrubber.scrub_prefix(text, &[], 1 << 20, Final::Stable, 0);
        assert_eq!(prefix.end, 4);
        assert_eq!(prefix.bytes, b"one\n");
    }
}
