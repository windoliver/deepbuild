use std::collections::BTreeMap;

use crate::class::{styled, Class, Look};
use crate::symbols;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Debug)]
pub enum Size {
    ScriptScript,
    Script,
    Text,
    Display,
}

#[derive(Clone, Debug)]
pub enum Node {
    Sym {
        text: String,
        class: Option<Class>,
    },
    Number(String),
    Value(String),
    Text(String),
    Op {
        text: String,
        limits: bool,
    },
    Group(Vec<Node>),
    Frac {
        num: Vec<Node>,
        den: Vec<Node>,
        binom: bool,
        size: Option<Size>,
    },
    Sqrt {
        index: Option<Vec<Node>>,
        body: Vec<Node>,
    },
    Scripts {
        base: Box<Node>,
        sup: Option<Vec<Node>>,
        sub: Option<Vec<Node>>,
        limits: Option<bool>,
    },
    Fenced {
        open: Option<(char, Option<Class>)>,
        close: Option<(char, Option<Class>)>,
        body: Vec<Node>,
    },
    Mid(char),
    Big {
        c: char,
        em: f64,
        class: Option<Class>,
    },
    Accent {
        base: Vec<Node>,
        accent: char,
        above: bool,
    },
    Line {
        base: Vec<Node>,
        above: bool,
    },
    Matrix {
        rows: Vec<Vec<Vec<Node>>>,
        open: Option<char>,
        close: Option<char>,
    },
    Cases {
        rows: Vec<Vec<Vec<Node>>>,
    },
    Aligned {
        rows: Vec<Vec<Vec<Node>>>,
    },
    Space(f64),
    Style(Size),
    Class(Class, Vec<Node>),
}

#[derive(Clone, Debug, PartialEq)]
pub enum Error {
    Unknown { command: String, at: (usize, usize) },
    Invalid(String),
}

#[derive(Clone, Debug, PartialEq)]
enum Tok {
    Word(String),
    Sym(char),
    Char(char),
    Open,
    Close,
    Sup,
    Sub,
    Amp,
    Param(u8),
    Space,
}

#[derive(Clone, Debug)]
struct Token {
    tok: Tok,
    at: (usize, usize),
}

#[derive(Clone, Debug)]
struct Macro {
    args: u8,
    default: Option<Vec<Tok>>,
    body: Vec<Tok>,
}

#[derive(Clone, Debug, Default)]
pub struct Macros(BTreeMap<String, Macro>);

const MAX_EXPANSIONS: usize = 10_000;

fn tokens(source: &str) -> Result<Vec<Token>, Error> {
    let mut out = Vec::new();
    let mut it = source.char_indices().peekable();
    while let Some((i, c)) = it.next() {
        let tok = match c {
            '%' => {
                while it.next_if(|&(_, c)| c != '\n').is_some() {}
                continue;
            }
            '\\' => match it.next() {
                Some((_, c)) if c.is_ascii_alphabetic() => {
                    let mut name = String::from(c);
                    while let Some((_, c)) = it.next_if(|&(_, c)| c.is_ascii_alphabetic()) {
                        name.push(c);
                    }
                    Tok::Word(name)
                }
                Some((_, c)) => Tok::Sym(c),
                None => return Err(Error::Invalid("a source ends in a lone backslash".into())),
            },
            '{' => Tok::Open,
            '}' => Tok::Close,
            '^' => Tok::Sup,
            '_' => Tok::Sub,
            '&' => Tok::Amp,
            '#' => match it.next_if(|&(_, c)| c.is_ascii_digit()) {
                Some((_, d)) => Tok::Param(d as u8 - b'0'),
                None => Tok::Char('#'),
            },
            c if c.is_whitespace() => {
                while it.next_if(|&(_, c)| c.is_whitespace()).is_some() {}
                Tok::Space
            }
            c => Tok::Char(c),
        };
        let end = it.peek().map_or(source.len(), |&(j, _)| j);
        out.push(Token { tok, at: (i, end) });
    }
    Ok(out)
}

