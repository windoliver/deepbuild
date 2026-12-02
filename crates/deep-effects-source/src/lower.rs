use std::collections::{BTreeMap, BTreeSet, HashMap};

use naga::{
    BinaryOperator as B, Block, Expression as E, Function, Handle, Literal, LocalVariable,
    MathFunction as M, Module, RelationalFunction, SampleLevel, ScalarKind, Span, Statement as S,
    TypeInner, UnaryOperator as U,
};
use serde_json::{json, Map, Value};

use deep_canvas_effects::graph::Issue;

mod loops;

#[derive(Clone, Debug, PartialEq)]
pub enum Val {
    A(Value),
    Splat(Box<Val>, u8),
    Fields(Vec<Val>),
    In,
    Tex(String),
    Sampler,
    Buf(String),
    Void,
}

#[derive(Clone, Debug, PartialEq)]
enum Place {
    Local(Handle<LocalVariable>, Vec<u32>),
    Elem(String, Val),
    Out(Vec<u32>),
    Value(Val),
}

#[derive(Clone, Default)]
struct State {
    locals: BTreeMap<Handle<LocalVariable>, Val>,
    stop: Option<Value>,
    brk: Option<Value>,
    ret: Option<Val>,
    path: Vec<(Value, bool)>,
}

pub struct Lower<'a> {
    pub m: &'a Module,
    pub src: &'a str,
    pub own: usize,
    pub compute: bool,
    pub glsl: bool,
    pub inputs: Vec<String>,
    pub markers: BTreeMap<String, String>,
    pub maxima: BTreeMap<String, f64>,
    pub plants: deep_canvas_effects::source::Plants,
    pub bind: HashMap<Handle<naga::GlobalVariable>, Val>,
    pub steps: Vec<Map<String, Value>>,
    pub lines: BTreeMap<String, (u32, u32)>,
    pub issues: Vec<Issue>,
    n: usize,
    stack: Vec<Handle<Function>>,
    counts: Vec<usize>,
    loops: usize,
    color: Val,
    special: BTreeMap<String, Value>,
    starts: Vec<usize>,
}

struct Frame<'f> {
    f: &'f Function,
    args: Vec<Val>,
    memo: HashMap<Handle<E>, Val>,
    typ: naga::front::Typifier,
    at: (u32, u32),
}

pub fn source_issue(code: &'static str, at: (u32, u32), construct: &str, message: String) -> Issue {
    Issue {
        line: Some(at.0),
        column: Some(at.1),
        construct: Some(construct.to_string()),
        ..Issue::new(code, message)
    }
}

fn lit(l: &Literal) -> Value {
    match *l {
        Literal::F32(x) => float(format!("{x}").parse().unwrap_or(f64::from(x))),
        Literal::F64(x) | Literal::AbstractFloat(x) => float(x),
        Literal::U32(x) => json!(x),
        Literal::I32(x) => json!(x),
        Literal::U64(x) => json!(x),
        Literal::I64(x) | Literal::AbstractInt(x) => json!(x),
        Literal::Bool(b) => json!(b),
        _ => Value::Null,
    }
}

fn float(x: f64) -> Value {
    serde_json::Number::from_f64(x).map_or(Value::Null, Value::Number)
}

fn lanes(t: &TypeInner) -> Option<(ScalarKind, u8)> {
    match *t {
        TypeInner::Scalar(s) => Some((s.kind, 1)),
        TypeInner::Vector { size, scalar } => Some((scalar.kind, size as u8)),
        _ => None,
    }
}

fn kind_name(k: ScalarKind) -> &'static str {
    match k {
        ScalarKind::Sint => "i32",
        ScalarKind::Uint => "u32",
        ScalarKind::Bool => "bool",
        _ => "f32",
    }
}

fn ty_name(t: &TypeInner) -> String {
    match lanes(t) {
        Some((k, 1)) => kind_name(k).into(),
        Some((k, n)) => format!("vec{n}<{}>", kind_name(k)),
        None => match *t {
            TypeInner::Matrix { columns, .. } => {
                format!("mat{}x{}<f32>", columns as u8, columns as u8)
            }
            _ => "f32".into(),
        },
    }
}

const PICK: [&str; 4] = ["x", "y", "z", "w"];

