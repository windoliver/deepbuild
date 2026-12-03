use memchr::memmem;
use oxc_allocator::Allocator;
use oxc_ast::ast::{
    Argument, ArrowFunctionBody, CallExpression, ChainElement, Expression, ObjectExpression,
    ObjectPropertyKind, PropertyKey, Statement,
};
use oxc_parser::{ParseOptions, Parser};
use oxc_span::{GetSpan, SourceType, Span};

const TESTS: [&str; 3] = ["test", "it", "fit"];
const SUITES: [&str; 3] = ["describe", "suite", "fdescribe"];
const UNSURE: [&str; 7] = ["skip", "todo", "skipIf", "runIf", "each", "for", "()"];
const SKIPPING: [&str; 4] = ["skip", "todo", "skipIf", "runIf"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    pub names: Vec<Vec<u16>>,
    pub line: u32,
    pub tagged: bool,
}

#[derive(Default)]
pub struct Lister {
    allocator: Allocator,
}

impl Lister {
    pub fn list(
        &mut self,
        file: &str,
        source: &str,
        node: bool,
        focus: Option<bool>,
    ) -> Vec<Listed> {
        self.allocator.reset();
        let program = parse(&self.allocator, file, source);
        let mut listing = Listing {
            source,
            node,
            marks: calls(source, if node { &["skip", "todo"] } else { &["skip"] }),
            listed: Vec::new(),
            lines: Lines::default(),
        };
        listing.walk(
            &program,
            &[],
            memmem::find(source.as_bytes(), b"@module-tag").is_some(),
            false,
        );
        let focusing =
            focus.unwrap_or_else(|| dot_only(source) || called(source, &["fit", "fdescribe"]));
        listing
            .listed
            .into_iter()
            .filter(|(_, focused)| !focusing || *focused)
            .map(|(listed, _)| listed)
            .collect()
    }

    pub fn focuses_tests(&mut self, file: &str, source: &str) -> bool {
        self.allocator.reset();
        focuses_in(&parse(&self.allocator, file, source))
    }
}

fn parse<'a>(
    allocator: &'a Allocator,
    file: &str,
    source: &'a str,
) -> oxc_allocator::Vec<'a, Statement<'a>> {
    let extension = std::path::Path::new(file)
        .extension()
        .and_then(|e| e.to_str());
    let source_type = match extension {
        Some("js" | "mjs" | "cjs" | "jsx") => SourceType::unambiguous().with_jsx(true),
        Some("tsx") => SourceType::tsx(),
        _ => SourceType::ts(),
    };
    let options = ParseOptions {
        allow_return_outside_function: true,
        enable_ident_hashes: false,
        ..ParseOptions::default()
    };
    Parser::new(allocator, source, source_type)
        .with_options(options)
        .parse()
        .program
        .body
}

struct Listing<'s> {
    source: &'s str,
    node: bool,
    marks: Vec<(u32, u32)>,
    listed: Vec<(Listed, bool)>,
    lines: Lines,
}

struct Call<'b, 'a> {
    call: &'b CallExpression<'a>,
    words: Vec<&'b str>,
}

impl Listing<'_> {
    fn walk(
        &mut self,
        statements: &[Statement<'_>],
        suites: &[Vec<u16>],
        tagged: bool,
        focused: bool,
    ) {
        let calls: Vec<Call> = statements
            .iter()
            .filter_map(|s| {
                let call = statement_call(s)?;
                Some(Call {
                    call,
                    words: chain(&call.callee)?,
                })
            })
            .collect();
        let narrowed = self.node && calls.iter().any(|c| self.focuses(c));
        for c in &calls {
            if c.words[1..].iter().any(|w| UNSURE.contains(w)) {
                continue;
            }
            let Some(name) = c.call.arguments.first().and_then(literal_text) else {
                continue;
            };
            let options = self.options_of(c.call);
            if options.iter().any(|o| SKIPPING.contains(o)) {
                continue;
            }
            let is_focused = (focused && !narrowed) || self.focuses(c);
            let Some(body) = last_function(c.call) else {
                continue;
            };
            let mut names = suites.to_vec();
            names.push(name);
            let is_tagged = tagged || options.contains(&"tags");
            if SUITES.contains(&c.words[0]) {
                if let Some(statements) = body.statements {
                    self.walk(statements, &names, is_tagged, is_focused);
                }
            } else if TESTS.contains(&c.words[0]) && !self.marked(body.span) {
                let line = self.lines.line_of(self.source, c.call.span.start);
                self.listed.push((
                    Listed {
                        names,
                        line,
                        tagged: is_tagged,
                    },
                    is_focused,
                ));
            }
        }
    }

    fn options_of<'b>(&self, call: &'b CallExpression<'_>) -> Vec<&'b str>
    where
        Self: 'b,
    {
        let Some(object) = first_object(call) else {
            return Vec::new();
        };
        object
            .properties
            .iter()
            .map(|p| {
                let key = match p {
                    ObjectPropertyKind::ObjectProperty(p) => &p.key,
                    ObjectPropertyKind::MethodProperty(p) => &p.key,
                    ObjectPropertyKind::SpreadProperty(_) => return "",
                };
                if key.is_expression() {
                    ""
                } else {
                    key.span().source_text(self.source)
                }
            })
            .collect()
    }

    fn marked(&self, body: Span) -> bool {
        let from = self.marks.partition_point(|&(at, _)| at < body.start);
        self.marks[from..]
            .iter()
            .take_while(|&&(at, _)| at < body.end)
            .any(|&(_, paren)| paren < body.end)
    }

    fn focuses(&self, c: &Call<'_, '_>) -> bool {
        c.words.contains(&"only")
            || self.options_of(c.call).contains(&"only")
            || c.words[0] == "fit"
            || c.words[0] == "fdescribe"
    }
}