impl Macros {
    pub fn new(definitions: &[String]) -> Result<Self, Error> {
        let mut macros = Macros::default();
        let none = Macros::default();
        let no_values = |_: &str| None;
        for d in definitions {
            let toks = tokens(d)?;
            let mut p = Parser::new(toks, &none, &no_values);
            p.skip_spaces();
            while p.i < p.toks.len() {
                match p.peek().cloned() {
                    Some(Tok::Word(w))
                        if matches!(
                            w.as_str(),
                            "newcommand" | "renewcommand" | "def" | "providecommand"
                        ) =>
                    {
                        p.i += 1;
                        let (name, m) = p.definition(&w)?;
                        macros.0.insert(name, m);
                    }
                    _ => {
                        return Err(Error::Invalid(format!(
                        "a macro is defined with \\newcommand, \\renewcommand or \\def, not {d:?}"
                    )))
                    }
                }
                p.skip_spaces();
            }
        }
        Ok(macros)
    }
}

struct Parser<'a> {
    toks: Vec<Token>,
    i: usize,
    macros: &'a Macros,
    local: BTreeMap<String, Macro>,
    values: &'a dyn Fn(&str) -> Option<f64>,
    expansions: usize,
    look: Look,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stop {
    End,
    Group,
    Bracket,
    Cell,
    Right,
}

enum Ended {
    Done,
    Amp,
    Row,
    End(String),
    Right(Option<(char, Option<Class>)>),
}

pub fn parse(
    source: &str,
    macros: &Macros,
    values: &dyn Fn(&str) -> Option<f64>,
) -> Result<Vec<Node>, Error> {
    let mut p = Parser::new(tokens(source)?, macros, values);
    let (nodes, _) = p.list(Stop::End)?;
    Ok(nodes)
}

pub fn parse_text(
    source: &str,
    macros: &Macros,
    values: &dyn Fn(&str) -> Option<f64>,
) -> Result<Vec<Node>, Error> {
    let mut out = Vec::new();
    let mut text = String::new();
    let mut chars = source.char_indices().peekable();
    while let Some((i, c)) = chars.next() {
        match c {
            '$' => {
                let start = i + 1;
                let mut end = None;
                for (j, d) in chars.by_ref() {
                    if d == '$' {
                        end = Some(j);
                        break;
                    }
                }
                let Some(end) = end else {
                    return Err(Error::Invalid("a $ opens math that no $ closes".into()));
                };
                if !text.is_empty() {
                    out.push(Node::Text(std::mem::take(&mut text)));
                }
                let mut p = Parser::new(tokens(&source[start..end])?, macros, values);
                for t in &mut p.toks {
                    t.at = (t.at.0 + start, t.at.1 + start);
                }
                out.push(Node::Group(p.list(Stop::End)?.0));
            }
            '\\' => {
                let rest = &source[i + 1..];
                let name: String = rest
                    .chars()
                    .take_while(|c| c.is_ascii_alphabetic())
                    .collect();
                if name.is_empty() {
                    let Some(e) = rest.chars().next() else {
                        return Err(Error::Invalid("a source ends in a lone backslash".into()));
                    };
                    chars.next();
                    text.push(e);
                } else {
                    return Err(Error::Unknown {
                        command: format!("\\{name}"),
                        at: (i, i + 1 + name.len()),
                    });
                }
            }
            '{' | '}' => {}
            c if c.is_whitespace() => {
                if !text.ends_with(' ') {
                    text.push(' ');
                }
            }
            c => text.push(c),
        }
    }
    if !text.is_empty() {
        out.push(Node::Text(text));
    }
    Ok(out)
}

impl<'a> Parser<'a> {
    fn new(toks: Vec<Token>, macros: &'a Macros, values: &'a dyn Fn(&str) -> Option<f64>) -> Self {
        Self {
            toks,
            i: 0,
            macros,
            local: BTreeMap::new(),
            values,
            expansions: 0,
            look: Look::default(),
        }
    }