impl<'a> Lower<'a> {
    pub fn new(m: &'a Module, src: &'a str, own: usize, compute: bool, glsl: bool) -> Lower<'a> {
        Lower {
            m,
            src,
            own,
            compute,
            glsl,
            inputs: Vec::new(),
            markers: BTreeMap::new(),
            maxima: BTreeMap::new(),
            plants: deep_canvas_effects::source::Plants::default(),
            bind: HashMap::new(),
            steps: vec![Map::new()],
            lines: BTreeMap::new(),
            issues: Vec::new(),
            n: 0,
            stack: Vec::new(),
            counts: Vec::new(),
            loops: 0,
            color: Val::A(json!([0.0, 0.0, 0.0, 0.0])),
            special: BTreeMap::new(),
            starts: std::iter::once(0)
                .chain(src.match_indices('\n').map(|(i, _)| i + 1))
                .collect(),
        }
    }

    pub fn glsl_out(&self) -> Val {
        self.color.clone()
    }

    pub fn output_arg(&mut self, v: &Val, at: (u32, u32)) -> Value {
        self.arg(at, v)
    }

    fn marker(&mut self, at: (u32, u32), name: &str) -> Value {
        if let Some(v) = self.special.get(name) {
            return v.clone();
        }
        let depth = self.steps.len();
        let held: Vec<Map<String, Value>> = self.steps.drain(1..depth).collect();
        let v = match name {
            "@t" => self.step(at, "t@1", Map::new()),
            "@coord" | "@pixel_f32" => {
                let p = Val::A(self.marker(at, "@pixel"));
                let mut a = Map::new();
                a.insert("x".into(), self.arg(at, &p));
                a.insert("to".into(), json!("vec2<f32>"));
                self.step(at, "convert@1", a)
            }
            n if PUBLIC_MEMBERS.contains(&&n[1..]) || n == "@screen_size" || n == "@pixel" => {
                self.step(at, &format!("{}@1", &n[1..]), Map::new())
            }
            _ => {
                let p = self.step(at, "pixel@1", Map::new());
                let mut a = Map::new();
                a.insert("x".into(), self.arg(at, &p));
                a.insert("to".into(), json!("vec2<f32>"));
                self.step(at, "convert@1", a)
            }
        };
        self.steps.extend(held);
        let v = match v {
            Val::A(x) => x,
            _ => Value::Null,
        };
        self.special.insert(name.to_string(), v.clone());
        v
    }

    fn at(&self, span: Span) -> Option<(u32, u32)> {
        let r = span.to_range()?;
        if r.start >= self.own {
            return None;
        }
        let line = self.starts.partition_point(|s| *s <= r.start);
        Some((line as u32, (r.start - self.starts[line - 1]) as u32 + 1))
    }

    fn text(&self, span: Span) -> &'a str {
        match span.to_range() {
            Some(r) if r.end <= self.src.len() => &self.src[r],
            _ => "",
        }
    }

    fn refuse(&mut self, at: (u32, u32), construct: &str, message: impl Into<String>) {
        self.issues.push(source_issue(
            "operator_source",
            at,
            construct,
            message.into(),
        ));
    }

    fn fresh(&mut self, short: &str) -> String {
        self.n += 1;
        if let Some(c) = self.counts.last_mut() {
            *c += 1;
        }
        let mark = if self.stack.len() > 1 { "__" } else { "_" };
        format!("s{}{mark}{short}", self.n)
    }

    fn step(&mut self, at: (u32, u32), op: &str, args: Map<String, Value>) -> Val {
        let short = op.split('@').next().unwrap_or(op);
        let id = self.fresh(short);
        let mut s = Map::new();
        s.insert("op".into(), json!(op));
        s.insert("args".into(), Value::Object(args));
        if let Some(top) = self.steps.last_mut() {
            top.insert(id.clone(), Value::Object(s));
        }
        self.lines.insert(id.clone(), at);
        Val::A(json!(id))
    }

    fn arg(&mut self, at: (u32, u32), v: &Val) -> Value {
        match v {
            Val::A(Value::String(s)) if s.starts_with('@') => self.marker(at, s),
            Val::A(x) => x.clone(),
            Val::Splat(x, n) => {
                let inner = self.arg(at, x);
                if inner.is_number() {
                    return Value::Array(vec![inner; *n as usize]);
                }
                let mut a = Map::new();
                for p in PICK.iter().take(*n as usize) {
                    a.insert((*p).into(), inner.clone());
                }
                match self.step(at, "compose@1", a) {
                    Val::A(x) => x,
                    _ => Value::Null,
                }
            }
            Val::Tex(n) | Val::Buf(n) => json!(n),
            _ => Value::Null,
        }
    }

    fn op(&mut self, at: (u32, u32), op: &str, ports: &[(&str, &Val)]) -> Val {
        let mut args = Map::new();
        for (p, v) in ports {
            let x = self.arg(at, v);
            args.insert((*p).into(), x);
        }
        self.step(at, op, args)
    }

    fn not(&mut self, at: (u32, u32), c: &Value) -> Value {
        match c {
            Value::Bool(b) => json!(!b),
            _ => match self.op(at, "not@1", &[("x", &Val::A(c.clone()))]) {
                Val::A(x) => x,
                _ => Value::Null,
            },
        }
    }

    fn and(&mut self, at: (u32, u32), a: Option<Value>, b: Value) -> Value {
        match (a, b) {
            (None, b) | (Some(Value::Bool(true)), b) => b,
            (Some(a), Value::Bool(true)) => a,
            (Some(a), b) => match self.op(at, "and@1", &[("a", &Val::A(a)), ("b", &Val::A(b))]) {
                Val::A(x) => x,
                _ => Value::Null,
            },
        }
    }

    fn select(&mut self, at: (u32, u32), f: &Val, t: &Val, cond: &Value) -> Val {
        if f == t {
            return f.clone();
        }
        match (f, t) {
            (Val::Fields(a), Val::Fields(b)) if a.len() == b.len() => Val::Fields(
                a.iter()
                    .zip(b)
                    .map(|(x, y)| self.select(at, x, y, cond))
                    .collect(),
            ),
            _ => self.op(
                at,
                "select@1",
                &[("f", f), ("t", t), ("cond", &Val::A(cond.clone()))],
            ),
        }
    }

    fn merge_flag(
        &mut self,
        at: (u32, u32),
        cond: &Value,
        t: Option<Value>,
        f: Option<Value>,
    ) -> Option<Value> {
        match (t, f) {
            (None, None) => None,
            (t, f) if t == f => t,
            (Some(Value::Bool(true)), None) => Some(cond.clone()),
            (None, Some(Value::Bool(true))) => Some(self.not(at, cond)),
            (t, f) => {
                let t = Val::A(t.unwrap_or(json!(false)));
                let f = Val::A(f.unwrap_or(json!(false)));
                match self.select(at, &f, &t, cond) {
                    Val::A(x) => Some(x),
                    _ => None,
                }
            }
        }
    }

    fn guard(&mut self, at: (u32, u32), st: &State) -> Option<Value> {
        let mut g: Option<Value> = None;
        for (c, pos) in st.path.clone() {
            let c = if pos { c } else { self.not(at, &c) };
            g = Some(self.and(at, g, c));
        }
        if let Some(s) = st.stop.clone() {
            let n = self.not(at, &s);
            g = Some(self.and(at, g, n));
        }
        g
    }

    fn type_of(&self, fr: &mut Frame, h: Handle<E>) -> TypeInner {
        let ctx =
            naga::proc::ResolveContext::with_locals(self.m, &fr.f.local_variables, &fr.f.arguments);
        if fr.typ.grow(h, &fr.f.expressions, &ctx).is_err() {
            return TypeInner::Scalar(naga::Scalar::F32);
        }
        fr.typ.get(h, &self.m.types).clone()
    }

    fn eat(&self, fr: &Frame, h: Handle<E>) -> (u32, u32) {
        self.at(fr.f.expressions.get_span(h)).unwrap_or(fr.at)
    }

    fn builtin_name(&self, fr: &Frame, h: Handle<E>) -> String {
        let t = self.text(fr.f.expressions.get_span(h));
        let name: String = t
            .chars()
            .take_while(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        if name.is_empty() {
            "builtin".into()
        } else {
            name
        }
    }

    fn global_expr(&mut self, h: Handle<E>) -> Val {
        match &self.m.global_expressions[h] {
            E::Literal(l) => Val::A(lit(l)),
            E::Compose { components, .. } => {
                let parts: Vec<Val> = components.iter().map(|c| self.global_expr(*c)).collect();
                let all: Option<Vec<Value>> = parts
                    .iter()
                    .map(|p| match p {
                        Val::A(x) if x.is_number() => Some(x.clone()),
                        _ => None,
                    })
                    .collect();
                match all {
                    Some(v) if (2..=4).contains(&v.len()) => Val::A(Value::Array(v)),
                    _ => Val::Void,
                }
            }
            E::Splat { size, value } => {
                let v = self.global_expr(*value);
                Val::Splat(Box::new(v), *size as u8)
            }
            E::Constant(c) => self.global_expr(self.m.constants[*c].init),
            E::ZeroValue(t) => zero(&self.m.types[*t].inner),
            _ => Val::Void,
        }
    }

    fn eval(&mut self, fr: &mut Frame, st: &mut State, h: Handle<E>) -> Val {
        if let Some(v) = fr.memo.get(&h) {
            return v.clone();
        }
        let at = self.eat(fr, h);
        let v = self.eval_new(fr, st, h, at);
        fr.memo.insert(h, v.clone());
        v
    }

    fn eval_new(&mut self, fr: &mut Frame, st: &mut State, h: Handle<E>, at: (u32, u32)) -> Val {
        let e = fr.f.expressions[h].clone();
        match e {
            E::Literal(l) => Val::A(lit(&l)),
            E::Constant(c) => self.global_expr(self.m.constants[c].init),
            E::Override(_) => {
                self.refuse(at, "override", "an override is the source's own: an operator's values come from its declared inputs");
                Val::Void
            }
            E::ZeroValue(t) => zero(&self.m.types[t].inner),
            E::FunctionArgument(k) => fr.args.get(k as usize).cloned().unwrap_or(Val::Void),
            E::GlobalVariable(g) => self.bind.get(&g).cloned().unwrap_or(Val::Void),
            E::LocalVariable(_) => Val::Void,
            E::Load { pointer } => match self.place(fr, st, pointer) {
                Some(p) => self.read(fr, st, &p, at),
                None => Val::Void,
            },
            E::CallResult(_) => fr.memo.get(&h).cloned().unwrap_or(Val::Void),
            E::Splat { size, value } => {
                let v = self.eval(fr, st, value);
                let written = self
                    .text(fr.f.expressions.get_span(h))
                    .trim_start()
                    .starts_with("vec");
                match written {
                    true => Val::Splat(Box::new(v), size as u8),
                    false => v,
                }
            }
            E::Compose { ty, components } => {
                let parts: Vec<Val> = components.iter().map(|c| self.eval(fr, st, *c)).collect();
                match &self.m.types[ty].inner {
                    TypeInner::Struct { .. } => Val::Fields(parts),
                    TypeInner::Vector { .. } => {
                        let nums: Option<Vec<Value>> = parts
                            .iter()
                            .map(|p| match p {
                                Val::A(x) if x.is_f64() => Some(x.clone()),
                                _ => None,
                            })
                            .collect();
                        if let Some(v) =
                            nums.filter(|v| v.len() == parts.len() && (2..=4).contains(&v.len()))
                        {
                            return Val::A(Value::Array(v));
                        }
                        let t = self.m.types[ty].inner.clone();
                        let ints: Option<Vec<Value>> = parts
                            .iter()
                            .map(|p| match p {
                                Val::A(x) if x.is_i64() || x.is_u64() || x.is_boolean() => {
                                    Some(x.clone())
                                }
                                _ => None,
                            })
                            .collect();
                        if let Some(v) = ints.filter(|v| v.len() == parts.len()) {
                            let mut a = Map::new();
                            a.insert("value".into(), Value::Array(v));
                            a.insert("type".into(), json!(ty_name(&t)));
                            return self.step(at, "const@1", a);
                        }
                        let mut a = Map::new();
                        for (p, v) in PICK.iter().zip(&parts) {
                            let x = self.arg(at, v);
                            a.insert((*p).into(), x);
                        }
                        self.step(at, "compose@1", a)
                    }
                    _ => {
                        self.refuse(
                            at,
                            "matrix constructor",
                            "a matrix or array constructor has no public step",
                        );
                        Val::Void
                    }
                }
            }
            E::AccessIndex { base, index } => {
                let b = self.eval(fr, st, base);
                match b {
                    Val::In => {
                        let ty = self.type_of(fr, base);
                        let name = member_name(self.m, &ty, index);
                        match name {
                            Some(n) if self.markers.contains_key(&n) => {
                                Val::A(json!(self.markers[&n].clone()))
                            }
                            Some(n) if self.inputs.contains(&n) => Val::A(json!(n)),
                            Some(n) if n == "pixel" => {
                                let px = TypeInner::Vector {
                                    size: naga::VectorSize::Bi,
                                    scalar: naga::Scalar::F32,
                                };
                                let float = member_ty(self.m, &ty, index).is_some_and(|t| t == px);
                                if float {
                                    Val::A(json!("@coord"))
                                } else {
                                    Val::A(json!("@pixel"))
                                }
                            }
                            Some(n) if PUBLIC_MEMBERS.contains(&n.as_str()) => {
                                Val::A(json!(format!("@{n}")))
                            }
                            Some(n) => {
                                self.refuse(
                                    at,
                                    &n,
                                    format!("{n} is not one of the operator's declared inputs"),
                                );
                                Val::Void
                            }
                            None => Val::Void,
                        }
                    }
                    Val::Fields(f) => f.get(index as usize).cloned().unwrap_or(Val::Void),
                    Val::Splat(x, _) => *x,
                    Val::A(Value::Array(a)) => {
                        Val::A(a.get(index as usize).cloned().unwrap_or(Value::Null))
                    }
                    Val::A(_) => {
                        let ty = self.type_of(fr, base);
                        match ty {
                            TypeInner::Vector { .. } => self.split(at, &b, &[index]),
                            _ => {
                                self.refuse(
                                    at,
                                    "index",
                                    "only a vector's lanes are indexed by a constant",
                                );
                                Val::Void
                            }
                        }
                    }
                    _ => Val::Void,
                }
            }
            E::Access { base, index } => {
                let b = self.eval(fr, st, base);
                let i = self.eval(fr, st, index);
                match b {
                    Val::A(_) => self.op(at, "index@1", &[("a", &b), ("i", &i)]),
                    _ => Val::Void,
                }
            }
            E::Swizzle {
                size,
                vector,
                pattern,
            } => {
                let v = self.eval(fr, st, vector);
                let lanes: Vec<u32> = pattern
                    .iter()
                    .take(size as usize)
                    .map(|c| *c as u32)
                    .collect();
                self.split(at, &v, &lanes)
            }
            E::Unary { op, expr } => {
                let x = self.eval(fr, st, expr);
                let name = match op {
                    U::Negate => "neg@1",
                    U::LogicalNot | U::BitwiseNot => "not@1",
                };
                self.op(at, name, &[("x", &x)])
            }
            E::Binary { op, left, right } => self.binary(fr, st, op, left, right, at),
            E::Select {
                condition,
                accept,
                reject,
            } => {
                let c = self.eval(fr, st, condition);
                let t = self.eval(fr, st, accept);
                let f = self.eval(fr, st, reject);
                self.op(at, "select@1", &[("f", &f), ("t", &t), ("cond", &c)])
            }
            E::Derivative { axis, expr, .. } => {
                let x = self.eval(fr, st, expr);
                let name = match axis {
                    naga::DerivativeAxis::X => "ddx@1",
                    naga::DerivativeAxis::Y => "ddy@1",
                    naga::DerivativeAxis::Width => "fwidth@1",
                };
                self.diverge(at, st, name);
                self.op(at, name, &[("x", &x)])
            }
            E::Relational { fun, argument } => {
                let x = self.eval(fr, st, argument);
                match fun {
                    RelationalFunction::All => self.op(at, "all@1", &[("x", &x)]),
                    RelationalFunction::Any => self.op(at, "any@1", &[("x", &x)]),
                    _ => {
                        let n = self.builtin_name(fr, h);
                        self.refuse(at, &n, format!("{n} has no public step"));
                        Val::Void
                    }
                }
            }
            E::Math {
                fun,
                arg,
                arg1,
                arg2,
                ..
            } => {
                let a = self.eval(fr, st, arg);
                let b = arg1.map(|x| self.eval(fr, st, x));
                let c = arg2.map(|x| self.eval(fr, st, x));
                self.math(fr, h, at, fun, a, b, c)
            }
            E::As {
                expr,
                kind,
                convert,
            } => {
                let x = self.eval(fr, st, expr);
                let from = self.type_of(fr, expr);
                let to = match lanes(&from) {
                    Some((_, 1)) | None => kind_name(kind).to_string(),
                    Some((_, n)) => format!("vec{n}<{}>", kind_name(kind)),
                };
                let name = if convert.is_some() {
                    "convert@1"
                } else {
                    "bitcast@1"
                };
                let mut args = Map::new();
                args.insert("x".into(), self.arg(at, &x));
                args.insert("to".into(), json!(to));
                self.step(at, name, args)
            }
            E::ImageSample {
                image,
                sampler,
                gather,
                coordinate,
                array_index,
                offset,
                level,
                depth_ref,
                ..
            } => {
                let t = self.eval(fr, st, image);
                let _ = self.eval(fr, st, sampler);
                let uv = self.eval(fr, st, coordinate);
                if gather.is_some()
                    || array_index.is_some()
                    || offset.is_some()
                    || depth_ref.is_some()
                {
                    let n = self.builtin_name(fr, h);
                    self.refuse(at, &n, format!("{n} has no public step"));
                    return Val::Void;
                }
                match level {
                    SampleLevel::Auto => {
                        self.diverge(at, st, "sample@1");
                        self.op(at, "sample@1", &[("tex", &t), ("uv", &uv)])
                    }
                    SampleLevel::Zero => self.op(
                        at,
                        "sample@1",
                        &[("tex", &t), ("uv", &uv), ("lod", &Val::A(json!(0.0)))],
                    ),
                    SampleLevel::Exact(l) => {
                        let l = self.eval(fr, st, l);
                        self.op(at, "sample@1", &[("tex", &t), ("uv", &uv), ("lod", &l)])
                    }
                    SampleLevel::Gradient { x, y } => {
                        let dx = self.eval(fr, st, x);
                        let dy = self.eval(fr, st, y);
                        self.op(
                            at,
                            "sample_grad@1",
                            &[("tex", &t), ("uv", &uv), ("dx", &dx), ("dy", &dy)],
                        )
                    }
                    SampleLevel::Bias(_) => {
                        let n = self.builtin_name(fr, h);
                        self.refuse(at, &n, format!("{n} has no public step"));
                        Val::Void
                    }
                }
            }
            E::ImageLoad {
                image,
                coordinate,
                array_index,
                sample,
                ..
            } => {
                let t = self.eval(fr, st, image);
                let c = self.eval(fr, st, coordinate);
                if array_index.is_some() || sample.is_some() {
                    let n = self.builtin_name(fr, h);
                    self.refuse(at, &n, format!("{n} has no public step"));
                    return Val::Void;
                }
                self.op(at, "load@1", &[("tex", &t), ("ixy", &c)])
            }
            E::ImageQuery { image, query } => {
                let t = self.eval(fr, st, image);
                match query {
                    naga::ImageQuery::Size { level: None } => self.op(at, "size@1", &[("tex", &t)]),
                    _ => {
                        let n = self.builtin_name(fr, h);
                        self.refuse(at, &n, format!("{n} has no public step"));
                        Val::Void
                    }
                }
            }
            E::AtomicResult { .. } => Val::Void,
            _ => {
                let n = self.builtin_name(fr, h);
                self.refuse(at, &n, format!("{n} has no public step"));
                Val::Void
            }
        }
    }

    fn diverge(&mut self, at: (u32, u32), st: &State, name: &str) {
        if self.glsl && (!st.path.is_empty() || st.stop.is_some() || st.brk.is_some()) {
            let construct = match name {
                "ddx@1" => "dFdx",
                "ddy@1" => "dFdy",
                "fwidth@1" => "fwidth",
                _ => "texture",
            };
            self.refuse(at, construct, format!("{construct} takes implicit derivatives, which need every pixel of a quad to run it together: not under an if or after a break"));
        }
    }

    fn split(&mut self, at: (u32, u32), v: &Val, lanes: &[u32]) -> Val {
        if let Val::A(Value::Array(a)) = v {
            let parts: Vec<Value> = lanes
                .iter()
                .filter_map(|i| a.get(*i as usize).cloned())
                .collect();
            return match parts.len() {
                1 => Val::A(parts[0].clone()),
                _ => Val::A(Value::Array(parts)),
            };
        }
        if let Val::Splat(x, _) = v {
            return match lanes.len() {
                1 => (**x).clone(),
                n => Val::Splat(x.clone(), n as u8),
            };
        }
        let pick: String = lanes.iter().map(|i| PICK[*i as usize % 4]).collect();
        let mut args = Map::new();
        args.insert("x".into(), self.arg(at, v));
        args.insert("pick".into(), json!(pick));
        self.step(at, "split@1", args)
    }

    #[allow(clippy::too_many_arguments)]
    fn binary(
        &mut self,
        fr: &mut Frame,
        st: &mut State,
        op: B,
        left: Handle<E>,
        right: Handle<E>,
        at: (u32, u32),
    ) -> Val {
        let a = self.eval(fr, st, left);
        let b = self.eval(fr, st, right);
        let name = match op {
            B::Add => "add@1",
            B::Subtract => "sub@1",
            B::Multiply => "mul@1",
            B::Divide => "div@1",
            B::Modulo => "rem@1",
            B::Equal => "eq@1",
            B::NotEqual => "ne@1",
            B::Less => "lt@1",
            B::LessEqual => "le@1",
            B::Greater => "gt@1",
            B::GreaterEqual => "ge@1",
            B::And | B::LogicalAnd => "and@1",
            B::ExclusiveOr => "xor@1",
            B::InclusiveOr | B::LogicalOr => "or@1",
            B::ShiftLeft => "shl@1",
            B::ShiftRight => "shr@1",
        };
        self.op(at, name, &[("a", &a), ("b", &b)])
    }

    #[allow(clippy::too_many_arguments)]
    fn math(
        &mut self,
        fr: &Frame,
        h: Handle<E>,
        at: (u32, u32),
        fun: M,
        a: Val,
        b: Option<Val>,
        c: Option<Val>,
    ) -> Val {
        let b = b.unwrap_or(Val::Void);
        let c = c.unwrap_or(Val::Void);
        let one = |s: &mut Self, name: &str| s.op(at, name, &[("x", &a)]);
        match fun {
            M::Abs => one(self, "abs@1"),
            M::Sign => one(self, "sign@1"),
            M::Floor => one(self, "floor@1"),
            M::Ceil => one(self, "ceil@1"),
            M::Round => one(self, "round@1"),
            M::Fract => one(self, "fract@1"),
            M::Trunc => one(self, "trunc@1"),
            M::Sqrt => one(self, "sqrt@1"),
            M::InverseSqrt => one(self, "inverse_sqrt@1"),
            M::Exp => one(self, "exp@1"),
            M::Exp2 => one(self, "exp2@1"),
            M::Log => one(self, "log@1"),
            M::Log2 => one(self, "log2@1"),
            M::Sin => one(self, "sin@1"),
            M::Cos => one(self, "cos@1"),
            M::Tan => one(self, "tan@1"),
            M::Asin => one(self, "asin@1"),
            M::Acos => one(self, "acos@1"),
            M::Atan if b == Val::Void => one(self, "atan@1"),
            M::Atan | M::Atan2 => self.op(at, "atan2@1", &[("y", &a), ("x", &b)]),
            M::Length => one(self, "length@1"),
            M::Normalize => one(self, "normalize@1"),
            M::Transpose => one(self, "transpose@1"),
            M::CountOneBits => one(self, "count_ones@1"),
            M::FirstLeadingBit => one(self, "first_leading_bit@1"),
            M::FirstTrailingBit => one(self, "first_trailing_bit@1"),
            M::Min => self.op(at, "min@1", &[("a", &a), ("b", &b)]),
            M::Max => self.op(at, "max@1", &[("a", &a), ("b", &b)]),
            M::Pow => self.op(at, "pow@1", &[("a", &a), ("b", &b)]),
            M::Dot => self.op(at, "dot@1", &[("a", &a), ("b", &b)]),
            M::Cross => self.op(at, "cross@1", &[("a", &a), ("b", &b)]),
            M::Distance => self.op(at, "distance@1", &[("a", &a), ("b", &b)]),
            M::Clamp => self.op(at, "clamp@1", &[("x", &a), ("lo", &b), ("hi", &c)]),
            M::Saturate => self.op(
                at,
                "clamp@1",
                &[
                    ("x", &a),
                    ("lo", &Val::A(json!(0.0))),
                    ("hi", &Val::A(json!(1.0))),
                ],
            ),
            M::Mix => self.op(at, "mix@1", &[("a", &a), ("b", &b), ("t", &c)]),
            M::SmoothStep => self.op(at, "smoothstep@1", &[("lo", &a), ("hi", &b), ("x", &c)]),
            _ => {
                let n = self.builtin_name(fr, h);
                self.refuse(at, &n, format!("{n} has no public step"));
                Val::Void
            }
        }
    }

    fn place(&mut self, fr: &mut Frame, st: &mut State, h: Handle<E>) -> Option<Place> {
        match fr.f.expressions[h].clone() {
            E::LocalVariable(l) => Some(Place::Local(l, Vec::new())),
            E::AccessIndex { base, index } => match self.place(fr, st, base)? {
                Place::Local(l, mut path) => {
                    path.push(index);
                    Some(Place::Local(l, path))
                }
                Place::Out(mut path) => {
                    path.push(index);
                    Some(Place::Out(path))
                }
                Place::Value(v) => Some(Place::Value(self.split(fr.at, &v, &[index]))),
                Place::Elem(..) => None,
            },
            E::Access { base, index } => {
                let b = self.eval(fr, st, base);
                let i = self.eval(fr, st, index);
                match b {
                    Val::Buf(n) => Some(Place::Elem(n, i)),
                    _ => {
                        let at = self.eat(fr, h);
                        self.refuse(
                            at,
                            "index",
                            "a value indexed by a variable has no place to write",
                        );
                        None
                    }
                }
            }
            E::GlobalVariable(g) => match self.bind.get(&g).cloned() {
                Some(Val::Buf(n)) => Some(Place::Elem(n, Val::A(json!(0)))),
                Some(v @ Val::A(_)) => Some(Place::Value(v)),
                _ => None,
            },
            E::FunctionArgument(0) if self.glsl && self.stack.len() == 1 => {
                Some(Place::Out(Vec::new()))
            }
            E::FunctionArgument(_) => {
                let at = self.eat(fr, h);
                self.refuse(at, "pointer", "a pointer past a function's own locals");
                None
            }
            _ => None,
        }
    }

    fn read(&mut self, fr: &mut Frame, st: &mut State, p: &Place, at: (u32, u32)) -> Val {
        match p {
            Place::Local(l, path) => {
                let mut v = st.locals.get(l).cloned().unwrap_or_else(|| {
                    let t = &self.m.types[fr.f.local_variables[*l].ty].inner;
                    zero(t)
                });
                for i in path {
                    v = match v {
                        Val::Fields(f) => f.get(*i as usize).cloned().unwrap_or(Val::Void),
                        Val::Splat(x, _) => *x,
                        other => self.split(at, &other, &[*i]),
                    };
                }
                v
            }
            Place::Elem(n, i) => self.op(at, "read@1", &[("buf", &Val::Buf(n.clone())), ("i", i)]),
            Place::Value(v) => v.clone(),
            Place::Out(path) => {
                let mut v = self.color.clone();
                for i in path {
                    v = self.split(at, &v, &[*i]);
                }
                v
            }
        }
    }

    fn assign(&mut self, fr: &mut Frame, st: &mut State, p: Place, v: Val, at: (u32, u32)) {
        match p {
            Place::Local(l, path) => {
                let old = st.locals.get(&l).cloned().unwrap_or_else(|| {
                    let t = &self.m.types[fr.f.local_variables[l].ty].inner;
                    zero(t)
                });
                let t = self.m.types[fr.f.local_variables[l].ty].inner.clone();
                let new = self.set_path(at, &t, old.clone(), &path, v);
                let new = match st.stop.clone() {
                    Some(s) => self.select(at, &new, &old, &s),
                    None => new,
                };
                st.locals.insert(l, new);
            }
            Place::Elem(n, i) => {
                let g = self.guard(at, st);
                let id = self.op(
                    at,
                    "write@1",
                    &[("buf", &Val::Buf(n)), ("i", &i), ("v", &v)],
                );
                self.when(&id, g);
            }
            Place::Value(_) => self.refuse(at, "uniform", "a uniform is read only"),
            Place::Out(path) => {
                let old = self.color.clone();
                let t = TypeInner::Vector {
                    size: naga::VectorSize::Quad,
                    scalar: naga::Scalar::F32,
                };
                let new = self.set_path(at, &t, old.clone(), &path, v);
                let g = self.guard(at, st);
                self.color = match g {
                    Some(g) => self.select(at, &old, &new, &g),
                    None => new,
                };
            }
        }
    }

    fn when(&mut self, id: &Val, g: Option<Value>) {
        let (Val::A(Value::String(id)), Some(g)) = (id, g) else {
            return;
        };
        let Some(Value::String(c)) = Some(g.clone()).filter(Value::is_string) else {
            if g == json!(false) {
                if let Some(s) = self.steps.last_mut().and_then(|m| m.get_mut(id)) {
                    s["when"] = json!(false);
                }
            }
            return;
        };
        if let Some(s) = self.steps.last_mut().and_then(|m| m.get_mut(id)) {
            s["when"] = json!(c);
        }
    }

    fn set_path(&mut self, at: (u32, u32), t: &TypeInner, old: Val, path: &[u32], v: Val) -> Val {
        let Some((first, rest)) = path.split_first() else {
            return v;
        };
        match (t, old) {
            (TypeInner::Struct { members, .. }, Val::Fields(mut f)) => {
                let mt = self.m.types[members[*first as usize].ty].inner.clone();
                let inner = f.get(*first as usize).cloned().unwrap_or(Val::Void);
                let nv = self.set_path(at, &mt, inner, rest, v);
                if let Some(slot) = f.get_mut(*first as usize) {
                    *slot = nv;
                }
                Val::Fields(f)
            }
            (TypeInner::Vector { size, .. }, old) => {
                let n = *size as u32;
                let mut a = Map::new();
                for k in 0..n {
                    let lane = if k == *first {
                        v.clone()
                    } else {
                        self.split(at, &old, &[k])
                    };
                    let x = self.arg(at, &lane);
                    a.insert(PICK[k as usize].into(), x);
                }
                self.step(at, "compose@1", a)
            }
            (_, old) => old,
        }
    }

    pub fn function(
        &mut self,
        f: Handle<Function>,
        args: Vec<Val>,
        at: (u32, u32),
        guard: Vec<(Value, bool)>,
    ) -> Val {
        if self.stack.contains(&f) {
            self.refuse(at, "recursion", "a function calls itself");
            return Val::Void;
        }
        self.stack.push(f);
        self.counts.push(0);
        let func = &self.m.functions[f];
        let mut fr = Frame {
            f: func,
            args,
            memo: HashMap::new(),
            typ: naga::front::Typifier::new(),
            at,
        };
        let mut st = State {
            path: guard,
            ..State::default()
        };
        for (h, l) in func.local_variables.iter() {
            if let Some(init) = l.init {
                let v = self.eval(&mut fr, &mut st, init);
                st.locals.insert(h, v);
            }
        }
        let body = func.body.clone();
        self.block(&mut fr, &mut st, &body);
        self.stack.pop();
        let count = self.counts.pop().unwrap_or(0);
        if count > deep_canvas_effects::check::MAX_STEPS {
            let name = self.m.functions[f].name.clone().unwrap_or_default();
            let line = self.at(self.m.functions.get_span(f)).unwrap_or(at);
            self.issues.push(source_issue(
                "operator_limit",
                line,
                &name,
                format!(
                    "{name} lowers to {count} steps, past {}",
                    deep_canvas_effects::check::MAX_STEPS
                ),
            ));
        }
        st.ret.unwrap_or(Val::Void)
    }

    fn stmt_at(&self, fr: &Frame, span: Span) -> (u32, u32) {
        self.at(span).unwrap_or(fr.at)
    }

    fn block(&mut self, fr: &mut Frame, st: &mut State, b: &Block) {
        for (s, span) in b.span_iter() {
            if st.stop == Some(json!(true)) {
                return;
            }
            let at = self.stmt_at(fr, *span);
            fr.at = at;
            self.statement(fr, st, s, *span, at);
        }
    }

    fn statement(&mut self, fr: &mut Frame, st: &mut State, s: &S, span: Span, at: (u32, u32)) {
        match s {
            S::Emit(range) => {
                for h in range.clone() {
                    let ty = self.type_of(fr, h);
                    if matches!(
                        ty,
                        TypeInner::Pointer { .. } | TypeInner::ValuePointer { .. }
                    ) {
                        continue;
                    }
                    self.eval(fr, st, h);
                }
            }
            S::Block(b) => self.block(fr, st, b),
            S::If {
                condition,
                accept,
                reject,
            } => {
                let c = self.eval(fr, st, *condition);
                let Val::A(c) = c else { return };
                self.branch(fr, st, &c, accept, reject, at);
            }
            S::Switch { selector, cases } => self.switch(fr, st, *selector, cases, at),
            S::Loop {
                body,
                continuing,
                break_if,
            } => self.lp(fr, st, body, continuing, *break_if, span, at),
            S::Break => {
                st.brk = Some(json!(true));
                st.stop = Some(json!(true));
            }
            S::Continue => {
                st.stop = Some(json!(true));
            }
            S::Return { value } => {
                if self.loops > 0 && self.stack.len() == 1 {
                    self.refuse(at, "return", "a return inside a loop has no public step: break, and return after the loop");
                    return;
                }
                let v = match value {
                    Some(v) => self.eval(fr, st, *v),
                    None => Val::Void,
                };
                st.ret = Some(match (st.stop.clone(), st.ret.clone()) {
                    (Some(s), Some(old)) => self.select(at, &v, &old, &s),
                    _ => v,
                });
                st.stop = Some(json!(true));
            }
            S::Kill => {
                if self.compute {
                    self.refuse(at, "discard", "only a material discards");
                    return;
                }
                let g = self.guard(at, st).unwrap_or(json!(true));
                self.op(at, "discard_if@1", &[("cond", &Val::A(g))]);
            }
            S::Store { pointer, value } => {
                let v = self.eval(fr, st, *value);
                if let Some(p) = self.place(fr, st, *pointer) {
                    self.assign(fr, st, p, v, at);
                }
            }
            S::Call {
                function,
                arguments,
                result,
            } => {
                let args: Vec<Val> = arguments.iter().map(|a| self.eval(fr, st, *a)).collect();
                let g = st.path.clone();
                let v = self.function(*function, args, at, g);
                if let Some(r) = result {
                    fr.memo.insert(*r, v);
                }
            }
            S::Atomic {
                pointer,
                fun,
                value,
                result,
            } => {
                let name = self
                    .text(span)
                    .split('(')
                    .next()
                    .unwrap_or("atomic")
                    .trim()
                    .to_string();
                let name = if name.is_empty() {
                    "atomic".to_string()
                } else {
                    name
                };
                if result.is_some_and(|r| read_back(fr.f, r)) {
                    self.refuse(at, &name, format!("{name}'s result is read: an atomic is a statement whose result is never read"));
                    return;
                }
                let op = match fun {
                    naga::AtomicFunction::Add => "atomic_add@1",
                    naga::AtomicFunction::Min => "atomic_min@1",
                    naga::AtomicFunction::Max => "atomic_max@1",
                    naga::AtomicFunction::And => "atomic_and@1",
                    naga::AtomicFunction::InclusiveOr => "atomic_or@1",
                    naga::AtomicFunction::ExclusiveOr => "atomic_xor@1",
                    _ => {
                        self.refuse(at, &name, format!("{name} has no public step"));
                        return;
                    }
                };
                let v = self.eval(fr, st, *value);
                match self.place(fr, st, *pointer) {
                    Some(Place::Elem(n, i)) => {
                        let g = self.guard(at, st);
                        let id = self.op(at, op, &[("buf", &Val::Buf(n)), ("i", &i), ("v", &v)]);
                        self.when(&id, g);
                    }
                    _ => self.refuse(
                        at,
                        &name,
                        format!("{name} takes an element of a storage output"),
                    ),
                }
            }
            S::ControlBarrier(_) | S::MemoryBarrier(_) => {
                self.refuse(at, "barrier", "a barrier has no public step")
            }
            S::ImageStore { .. } => {
                self.refuse(at, "textureStore", "textureStore has no public step")
            }
            S::WorkGroupUniformLoad { .. } => self.refuse(
                at,
                "workgroupUniformLoad",
                "workgroupUniformLoad has no public step",
            ),
            _ => self.refuse(at, "statement", "this statement has no public step"),
        }
    }

    fn branch(
        &mut self,
        fr: &mut Frame,
        st: &mut State,
        c: &Value,
        accept: &Block,
        reject: &Block,
        at: (u32, u32),
    ) {
        let base = st.clone();
        let mut a = base.clone();
        a.path.push((c.clone(), true));
        self.block(fr, &mut a, accept);
        let mut r = base.clone();
        r.path.push((c.clone(), false));
        self.block(fr, &mut r, reject);
        self.merge(fr, st, c, a, r, at);
    }

    fn merge(
        &mut self,
        fr: &mut Frame,
        st: &mut State,
        c: &Value,
        a: State,
        r: State,
        at: (u32, u32),
    ) {
        let keys: BTreeSet<Handle<LocalVariable>> =
            a.locals.keys().chain(r.locals.keys()).copied().collect();
        for k in keys {
            let zero_of = |s: &Self| zero(&s.m.types[fr.f.local_variables[k].ty].inner);
            let va = a.locals.get(&k).cloned().unwrap_or_else(|| zero_of(self));
            let vr = r.locals.get(&k).cloned().unwrap_or_else(|| zero_of(self));
            let v = self.select(at, &vr, &va, c);
            st.locals.insert(k, v);
        }
        st.stop = self.merge_flag(at, c, a.stop.clone(), r.stop.clone());
        st.brk = self.merge_flag(at, c, a.brk.clone(), r.brk.clone());
        st.ret = match (a.ret, r.ret) {
            (Some(x), Some(y)) => Some(self.select(at, &y, &x, c)),
            (x, y) => x.or(y),
        };
    }

    fn switch(
        &mut self,
        fr: &mut Frame,
        st: &mut State,
        selector: Handle<E>,
        cases: &[naga::SwitchCase],
        at: (u32, u32),
    ) {
        if cases.len() > 9
            || cases
                .iter()
                .filter(|c| c.value != naga::SwitchValue::Default)
                .count()
                > 8
        {
            self.refuse(at, "switch", "a switch has at most 8 cases");
            return;
        }
        let sel = self.eval(fr, st, selector);
        let mut conds: Vec<Value> = Vec::new();
        let mut rest = cases;
        while let Some((case, tail)) = rest.split_first() {
            rest = tail;
            let mut values = vec![case.value];
            let mut body = case.body.clone();
            let mut c = case;
            while c.fall_through {
                let Some((next, tail)) = rest.split_first() else {
                    break;
                };
                values.push(next.value);
                rest = tail;
                body = next.body.clone();
                c = next;
            }
            let mut cond: Option<Value> = None;
            for v in values {
                let eq = match v {
                    naga::SwitchValue::I32(x) => {
                        self.op(at, "eq@1", &[("a", &sel), ("b", &Val::A(json!(x)))])
                    }
                    naga::SwitchValue::U32(x) => {
                        self.op(at, "eq@1", &[("a", &sel), ("b", &Val::A(json!(x)))])
                    }
                    naga::SwitchValue::Default => {
                        let mut d: Option<Value> = None;
                        for k in conds.clone() {
                            d = Some(match d {
                                None => k,
                                Some(x) => match self.op(
                                    at,
                                    "or@1",
                                    &[("a", &Val::A(x)), ("b", &Val::A(k))],
                                ) {
                                    Val::A(v) => v,
                                    _ => Value::Null,
                                },
                            });
                        }
                        Val::A(match d {
                            Some(d) => self.not(at, &d),
                            None => json!(true),
                        })
                    }
                };
                let Val::A(eq) = eq else { continue };
                cond = Some(match cond {
                    None => eq,
                    Some(x) => {
                        match self.op(at, "or@1", &[("a", &Val::A(x)), ("b", &Val::A(eq))]) {
                            Val::A(v) => v,
                            _ => Value::Null,
                        }
                    }
                });
            }
            let Some(cond) = cond else { continue };
            conds.push(cond.clone());
            let mut a = st.clone();
            a.path.push((cond.clone(), true));
            let saved = a.brk.clone();
            self.block(fr, &mut a, &body);
            if a.brk == Some(json!(true)) && saved != a.brk {
                a.brk = saved;
                a.stop = st.stop.clone();
            }
            let r = st.clone();
            self.merge(fr, st, &cond, a, r, at);
        }
    }
}