fn focuses_in(statements: &[Statement<'_>]) -> bool {
    statements.iter().any(|s| {
        let Some(call) = statement_call(s) else {
            return false;
        };
        let (Some(words), Some(body)) = (chain(&call.callee), last_function(call)) else {
            return false;
        };
        if words[1..].contains(&"only") || call.arguments.iter().any(only_true) {
            return true;
        }
        SUITES.contains(&words[0]) && body.statements.is_some_and(focuses_in)
    })
}

fn only_true(argument: &Argument<'_>) -> bool {
    let Argument::ObjectExpression(object) = argument else {
        return false;
    };
    object.properties.iter().any(|p| {
        let ObjectPropertyKind::ObjectProperty(p) = p else {
            return false;
        };
        !p.shorthand
            && matches!(&p.key, PropertyKey::StaticIdentifier(id) if id.name == "only")
            && matches!(&p.value, Expression::BooleanLiteral(b) if b.value)
    })
}

fn statement_call<'b, 'a>(statement: &'b Statement<'a>) -> Option<&'b CallExpression<'a>> {
    let Statement::ExpressionStatement(s) = statement else {
        return None;
    };
    match &s.expression {
        Expression::CallExpression(call) => Some(call),
        Expression::ChainExpression(chained) => match &chained.expression {
            ChainElement::CallExpression(call) => Some(call),
            _ => None,
        },
        _ => None,
    }
}

fn chain<'b>(e: &'b Expression<'_>) -> Option<Vec<&'b str>> {
    let (inner, word) = match e {
        Expression::Identifier(id) => return Some(vec![id.name.as_str()]),
        Expression::StaticMemberExpression(m) => (&m.object, m.property.name.as_str()),
        Expression::PrivateFieldExpression(m) => (&m.object, "#"),
        Expression::CallExpression(call) => (&call.callee, "()"),
        _ => return None,
    };
    let mut words = chain(inner)?;
    words.push(word);
    Some(words)
}

fn literal_text(argument: &Argument<'_>) -> Option<Vec<u16>> {
    let text = match argument {
        Argument::StringLiteral(s) => s.value,
        Argument::TemplateLiteral(t) if t.expressions.is_empty() && t.quasis.len() == 1 => {
            let value = &t.quasis[0].value;
            value.cooked.unwrap_or_else(|| value.raw.as_str().into())
        }
        _ => return None,
    };
    Some(text.encode_utf16().collect())
}

fn first_object<'b, 'a>(call: &'b CallExpression<'a>) -> Option<&'b ObjectExpression<'a>> {
    call.arguments.iter().find_map(|a| match a {
        Argument::ObjectExpression(o) => Some(&**o),
        _ => None,
    })
}

struct Body<'b, 'a> {
    statements: Option<&'b [Statement<'a>]>,
    span: Span,
}

fn last_function<'b, 'a>(call: &'b CallExpression<'a>) -> Option<Body<'b, 'a>> {
    call.arguments.iter().rev().find_map(|a| match a {
        Argument::ArrowFunctionExpression(f) => Some(match &f.body {
            ArrowFunctionBody::FunctionBody(body) => Body {
                statements: Some(&body.statements),
                span: body.span,
            },
            expression => Body {
                statements: None,
                span: expression.span(),
            },
        }),
        Argument::FunctionExpression(f) => f.body.as_ref().map(|body| Body {
            statements: Some(&body.statements),
            span: body.span,
        }),
        _ => None,
    })
}

#[derive(Default)]
struct Lines {
    offset: usize,
    line: u32,
}

impl Lines {
    fn line_of(&mut self, source: &str, at: u32) -> u32 {
        let at = at as usize;
        if at < self.offset {
            *self = Lines::default();
        }
        let bytes = source.as_bytes();
        for i in memchr::memchr3_iter(b'\n', b'\r', 0xE2, &bytes[self.offset..at]) {
            let i = self.offset + i;
            self.line += match bytes[i] {
                b'\n' => 1,
                b'\r' => u32::from(bytes.get(i + 1) != Some(&b'\n')),
                0xE2 => u32::from(
                    bytes.get(i + 1) == Some(&0x80)
                        && matches!(bytes.get(i + 2), Some(0xA8 | 0xA9)),
                ),
                _ => 0,
            };
        }
        self.offset = at;
        self.line + 1
    }
}

fn word_byte(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_'
}

fn js_space(c: char) -> bool {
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

fn word_starts<'t>(text: &'t str, word: &'t str) -> impl Iterator<Item = usize> + 't {
    memmem::find_iter(text.as_bytes(), word)
        .filter(move |&at| at == 0 || !word_byte(text.as_bytes()[at - 1]))
}

fn paren_after(text: &str, at: usize) -> Option<usize> {
    let rest = text[at..].trim_start_matches(js_space);
    rest.starts_with('(').then(|| text.len() - rest.len())
}

fn calls(text: &str, words: &[&str]) -> Vec<(u32, u32)> {
    let mut found: Vec<(u32, u32)> = words
        .iter()
        .flat_map(|word| {
            word_starts(text, word)
                .filter_map(|at| Some((at as u32, paren_after(text, at + word.len())? as u32)))
        })
        .collect();
    found.sort_unstable();
    found
}

fn called(text: &str, words: &[&str]) -> bool {
    words
        .iter()
        .any(|word| word_starts(text, word).any(|at| paren_after(text, at + word.len()).is_some()))
}

fn dot_only(source: &str) -> bool {
    memmem::find_iter(source.as_bytes(), ".only")
        .any(|at| source.as_bytes().get(at + 5).is_none_or(|&b| !word_byte(b)))
}