    fn peek(&self) -> Option<&Tok> {
        self.toks.get(self.i).map(|t| &t.tok)
    }

    fn at(&self) -> (usize, usize) {
        self.toks
            .get(self.i)
            .or(self.toks.last())
            .map_or((0, 0), |t| t.at)
    }

    fn skip_spaces(&mut self) {
        while self.peek() == Some(&Tok::Space) {
            self.i += 1;
        }
    }

    fn next(&mut self) -> Option<Token> {
        let t = self.toks.get(self.i).cloned();
        self.i += 1;
        t
    }

    fn unknown(&self, name: &str, at: (usize, usize)) -> Error {
        Error::Unknown {
            command: format!("\\{name}"),
            at,
        }
    }

    fn raw_group(&mut self) -> Result<Vec<Tok>, Error> {
        self.skip_spaces();
        match self.next() {
            Some(Token { tok: Tok::Open, .. }) => {
                let mut depth = 1;
                let mut out = Vec::new();
                loop {
                    let Some(t) = self.next() else {
                        return Err(Error::Invalid("a { has no closing }".into()));
                    };
                    match t.tok {
                        Tok::Open => depth += 1,
                        Tok::Close => {
                            depth -= 1;
                            if depth == 0 {
                                return Ok(out);
                            }
                        }
                        _ => {}
                    }
                    out.push(t.tok);
                }
            }
            Some(t) => Ok(vec![t.tok]),
            None => Err(Error::Invalid("a command is missing its argument".into())),
        }
    }

    fn raw_text(&mut self) -> Result<String, Error> {
        let toks = self.raw_group()?;
        let mut s = String::new();
        for t in toks {
            match t {
                Tok::Char(c) | Tok::Sym(c) => s.push(c),
                Tok::Space => s.push(' '),
                Tok::Word(w) => match symbols::symbol(&w) {
                    Some((c, _)) => s.push(c),
                    None => return Err(Error::Invalid(format!("\\{w} can't stand in text"))),
                },
                Tok::Sup => s.push('^'),
                Tok::Sub => s.push('_'),
                Tok::Amp => s.push('&'),
                Tok::Open | Tok::Close => {}
                Tok::Param(d) => {
                    s.push('#');
                    s.push((b'0' + d) as char);
                }
            }
        }
        Ok(s)
    }

    fn name_arg(&mut self) -> Result<String, Error> {
        let toks = self.raw_group()?;
        let mut s = String::new();
        for t in toks {
            match t {
                Tok::Char(c) => s.push(c),
                Tok::Space => {}
                _ => return Err(Error::Invalid("a name holds only letters".into())),
            }
        }
        Ok(s)
    }

    fn optional(&mut self) -> Result<Option<Vec<Tok>>, Error> {
        let save = self.i;
        self.skip_spaces();
        if self.peek() != Some(&Tok::Char('[')) {
            self.i = save;
            return Ok(None);
        }
        self.i += 1;
        let mut out = Vec::new();
        let mut depth = 0;
        loop {
            let Some(t) = self.next() else {
                return Err(Error::Invalid("a [ has no closing ]".into()));
            };
            match t.tok {
                Tok::Open => depth += 1,
                Tok::Close => depth -= 1,
                Tok::Char(']') if depth == 0 => return Ok(Some(out)),
                _ => {}
            }
            out.push(t.tok);
        }
    }

