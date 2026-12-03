use oxc_allocator::Allocator;
use oxc_ast::ast::{
    Argument, ArrowFunctionBody, CallExpression, ChainElement, Expression, ObjectPropertyKind,
    PropertyKey, Statement,
};
use oxc_parser::{ParseOptions, Parser};
use oxc_span::{GetSpan, SourceType, Span};

mod text;

pub use text::push_json;

const TESTS: [&str; 3] = ["test", "it", "fit"];
const SUITES: [&str; 3] = ["describe", "suite", "fdescribe"];
const UNSURE: [&str; 7] = ["skip", "todo", "skipIf", "runIf", "each", "for", "()"];
const SKIPPING: [&str; 4] = ["skip", "todo", "skipIf", "runIf"];

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Listed {
    pub test: String,
    pub line: u32,
    pub tagged: bool,
    pub names: Option<Vec<String>>,
}

#[derive(Debug, Clone, Copy, Default)]
pub struct How {
    pub node: bool,
    pub focus: Option<bool>,
}

#[derive(Default)]
pub struct Lister {
    allocator: Allocator,
}

struct Call<'a> {
    call: &'a CallExpression<'a>,
    words: Vec<&'a str>,
}

struct Body<'a> {
    span: Span,
    statements: Option<&'a [Statement<'a>]>,
}

struct Walk<'s, 'j> {
    source: &'s str,
    joiner: &'j str,
    how: How,
    lines: text::Lines<'s>,
    listed: Vec<(Listed, bool)>,
}

fn source_type(file: &str) -> SourceType {
    match file.rsplit_once('.').map_or("", |(_, ext)| ext) {
        "js" | "mjs" | "cjs" | "jsx" => SourceType::unambiguous().with_jsx(true),
        "tsx" => SourceType::tsx(),
        _ => SourceType::ts(),
    }
}

fn chain<'a>(e: &'a Expression<'a>, words: &mut Vec<&'a str>) -> bool {
    let last = match e {
        Expression::Identifier(id) => {
            words.push(id.name.as_str());
            return true;
        }
        Expression::StaticMemberExpression(m) => {
            chain(&m.object, words).then_some(m.property.name.as_str())
        }
        Expression::PrivateFieldExpression(m) => chain(&m.object, words).then_some("#"),
        Expression::CallExpression(c) => chain(&c.callee, words).then_some("()"),
        _ => None,
    };
    last.map(|word| words.push(word)).is_some()
}

fn calls<'a>(statements: &'a [Statement<'a>]) -> Vec<Call<'a>> {
    statements
        .iter()
        .filter_map(|s| {
            let Statement::ExpressionStatement(s) = s else {
                return None;
            };
            let call = match &s.expression {
                Expression::CallExpression(call) => call,
                Expression::ChainExpression(c) => match &c.expression {
                    ChainElement::CallExpression(call) => call,
                    _ => return None,
                },
                _ => return None,
            };
            let mut words = Vec::new();
            chain(&call.callee, &mut words).then_some(Call { call, words })
        })
        .collect()
}

fn name_of(call: &CallExpression) -> Option<String> {
    match call.arguments.first()? {
        Argument::StringLiteral(s) => Some(text_of(s.value.as_str(), || s.value.encode_utf16())),
        Argument::TemplateLiteral(t) if t.expressions.is_empty() => {
            let value = &t.quasis.first()?.value;
            Some(match value.cooked {
                Some(cooked) => text_of(cooked.as_str(), || cooked.encode_utf16()),
                None => value.raw.as_str().to_string(),
            })
        }
        _ => None,
    }
}

fn text_of<I: Iterator<Item = u16>>(utf8: Option<&str>, units: impl FnOnce() -> I) -> String {
    utf8.map_or_else(
        || {
            char::decode_utf16(units())
                .map(|c| c.unwrap_or('\u{fffd}'))
                .collect()
        },
        str::to_string,
    )
}

fn body_of<'a>(call: &'a CallExpression<'a>) -> Option<Body<'a>> {
    call.arguments.iter().rev().find_map(|a| match a {
        Argument::ArrowFunctionExpression(f) => Some(match &f.body {
            ArrowFunctionBody::FunctionBody(b) => Some(Body {
                span: b.span,
                statements: Some(&b.statements),
            }),
            expression => Some(Body {
                span: expression.span(),
                statements: None,
            }),
        }),
        Argument::FunctionExpression(f) => Some(f.body.as_ref().map(|b| Body {
            span: b.span,
            statements: Some(&b.statements),
        })),
        _ => None,
    })?
}

fn key_text<'s>(source: &'s str, key: &PropertyKey) -> Option<&'s str> {
    (!key.is_expression()).then(|| key.span().source_text(source))
}