pub fn rename(map: &mut Map<String, Value>, from: &str, to: &str) {
    if let Some(s) = map.remove(from) {
        map.insert(to.to_string(), s);
    }
    fn walk(v: &mut Value, from: &str, to: &str) {
        match v {
            Value::String(s) => {
                if s == from {
                    *s = to.to_string();
                } else if let Some(port) = s.strip_prefix(from).and_then(|r| r.strip_prefix('.')) {
                    *s = format!("{to}.{port}");
                }
            }
            Value::Array(a) => a.iter_mut().for_each(|x| walk(x, from, to)),
            Value::Object(o) => {
                for (k, x) in o.iter_mut() {
                    if !deep_canvas_effects::graph::LITERAL_FIELDS.contains(&k.as_str())
                        && k != "op"
                    {
                        walk(x, from, to);
                    }
                }
            }
            _ => {}
        }
    }
    for s in map.values_mut() {
        walk(s, from, to);
    }
}

pub fn zero(t: &TypeInner) -> Val {
    match lanes(t) {
        Some((ScalarKind::Bool, 1)) => Val::A(json!(false)),
        Some((ScalarKind::Float, 1)) => Val::A(json!(0.0)),
        Some((_, 1)) => Val::A(json!(0)),
        Some((ScalarKind::Float, n)) => Val::A(Value::Array(vec![json!(0.0); n as usize])),
        Some((_, n)) => Val::Splat(Box::new(Val::A(json!(0))), n),
        None => Val::Void,
    }
}

const PUBLIC_MEMBERS: &[&str] = &[
    "screen_uv",
    "uv0",
    "pixel",
    "element",
    "seed",
    "screen_size",
    "camera_position",
];

fn member_ty(m: &Module, t: &TypeInner, index: u32) -> Option<TypeInner> {
    match t {
        TypeInner::Struct { members, .. } => {
            Some(m.types[members.get(index as usize)?.ty].inner.clone())
        }
        TypeInner::Pointer { base, .. } => member_ty(m, &m.types[*base].inner, index),
        _ => None,
    }
}

fn member_name(m: &Module, t: &TypeInner, index: u32) -> Option<String> {
    match t {
        TypeInner::Struct { members, .. } => members.get(index as usize)?.name.clone(),
        TypeInner::Pointer { base, .. } => member_name(m, &m.types[*base].inner, index),
        _ => None,
    }
}

fn read_back(f: &Function, r: Handle<E>) -> bool {
    let mark = format!("[{}]", r.index());
    let in_exprs = f
        .expressions
        .iter()
        .any(|(_, e)| format!("{e:?}").contains(&mark));
    let in_body = format!("{:?}", f.body).matches(&mark).count() > 1;
    f.named_expressions.contains_key(&r) || in_exprs || in_body
}