    fn definition(&mut self, how: &str) -> Result<(String, Macro), Error> {
        self.skip_spaces();
        let name = match self.next().map(|t| t.tok) {
            Some(Tok::Word(w)) => w,
            Some(Tok::Open) => {
                self.skip_spaces();
                let n = match self.next().map(|t| t.tok) {
                    Some(Tok::Word(w)) => w,
                    _ => return Err(Error::Invalid("a macro's name is a command".into())),
                };
                self.skip_spaces();
                if self.next().map(|t| t.tok) != Some(Tok::Close) {
                    return Err(Error::Invalid(
                        "a macro's name is one command in braces".into(),
                    ));
                }
                n
            }
            _ => return Err(Error::Invalid("a macro's name is a command".into())),
        };
        let (args, default) = if how == "def" {
            let mut n = 0;
            while let Some(Tok::Param(d)) = self.peek() {
                n = *d;
                self.i += 1;
            }
            (n, None)
        } else {
            let n = match self.optional()? {
                Some(t) => {
                    let digits: String = t
                        .iter()
                        .filter_map(|t| match t {
                            Tok::Char(c) => Some(*c),
                            _ => None,
                        })
                        .collect();
                    digits
                        .trim()
                        .parse::<u8>()
                        .ok()
                        .filter(|n| *n <= 9)
                        .ok_or_else(|| Error::Invalid("a macro takes 0 to 9 arguments".into()))?
                }
                None => 0,
            };
            (n, self.optional()?)
        };
        let body = self.raw_group()?;
        Ok((
            name,
            Macro {
                args,
                default,
                body,
            },
        ))
    }

    fn expand(&mut self, m: &Macro, at: (usize, usize)) -> Result<(), Error> {
        self.expansions += 1;
        if self.expansions > MAX_EXPANSIONS {
            return Err(Error::Invalid("a macro expands without end".into()));
        }
        let mut args: Vec<Vec<Tok>> = Vec::new();
        for k in 0..m.args {
            if k == 0 {
                if let Some(d) = &m.default {
                    args.push(self.optional()?.unwrap_or_else(|| d.clone()));
                    continue;
                }
            }
            args.push(self.raw_group()?);
        }
        let mut body = Vec::with_capacity(m.body.len());
        for t in &m.body {
            match t {
                Tok::Param(d) if *d >= 1 && usize::from(*d) <= args.len() => {
                    body.push(Token { tok: Tok::Open, at });
                    body.extend(
                        args[usize::from(*d) - 1]
                            .iter()
                            .map(|t| Token { tok: t.clone(), at }),
                    );
                    body.push(Token {
                        tok: Tok::Close,
                        at,
                    });
                }
                t => body.push(Token { tok: t.clone(), at }),
            }
        }
        self.toks.splice(self.i..self.i, body);
        Ok(())
    }

    fn macro_of(&self, name: &str) -> Option<Macro> {
        self.local
            .get(name)
            .or_else(|| self.macros.0.get(name))
            .cloned()
    }

    fn list(&mut self, stop: Stop) -> Result<(Vec<Node>, Ended), Error> {
        let mut out: Vec<Node> = Vec::new();
        loop {
            let Some(t) = self.toks.get(self.i).cloned() else {
                return match stop {
                    Stop::End | Stop::Cell => Ok((out, Ended::Done)),
                    Stop::Group => Err(Error::Invalid("a { has no closing }".into())),
                    Stop::Bracket => Err(Error::Invalid("a [ has no closing ]".into())),
                    Stop::Right => Err(Error::Invalid("a \\left has no \\right".into())),
                };
            };
            match &t.tok {
                Tok::Space => {
                    self.i += 1;
                }
                Tok::Close => {
                    self.i += 1;
                    if stop == Stop::Group {
                        return Ok((out, Ended::Done));
                    }
                    return Err(Error::Invalid("a } closes no {".into()));
                }
                Tok::Char(']') if stop == Stop::Bracket => {
                    self.i += 1;
                    return Ok((out, Ended::Done));
                }
                Tok::Amp => {
                    self.i += 1;
                    if stop == Stop::Cell {
                        return Ok((out, Ended::Amp));
                    }
                    return Err(Error::Invalid("& stands only in an environment".into()));
                }
                Tok::Sym('\\') => {
                    self.i += 1;
                    if stop == Stop::Cell {
                        self.optional()?;
                        return Ok((out, Ended::Row));
                    }
                    return Err(Error::Invalid("\\\\ stands only in an environment".into()));
                }
                Tok::Sup | Tok::Sub | Tok::Char('\'') => {
                    self.scripts(&mut out)?;
                }
                Tok::Word(w) if w == "end" => {
                    self.i += 1;
                    let name = self.name_arg()?;
                    if stop == Stop::Cell {
                        return Ok((out, Ended::End(name)));
                    }
                    return Err(Error::Invalid(format!("\\end{{{name}}} closes no \\begin")));
                }
                Tok::Word(w) if w == "right" => {
                    self.i += 1;
                    if stop == Stop::Right {
                        let d = self.delimiter()?;
                        return Ok((out, Ended::Right(d)));
                    }
                    return Err(Error::Invalid("a \\right has no \\left".into()));
                }
                Tok::Word(w) if w == "limits" || w == "nolimits" => {
                    self.i += 1;
                    let flag = w == "limits";
                    match out.last_mut() {
                        Some(Node::Scripts { limits, .. }) => *limits = Some(flag),
                        Some(_) => {
                            let base = out.pop().expect("a last node");
                            out.push(Node::Scripts {
                                base: Box::new(base),
                                sup: None,
                                sub: None,
                                limits: Some(flag),
                            });
                        }
                        None => return Err(Error::Invalid(format!("\\{w} follows no operator"))),
                    }
                }
                Tok::Word(w)
                    if matches!(
                        w.as_str(),
                        "newcommand" | "renewcommand" | "def" | "providecommand"
                    ) =>
                {
                    let how = w.clone();
                    self.i += 1;
                    let (name, m) = self.definition(&how)?;
                    self.local.insert(name, m);
                }
                _ => {
                    if let Some(node) = self.atom()? {
                        out.push(node);
                    }
                }
            }
        }
    }