fn options_of<'s>(source: &'s str, call: &CallExpression) -> Vec<Option<&'s str>> {
    call.arguments
        .iter()
        .find_map(|a| match a {
            Argument::ObjectExpression(o) => Some(&o.properties),
            _ => None,
        })
        .map_or_else(Vec::new, |properties| {
            properties
                .iter()
                .map(|p| match p {
                    ObjectPropertyKind::ObjectProperty(p) => key_text(source, &p.key),
                    ObjectPropertyKind::MethodProperty(p) => key_text(source, &p.key),
                    ObjectPropertyKind::SpreadProperty(_) => None,
                })
                .collect()
        })
}

fn has(options: &[Option<&str>], words: &[&str]) -> bool {
    options.iter().flatten().any(|o| words.contains(o))
}

fn focuses(source: &str, c: &Call) -> bool {
    c.words.contains(&"only")
        || has(&options_of(source, c.call), &["only"])
        || c.words[0] == "fit"
        || c.words[0] == "fdescribe"
}

fn sets_only(call: &CallExpression) -> bool {
    call.arguments.iter().any(|a| {
        let Argument::ObjectExpression(o) = a else {
            return false;
        };
        o.properties.iter().any(|p| {
            let ObjectPropertyKind::ObjectProperty(p) = p else {
                return false;
            };
            let only = matches!(&p.key, PropertyKey::StaticIdentifier(id) if id.name == "only");
            !p.shorthand && only && matches!(&p.value, Expression::BooleanLiteral(b) if b.value)
        })
    })
}

fn focused_in<'a>(statements: &'a [Statement<'a>]) -> bool {
    calls(statements).iter().any(|c| {
        let Some(body) = body_of(c.call) else {
            return false;
        };
        if c.words[1..].contains(&"only") || sets_only(c.call) {
            return true;
        }
        SUITES.contains(&c.words[0]) && body.statements.is_some_and(focused_in)
    })
}

impl Walk<'_, '_> {
    fn walk<'a>(
        &mut self,
        statements: &'a [Statement<'a>],
        suites: &[String],
        tagged: bool,
        focused: bool,
    ) {
        let calls = calls(statements);
        let narrowed = self.how.node && calls.iter().any(|c| focuses(self.source, c));
        for c in &calls {
            if c.words[1..].iter().any(|w| UNSURE.contains(w)) {
                continue;
            }
            let Some(name) = name_of(c.call) else {
                continue;
            };
            let options = options_of(self.source, c.call);
            if has(&options, &SKIPPING) {
                continue;
            }
            let is_focused = (focused && !narrowed) || focuses(self.source, c);
            let Some(body) = body_of(c.call) else {
                continue;
            };
            let mut names = suites.to_vec();
            names.push(name);
            let is_tagged = tagged || has(&options, &["tags"]);
            if SUITES.contains(&c.words[0]) {
                if let Some(inner) = body.statements {
                    self.walk(inner, &names, is_tagged, is_focused);
                }
            } else if TESTS.contains(&c.words[0])
                && !text::marks_test(body.span.source_text(self.source), self.how.node)
            {
                let line = self.lines.line_of(c.call.span.start as usize);
                let test = names.join(self.joiner);
                let listed = Listed {
                    test,
                    line,
                    tagged: is_tagged,
                    names: self.how.node.then_some(names),
                };
                self.listed.push((listed, is_focused));
            }
        }
    }
}

impl Lister {
    pub fn list(&mut self, source: &str, file: &str, joiner: &str, how: How) -> Vec<Listed> {
        self.allocator.reset();
        let options = ParseOptions {
            allow_return_outside_function: true,
            ..ParseOptions::default()
        };
        let parsed = Parser::new(&self.allocator, source, source_type(file))
            .with_options(options)
            .parse();
        let mut walk = Walk {
            source,
            joiner,
            how,
            lines: text::Lines::new(source),
            listed: Vec::new(),
        };
        walk.walk(
            &parsed.program.body,
            &[],
            source.contains("@module-tag"),
            false,
        );
        let focusing = how.focus.unwrap_or_else(|| text::focuses_any(source));
        walk.listed
            .into_iter()
            .filter(|(_, focused)| !focusing || *focused)
            .map(|(listed, _)| listed)
            .collect()
    }

    pub fn focuses(&mut self, source: &str, file: &str) -> bool {
        if !text::may_focus(source) {
            return false;
        }
        self.allocator.reset();
        let options = ParseOptions {
            allow_return_outside_function: true,
            ..ParseOptions::default()
        };
        let parsed = Parser::new(&self.allocator, source, source_type(file))
            .with_options(options)
            .parse();
        focused_in(&parsed.program.body)
    }
}
