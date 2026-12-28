#[derive(Clone, Copy, Debug, PartialEq)]
enum Tok<'a> {
    Word(&'a str),
    Num,
    Op(&'a str),
    Open(char),
    Close,
    Sep,
}

const OPS: &[&str] = &[
    "<<=", ">>=", "&&", "||", "<<", ">>", "<=", ">=", "==", "!=", "->", "+=", "-=", "*=", "/=",
    "%=", "&=", "|=", "^=", "++", "--", "+", "-", "*", "/", "%", "&", "|", "^", "<", ">", "!", "~",
    "=",
];

const TEMPLATED: &[&str] = &[
    "vec2",
    "vec3",
    "vec4",
    "mat2x2",
    "mat3x3",
    "mat4x4",
    "array",
    "ptr",
    "atomic",
    "var",
    "texture_2d",
    "texture_3d",
    "texture_storage_2d",
    "bitcast",
    "mat2x3",
    "mat3x2",
    "mat2x4",
    "mat4x2",
    "mat3x4",
    "mat4x3",
    "texture_cube",
    "texture_2d_array",
    "texture_multisampled_2d",
];

fn tokens(src: &str) -> Vec<(Tok<'_>, usize)> {
    let b = src.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < b.len() {
        let c = b[i] as char;
        if c == '/' && b.get(i + 1) == Some(&b'/') {
            while i < b.len() && b[i] != b'\n' {
                i += 1;
            }
            continue;
        }
        if c == '/' && b.get(i + 1) == Some(&b'*') {
            i += 2;
            while i + 1 < b.len() && !(b[i] == b'*' && b[i + 1] == b'/') {
                i += 1;
            }
            i += 2;
            continue;
        }
        if c.is_whitespace() {
            i += 1;
            continue;
        }
        if c.is_ascii_alphabetic() || c == '_' {
            let s = i;
            while i < b.len() && ((b[i] as char).is_ascii_alphanumeric() || b[i] == b'_') {
                i += 1;
            }
            out.push((Tok::Word(&src[s..i]), s));
            continue;
        }
        if c.is_ascii_digit() || (c == '.' && b.get(i + 1).is_some_and(u8::is_ascii_digit)) {
            let s = i;
            while i < b.len() {
                let d = b[i] as char;
                let exp_sign = (d == '-' || d == '+')
                    && matches!(b[i - 1], b'e' | b'E')
                    && !src[s..i].starts_with("0x");
                if d.is_ascii_alphanumeric() || d == '.' || exp_sign {
                    i += 1;
                } else {
                    break;
                }
            }
            out.push((Tok::Num, s));
            continue;
        }
        match c {
            '(' | '[' | '{' => {
                out.push((Tok::Open(c), i));
                i += 1;
                continue;
            }
            ')' | ']' | '}' => {
                out.push((Tok::Close, i));
                i += 1;
                continue;
            }
            ';' | ',' | ':' | '.' | '@' => {
                out.push((Tok::Sep, i));
                i += 1;
                continue;
            }
            _ => {}
        }
        match OPS.iter().find(|o| src[i..].starts_with(**o)) {
            Some(o) => {
                out.push((Tok::Op(o), i));
                i += o.len();
            }
            None => i += 1,
        }
    }
    out
}

fn binary(prev: Option<Tok>) -> bool {
    matches!(prev, Some(Tok::Word(_) | Tok::Num | Tok::Close))
}

pub fn bitwise_mix(src: &str) -> Option<(usize, String)> {
    let toks = tokens(src);
    let mut i = 0;
    let mut stack: Vec<Vec<(&str, usize)>> = vec![Vec::new()];
    let mut prev: Option<Tok> = None;
    while i < toks.len() {
        let (t, at) = toks[i];
        match t {
            Tok::Op("<") if matches!(prev, Some(Tok::Word(w)) if TEMPLATED.contains(&w)) => {
                let mut depth = 0;
                while i < toks.len() {
                    match toks[i].0 {
                        Tok::Op("<") => depth += 1,
                        Tok::Op(">") => depth -= 1,
                        Tok::Op(">>") => depth -= 2,
                        _ => {}
                    }
                    i += 1;
                    if depth <= 0 {
                        break;
                    }
                }
                prev = Some(Tok::Close);
                continue;
            }
            Tok::Open(_) => stack.push(Vec::new()),
            Tok::Close => {
                if let Some(level) = stack.pop() {
                    if let Some(found) = mixed(&level) {
                        return Some(found);
                    }
                }
                if stack.is_empty() {
                    stack.push(Vec::new());
                }
            }
            Tok::Sep
            | Tok::Op(
                "=" | "+=" | "-=" | "*=" | "/=" | "%=" | "&=" | "|=" | "^=" | "<<=" | ">>=" | "->",
            ) => {
                if let Some(level) = stack.last_mut() {
                    if let Some(found) = mixed(level) {
                        return Some(found);
                    }
                    level.clear();
                }
            }
            Tok::Op(o) if binary(prev) && !matches!(o, "!" | "~" | "++" | "--") => {
                if let Some(level) = stack.last_mut() {
                    level.push((o, at));
                }
            }
            _ => {}
        }
        prev = Some(t);
        i += 1;
    }
    stack.iter().find_map(|l| mixed(l))
}

fn class(op: &str) -> u8 {
    match op {
        "*" | "/" | "%" => 1,
        "+" | "-" => 2,
        "<<" | ">>" => 4,
        "<" | ">" | "<=" | ">=" | "==" | "!=" => 8,
        "&" => 16,
        "^" => 32,
        "|" => 64,
        "&&" => 128,
        _ => 0,
    }
}

fn follows(a: u8, b: u8) -> bool {
    matches!(
        (a, b),
        (1 | 2, 1 | 2 | 8)
            | (4, 8)
            | (8, 1 | 2 | 4)
            | (16, 16)
            | (32, 32)
            | (64, 64)
            | (128, 128)
            | (0, 0)
            | (128 | 0, 1 | 2 | 4 | 8)
            | (1 | 2 | 4 | 8, 128 | 0)
    )
}

fn mixed(level: &[(&str, usize)]) -> Option<(usize, String)> {
    level.windows(2).find_map(|w| {
        let (a, b) = (w[0], w[1]);
        let both = |x: &str| x == "||";
        let ok = match (both(a.0), both(b.0)) {
            (true, true) => true,
            (true, false) | (false, true) => !matches!(class(a.0) | class(b.0), 128 | 16 | 32 | 64),
            (false, false) => follows(class(a.0), class(b.0)),
        };
        (!ok).then(|| (a.1, format!("`{}` and `{}` unparenthesized", a.0, b.0)))
    })
}

pub fn line_col(src: &str, at: usize) -> (u32, u32) {
    let prefix = &src[..at.min(src.len())];
    let line = prefix.matches('\n').count() as u32 + 1;
    let start = prefix.rfind('\n').map_or(0, |p| p + 1);
    (line, (at - start) as u32 + 1)
}

pub fn reserved(src: &str) -> String {
    let mut out = String::with_capacity(src.len());
    let toks = tokens(src);
    let mut last = 0;
    for w in toks.windows(2) {
        if let (Tok::Word("fn"), (Tok::Word("pass"), at)) = (w[0].0, w[1]) {
            out.push_str(&src[last..at]);
            out.push_str("p_ss");
            last = at + 4;
        }
    }
    out.push_str(&src[last..]);
    out
}

pub fn atomic_target(src: &str, name: &str) -> bool {
    let toks = tokens(src);
    toks.windows(4).any(|w| {
        matches!((w[0].0, w[1].0, w[2].0, w[3].0), (Tok::Word(f), Tok::Open('('), Tok::Op("&"), Tok::Word(n)) if f.starts_with("atomic") && n == name)
    })
}

pub fn declares_fn(src: &str, name: &str) -> bool {
    let toks = tokens(src);
    toks.windows(3).any(|w| {
        matches!((w[0].0, w[1].0, w[2].0), (Tok::Word(_), Tok::Word(n), Tok::Open('(')) if n == name)
    })
}

pub fn glsl_uniforms(src: &str) -> (String, std::collections::BTreeSet<String>) {
    let mut names = std::collections::BTreeSet::new();
    let mut samplers = Vec::new();
    let mut out = String::with_capacity(src.len() + 64);
    let mut binding = 0;
    for line in src.split_inclusive('\n') {
        let body = line.trim_end_matches('\n');
        let lead = body.len() - body.trim_start().len();
        let words: Vec<&str> = body
            .trim()
            .trim_end_matches(';')
            .split_whitespace()
            .collect();
        match words.as_slice() {
            ["uniform", ty, name] if body.trim_end().ends_with(';') => {
                let name = name.to_string();
                names.insert(name.clone());
                let decl = match *ty {
                    "sampler2D" => {
                        samplers.push(name.clone());
                        binding += 2;
                        format!("layout(binding = {}) uniform texture2D {name}; layout(binding = {}) uniform sampler {name}_smp;", binding - 2, binding - 1)
                    }
                    ty => format!("{ty} {name};"),
                };
                out.push_str(&body[..lead]);
                out.push_str(&decl);
                if line.ends_with('\n') {
                    out.push('\n');
                }
            }
            _ => out.push_str(line),
        }
    }
    for s in samplers {
        out = out.replace(
            &format!("texture({s},"),
            &format!("texture(sampler2D({s}, {s}_smp),"),
        );
    }
    (out, names)
}

pub fn word_at(src: &str, line: u32, word: &str) -> Option<(u32, u32)> {
    let text = src.split('\n').nth(line.checked_sub(1)? as usize)?;
    let at = tokens(text)
        .into_iter()
        .find(|(t, _)| *t == Tok::Word(word))?
        .1;
    Some((line, at as u32 + 1))
}

pub fn blank_version(src: &str) -> String {
    let mut out = String::with_capacity(src.len());
    for line in src.split_inclusive('\n') {
        let t = line.trim_start();
        if t.starts_with('#') && t[1..].trim_start().starts_with("version") {
            for c in line.chars() {
                match c {
                    '\n' => out.push('\n'),
                    c => out.extend(std::iter::repeat_n(' ', c.len_utf8())),
                }
            }
        } else {
            out.push_str(line);
        }
    }
    out
}

pub fn directive(src: &str, word: &str) -> Option<(u32, u32)> {
    let mut at = 0;
    for line in src.split_inclusive('\n') {
        let trimmed = line.trim_start();
        if let Some(rest) = trimmed.strip_prefix('#') {
            if rest.trim_start().starts_with(word) {
                let col = line.len() - trimmed.len();
                return Some(line_col(src, at + col));
            }
        }
        at += line.len();
    }
    None
}