    fn scripts(&mut self, out: &mut Vec<Node>) -> Result<(), Error> {
        let mut primes = 0;
        while self.peek() == Some(&Tok::Char('\'')) {
            primes += 1;
            self.i += 1;
        }
        let attachable =
            matches!(out.last(), Some(n) if !matches!(n, Node::Space(_) | Node::Style(_)));
        let last = if attachable { out.pop() } else { None };
        let (base, mut sup, mut sub, limits) = match last {
            Some(Node::Scripts {
                base,
                sup,
                sub,
                limits,
            }) => (*base, sup, sub, limits),
            Some(n) => (n, None, None, None),
            None => (Node::Group(Vec::new()), None, None, None),
        };
        if primes > 0 {
            if sup.is_some() {
                return Err(Error::Invalid("a base has two superscripts".into()));
            }
            let c = match primes {
                1 => '′',
                2 => '″',
                3 => '‴',
                _ => '⁗',
            };
            let n = if primes > 4 { primes } else { 1 };
            sup = Some(
                (0..n)
                    .map(|_| Node::Sym {
                        text: c.to_string(),
                        class: None,
                    })
                    .collect(),
            );
            if self.peek() == Some(&Tok::Sup) {
                self.i += 1;
                let more = self.arg()?;
                sup.as_mut().expect("primes").extend(more);
            }
        } else {
            let tok = self.next().map(|t| t.tok);
            let arg = self.arg()?;
            match tok {
                Some(Tok::Sup) => {
                    if sup.is_some() {
                        return Err(Error::Invalid("a base has two superscripts".into()));
                    }
                    sup = Some(arg);
                }
                _ => {
                    if sub.is_some() {
                        return Err(Error::Invalid("a base has two subscripts".into()));
                    }
                    sub = Some(arg);
                }
            }
        }
        out.push(Node::Scripts {
            base: Box::new(base),
            sup,
            sub,
            limits,
        });
        Ok(())
    }

    fn arg(&mut self) -> Result<Vec<Node>, Error> {
        loop {
            self.skip_spaces();
            match self.peek() {
                Some(Tok::Open) => {
                    self.i += 1;
                    return Ok(self.list(Stop::Group)?.0);
                }
                Some(Tok::Word(w)) => {
                    if let Some(m) = self.macro_of(w) {
                        let at = self.at();
                        self.i += 1;
                        self.expand(&m, at)?;
                        continue;
                    }
                    return Ok(self.atom()?.into_iter().collect());
                }
                None | Some(Tok::Close | Tok::Sup | Tok::Sub | Tok::Amp) => {
                    return Err(Error::Invalid(
                        "a command or script is missing its argument".into(),
                    ))
                }
                Some(_) => return Ok(self.atom()?.into_iter().collect()),
            }
        }
    }

    fn with_look<T>(
        &mut self,
        look: Look,
        f: impl FnOnce(&mut Self) -> Result<T, Error>,
    ) -> Result<T, Error> {
        let saved = self.look;
        self.look = look;
        let r = f(self);
        self.look = saved;
        r
    }

    fn sym(&self, c: char, class: Option<Class>) -> Node {
        Node::Sym {
            text: styled(c, self.look).to_string(),
            class,
        }
    }

    fn delimiter(&mut self) -> Result<Option<(char, Option<Class>)>, Error> {
        self.skip_spaces();
        let at = self.at();
        let Some(t) = self.next() else {
            return Err(Error::Invalid("a delimiter is missing".into()));
        };
        Ok(match t.tok {
            Tok::Char('.') => None,
            Tok::Char('<') => Some(('⟨', None)),
            Tok::Char('>') => Some(('⟩', None)),
            Tok::Char(c) => Some((c, None)),
            Tok::Sym('{') => Some(('{', None)),
            Tok::Sym('}') => Some(('}', None)),
            Tok::Sym('|') => Some(('‖', None)),
            Tok::Word(w) => match symbols::symbol(&w) {
                Some(d) => Some(d),
                None => return Err(self.unknown(&w, at)),
            },
            _ => {
                return Err(Error::Invalid(
                    "a delimiter is a character or a symbol".into(),
                ))
            }
        })
    }

    fn atom(&mut self) -> Result<Option<Node>, Error> {
        let Some(t) = self.next() else {
            return Ok(None);
        };
        Ok(Some(match t.tok {
            Tok::Char(c)
                if c.is_ascii_digit()
                    || c == '.'
                        && self
                            .peek()
                            .is_some_and(|t| matches!(t, Tok::Char(d) if d.is_ascii_digit())) =>
            {
                let mut s = String::from(c);
                let mut dot = c == '.';
                while let Some(Tok::Char(d)) = self.peek() {
                    let d = *d;
                    let next_digit = matches!(self.toks.get(self.i + 1).map(|t| &t.tok), Some(Tok::Char(e)) if e.is_ascii_digit());
                    if d.is_ascii_digit() || (d == '.' && !dot && next_digit) {
                        dot |= d == '.';
                        s.push(d);
                        self.i += 1;
                    } else {
                        break;
                    }
                }
                Node::Number(s.chars().map(|c| styled(c, self.look)).collect())
            }
            Tok::Char('-') => self.sym('−', None),
            Tok::Char('*') => self.sym('∗', None),
            Tok::Char('~') => Node::Space(1.0 / 3.0),
            Tok::Char(c) => self.sym(c, None),
            Tok::Open => Node::Group(self.list(Stop::Group)?.0),
            Tok::Param(_) => return Err(Error::Invalid("a # stands only in a macro".into())),
            Tok::Sym(c) => match symbols::space(&c.to_string()) {
                Some(em) => Node::Space(em),
                None => match c {
                    '{' => self.sym('{', None),
                    '}' => self.sym('}', None),
                    '|' => self.sym('‖', None),
                    '%' | '$' | '#' | '&' | '_' => self.sym(c, None),
                    c => return Err(self.unknown(&c.to_string(), t.at)),
                },
            },
            Tok::Word(w) => return self.command(&w, t.at),
            Tok::Close | Tok::Sup | Tok::Sub | Tok::Amp | Tok::Space => return Ok(None),
        }))
    }

    fn command(&mut self, w: &str, at: (usize, usize)) -> Result<Option<Node>, Error> {
        if let Some(m) = self.macro_of(w) {
            self.expand(&m, at)?;
            return Ok(None);
        }
        if let Some((c, class)) = symbols::symbol(w) {
            return Ok(Some(self.sym(c, class)));
        }
        if let Some((text, limits)) = symbols::operator(w) {
            return Ok(Some(Node::Op {
                text: text.into(),
                limits,
            }));
        }
        if let Some(em) = symbols::space(w) {
            return Ok(Some(Node::Space(em)));
        }
        if let Some((accent, above)) = symbols::accent(w) {
            let base = self.arg()?;
            return Ok(Some(Node::Accent {
                base,
                accent,
                above,
            }));
        }
        if let Some(look) = symbols::look(w, self.look) {
            let nodes = self.with_look(look, |p| p.arg())?;
            return Ok(Some(Node::Group(nodes)));
        }
        if let Some((em, class)) = symbols::delimiter_size(w) {
            return Ok(Some(match self.delimiter()? {
                Some((c, own)) => Node::Big {
                    c,
                    em,
                    class: class.or(own),
                },
                None => Node::Space(0.0),
            }));
        }
        if let Some(class) = symbols::class_command(w) {
            let body = self.arg()?;
            return Ok(Some(Node::Class(class, body)));
        }
        Ok(Some(match w {
            "frac" | "dfrac" | "tfrac" | "cfrac" | "binom" | "dbinom" | "tbinom" => {
                let num = self.arg()?;
                let den = self.arg()?;
                Node::Frac {
                    num,
                    den,
                    binom: w.ends_with("binom"),
                    size: match w.as_bytes()[0] {
                        b'd' | b'c' => Some(Size::Display),
                        b't' => Some(Size::Text),
                        _ => None,
                    },
                }
            }
            "sqrt" => {
                self.skip_spaces();
                let index = if self.peek() == Some(&Tok::Char('[')) {
                    self.i += 1;
                    Some(self.list(Stop::Bracket)?.0)
                } else {
                    None
                };
                let body = self.arg()?;
                Node::Sqrt { index, body }
            }
            "overline" | "underline" => Node::Line {
                base: self.arg()?,
                above: w == "overline",
            },
            "overset" | "underset" | "stackrel" => {
                let script = self.arg()?;
                let base = self.arg()?;
                let base = Box::new(Node::Class(Class::Relation, base));
                let (sup, sub) = if w == "underset" {
                    (None, Some(script))
                } else {
                    (Some(script), None)
                };
                let base = if w == "stackrel" {
                    base
                } else {
                    match *base {
                        Node::Class(_, b) => Box::new(Node::Group(b)),
                        b => Box::new(b),
                    }
                };
                Node::Scripts {
                    base,
                    sup,
                    sub,
                    limits: Some(true),
                }
            }
            "text" | "textrm" | "textnormal" | "textup" | "mbox" | "hbox" | "textit" | "textbf"
            | "textsf" | "texttt" | "mathnormal" => {
                let text = self.raw_text()?;
                Node::Text(text)
            }
            "operatorname" => {
                self.skip_spaces();
                let limits = if self.peek() == Some(&Tok::Char('*')) {
                    self.i += 1;
                    true
                } else {
                    false
                };
                let text = self.raw_text()?;
                Node::Op {
                    text: text.split_whitespace().collect(),
                    limits,
                }
            }
            "left" => {
                let open = self.delimiter()?;
                let (body, ended) = self.list(Stop::Right)?;
                let Ended::Right(close) = ended else {
                    return Err(Error::Invalid("a \\left has no \\right".into()));
                };
                Node::Fenced { open, close, body }
            }
            "middle" => match self.delimiter()? {
                Some((c, _)) => Node::Mid(c),
                None => Node::Space(0.0),
            },
            "displaystyle" => Node::Style(Size::Display),
            "textstyle" => Node::Style(Size::Text),
            "scriptstyle" => Node::Style(Size::Script),
            "scriptscriptstyle" => Node::Style(Size::ScriptScript),
            "begin" => return self.environment(at).map(Some),
            "value" => {
                let name = self.name_arg()?;
                let Some(v) = (self.values)(&name) else {
                    return Err(Error::Invalid(format!("\\value{{{name}}} names no value")));
                };
                let text = format!("{:.2}", v.abs());
                let number = Node::Value(text);
                if v < 0.0 && format!("{v:.2}").starts_with('-') {
                    Node::Group(vec![self.sym('−', None), number])
                } else {
                    number
                }
            }
            "not" => {
                self.skip_spaces();
                let next = self.next().map(|t| t.tok);
                let c = match next {
                    Some(Tok::Char('=')) => '≠',
                    Some(Tok::Char('<')) => '≮',
                    Some(Tok::Char('>')) => '≯',
                    Some(Tok::Word(n)) => match n.as_str() {
                        "in" => '∉',
                        "ni" => '∌',
                        "equiv" => '≢',
                        "subset" => '⊄',
                        "supset" => '⊅',
                        "subseteq" => '⊈',
                        "supseteq" => '⊉',
                        "sim" => '≁',
                        "cong" => '≇',
                        "approx" => '≉',
                        "leq" | "le" => '≰',
                        "geq" | "ge" => '≱',
                        "exists" => '∄',
                        _ => {
                            return Err(Error::Invalid(format!("\\not\\{n} has no negated symbol")))
                        }
                    },
                    _ => return Err(Error::Invalid("\\not negates a relation".into())),
                };
                self.sym(c, None)
            }
            _ => return Err(self.unknown(w, at)),
        }))
    }

    fn rows(&mut self, name: &str) -> Result<Vec<Vec<Vec<Node>>>, Error> {
        let mut rows = Vec::new();
        let mut row = Vec::new();
        loop {
            let (cell, ended) = self.list(Stop::Cell)?;
            row.push(cell);
            match ended {
                Ended::Amp => {}
                Ended::Row => rows.push(std::mem::take(&mut row)),
                Ended::End(n) if n == name => {
                    if !(row.len() == 1 && row[0].is_empty()) {
                        rows.push(row);
                    }
                    return Ok(rows);
                }
                Ended::End(n) => {
                    return Err(Error::Invalid(format!(
                        "\\begin{{{name}}} is closed by \\end{{{n}}}"
                    )))
                }
                Ended::Done => {
                    return Err(Error::Invalid(format!(
                        "\\begin{{{name}}} has no \\end{{{name}}}"
                    )))
                }
                Ended::Right(_) => unreachable!(),
            }
        }
    }

    fn environment(&mut self, at: (usize, usize)) -> Result<Node, Error> {
        let name = self.name_arg()?;
        let end = self
            .toks
            .get(self.i.saturating_sub(1))
            .map_or(at.1, |t| t.at.1);
        let delims = match name.as_str() {
            "matrix" | "smallmatrix" => Some((None, None)),
            "pmatrix" => Some((Some('('), Some(')'))),
            "bmatrix" => Some((Some('['), Some(']'))),
            "Bmatrix" => Some((Some('{'), Some('}'))),
            "vmatrix" => Some((Some('|'), Some('|'))),
            "Vmatrix" => Some((Some('‖'), Some('‖'))),
            "array" => {
                self.raw_group()?;
                Some((None, None))
            }
            _ => None,
        };
        if let Some((open, close)) = delims {
            let rows = self.rows(&name)?;
            let width = rows.iter().map(Vec::len).max().unwrap_or(0);
            let rows = rows
                .into_iter()
                .map(|mut r| {
                    r.resize_with(width, Vec::new);
                    r
                })
                .collect();
            return Ok(Node::Matrix { rows, open, close });
        }
        match name.as_str() {
            "cases" => Ok(Node::Cases {
                rows: self.rows(&name)?,
            }),
            "aligned" | "align" | "align*" | "split" | "gathered" | "gather" | "gather*"
            | "alignedat" => {
                if name == "alignedat" {
                    self.raw_group()?;
                }
                Ok(Node::Aligned {
                    rows: self.rows(&name)?,
                })
            }
            _ => Err(Error::Unknown {
                command: format!("\\begin{{{name}}}"),
                at: (at.0, end),
            }),
        }
    }
}
