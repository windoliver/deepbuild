use std::collections::{BTreeMap, BTreeSet};

use naga::{
    BinaryOperator as B, Block, Expression as E, Function, Handle, Literal, LocalVariable, Span,
    Statement as S, UnaryOperator as U,
};
use serde_json::{json, Map, Value};

use super::{lit, rename, source_issue, ty_name, zero, Frame, Lower, Place, State, Val};

impl<'a> Lower<'a> {
    #[allow(clippy::too_many_arguments)]
    pub(super) fn lp(
        &mut self,
        fr: &mut Frame,
        st: &mut State,
        body: &Block,
        continuing: &Block,
        break_if: Option<Handle<E>>,
        span: Span,
        at: (u32, u32),
    ) {
        let word: String = self
            .text(span)
            .trim_start()
            .chars()
            .take_while(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        let fixed = (word == "while" && self.plants.while_as_for)
            || (word == "loop" && self.plants.loop_to_wgpu);
        if word != "for" && !fixed {
            let construct = if word.is_empty() {
                "loop".to_string()
            } else {
                word
            };
            self.refuse(at, &construct, format!("{construct} has no fixed count: write a for loop whose count is a constant, or an input with a max of at most 64"));
            return;
        }
        if break_if.is_some() && !fixed {
            self.refuse(at, "break if", "a for loop's count is fixed");
            return;
        }
        let head = match fixed {
            true => Some(Head {
                var: None,
                bound: None,
                inclusive: false,
                signed: false,
                skip: 0,
            }),
            false => for_head(fr.f, body, continuing),
        };
        let Some(head) = head else {
            self.refuse(
                at,
                "for",
                "a for loop counts one variable from 0 by 1 below its bound",
            );
            return;
        };
        let count = match head.bound.map(|b| (b, fr.f.expressions[b].clone())) {
            None => Some(json!(64)),
            Some((_, E::Literal(l))) => lit(&l)
                .as_i64()
                .map(|n| json!(n + i64::from(head.inclusive))),
            Some((_, E::Constant(c))) => match self.global_expr(self.m.constants[c].init) {
                Val::A(v) => v.as_i64().map(|n| json!(n + i64::from(head.inclusive))),
                _ => None,
            },
            Some(_) if head.inclusive => None,
            Some((b, e)) => {
                let b = match e {
                    E::As { expr, .. } => expr,
                    _ => b,
                };
                match self.eval(fr, st, b) {
                    Val::A(Value::String(n))
                        if self.inputs.contains(&n)
                            && self.maxima.get(&n).is_none_or(|m| *m <= 64.0) =>
                    {
                        Some(json!(n))
                    }
                    Val::A(v) if v.is_u64() || v.is_i64() => Some(v),
                    _ => None,
                }
            }
        };
        let Some(count) = count else {
            let code = if self.glsl {
                "operator_source"
            } else {
                "operator_unbounded"
            };
            self.issues.push(source_issue(
                code,
                at,
                "for",
                "a for loop's bound is neither a constant nor an input with a max of at most 64"
                    .into(),
            ));
            return;
        };
        let mut assigned = BTreeSet::new();
        stores(fr.f, &body[head.skip..], &mut assigned);
        if let Some(v) = head.var {
            assigned.remove(&v);
        }
        let rid = self.fresh("repeat");
        let index = format!("{rid}_i");
        let names: BTreeMap<Handle<LocalVariable>, String> = assigned
            .iter()
            .map(|l| {
                let base = fr.f.local_variables[*l]
                    .name
                    .clone()
                    .unwrap_or_else(|| "v".into());
                let base: String = base
                    .chars()
                    .map(|c| if c.is_alphanumeric() { c } else { '_' })
                    .collect();
                (*l, format!("{rid}_{base}"))
            })
            .collect();
        let mut inner = st.clone();
        if let Some(s) = st.stop.clone() {
            inner.path.push((s, false));
        }
        inner.stop = None;
        inner.brk = None;
        for (l, n) in &names {
            inner.locals.insert(*l, Val::A(json!(n)));
        }
        let idx = match head.signed {
            true => {
                self.steps.push(Map::new());
                let mut a = Map::new();
                a.insert("x".into(), json!(index));
                a.insert("to".into(), json!("i32"));
                let v = self.step(at, "convert@1", a);
                let m = self.steps.pop().unwrap_or_default();
                (v, m)
            }
            false => (Val::A(json!(index)), Map::new()),
        };
        self.steps.push(idx.1);
        if let Some(v) = head.var {
            inner.locals.insert(v, idx.0);
        }
        self.loops += 1;
        let mut body_state = inner;
        for (s, sp) in body.span_iter().skip(head.skip) {
            if body_state.stop == Some(json!(true)) {
                break;
            }
            let a2 = self.stmt_at(fr, *sp);
            fr.at = a2;
            self.statement(fr, &mut body_state, s, *sp, a2);
        }
        self.loops -= 1;
        let mut map = self.steps.pop().unwrap_or_default();
        let mut accumulate = Map::new();
        let mut kept = Vec::new();
        for (l, n) in &names {
            let last = body_state.locals.get(l).cloned().unwrap_or(Val::Void);
            if last == Val::A(json!(n)) {
                continue;
            }
            let fin = self.arg(at, &last);
            let fin = match fin {
                Value::String(s) if map.contains_key(&s) && !kept.iter().any(|(_, f)| f == &s) => {
                    rename(&mut map, &s, n);
                    if let Some(line) = self.lines.remove(&s) {
                        self.lines.insert(n.clone(), line);
                    }
                    s
                }
                other => {
                    let mut s = Map::new();
                    s.insert("op".into(), json!("select@1"));
                    s.insert("args".into(), json!({"f": other, "t": other, "cond": true}));
                    map.insert(n.clone(), Value::Object(s));
                    self.lines.insert(n.clone(), at);
                    n.clone()
                }
            };
            kept.push((n.clone(), fin));
            let ty = ty_name(&self.m.types[fr.f.local_variables[*l].ty].inner);
            let init = st
                .locals
                .get(l)
                .cloned()
                .unwrap_or_else(|| zero(&self.m.types[fr.f.local_variables[*l].ty].inner));
            let init = self.arg(at, &init);
            accumulate.insert(n.clone(), json!({"type": ty, "init": init}));
        }
        let mut args = Map::new();
        args.insert("count".into(), count);
        args.insert("index".into(), json!(index));
        args.insert("accumulate".into(), Value::Object(accumulate));
        args.insert("body".into(), Value::Object(map));
        if let Some(b) = body_state.brk.clone() {
            args.insert("stop_if".into(), b);
        }
        let mut s = Map::new();
        s.insert("op".into(), json!("repeat@1"));
        s.insert("args".into(), Value::Object(args));
        if let Some(top) = self.steps.last_mut() {
            top.insert(rid.clone(), Value::Object(s));
        }
        self.lines.insert(rid.clone(), at);
        for (n, _) in kept {
            let l = names.iter().find(|(_, m)| **m == n).map(|(l, _)| *l);
            if let Some(l) = l {
                self.assign(
                    fr,
                    st,
                    Place::Local(l, Vec::new()),
                    Val::A(json!(format!("{rid}.{n}"))),
                    at,
                );
            }
        }
    }
}

struct Head {
    var: Option<Handle<LocalVariable>>,
    bound: Option<Handle<E>>,
    inclusive: bool,
    signed: bool,
    skip: usize,
}

fn local_of(f: &Function, h: Handle<E>) -> Option<Handle<LocalVariable>> {
    match f.expressions[h] {
        E::Load { pointer } => match f.expressions[pointer] {
            E::LocalVariable(l) => Some(l),
            _ => None,
        },
        _ => None,
    }
}

fn for_head(f: &Function, body: &Block, continuing: &Block) -> Option<Head> {
    let mut skip = 0;
    let mut cond = None;
    for (i, s) in body.iter().enumerate() {
        match s {
            S::Emit(_) => continue,
            S::If {
                condition,
                accept,
                reject,
            } => {
                let breaks = |b: &Block| b.len() == 1 && matches!(b.first(), Some(S::Break));
                if accept.is_empty() && breaks(reject) {
                    cond = Some((*condition, false));
                } else if reject.is_empty() && breaks(accept) {
                    cond = Some((*condition, true));
                }
                skip = i + 1;
                break;
            }
            _ => return None,
        }
    }
    let (mut c, negated) = cond?;
    if negated {
        match f.expressions[c] {
            E::Unary {
                op: U::LogicalNot,
                expr,
            } => c = expr,
            _ => return None,
        }
    }
    let (op, left, right) = match f.expressions[c] {
        E::Binary { op, left, right } => (op, left, right),
        _ => return None,
    };
    let (var, bound, inclusive) = match op {
        B::Less => (local_of(f, left)?, right, false),
        B::LessEqual => (local_of(f, left)?, right, true),
        B::Greater => (local_of(f, right)?, left, false),
        B::GreaterEqual => (local_of(f, right)?, left, true),
        _ => return None,
    };
    let start_zero = match f.local_variables[var].init {
        Some(i) => {
            matches!(
                f.expressions[i],
                E::Literal(Literal::I32(0) | Literal::U32(0) | Literal::AbstractInt(0))
            ) || matches!(f.expressions[i], E::ZeroValue(_))
        }
        None => true,
    };
    if !start_zero {
        return None;
    }
    let steps_by_one = continuing.iter().any(|s| match s {
        S::Store { pointer, value } => {
            matches!(f.expressions[*pointer], E::LocalVariable(l) if l == var)
                && match f.expressions[*value] {
                    E::Binary {
                        op: B::Add,
                        left,
                        right,
                    } => {
                        local_of(f, left) == Some(var)
                            && matches!(
                                f.expressions[right],
                                E::Literal(
                                    Literal::I32(1) | Literal::U32(1) | Literal::AbstractInt(1)
                                )
                            )
                    }
                    _ => false,
                }
        }
        _ => false,
    });
    let only_step = continuing
        .iter()
        .all(|s| matches!(s, S::Emit(_) | S::Store { .. }));
    if !steps_by_one || !only_step {
        return None;
    }
    let signed = matches!(
        f.local_variables[var].init.map(|i| &f.expressions[i]),
        Some(E::Literal(Literal::I32(_)))
    ) || matches!(
        f.expressions[left_type_probe(f, c)],
        E::Literal(Literal::I32(_))
    );
    Some(Head {
        var: Some(var),
        bound: Some(bound),
        inclusive,
        signed,
        skip,
    })
}

fn left_type_probe(f: &Function, c: Handle<E>) -> Handle<E> {
    match f.expressions[c] {
        E::Binary { right, .. } => right,
        _ => c,
    }
}

fn stores(f: &Function, b: &[S], out: &mut BTreeSet<Handle<LocalVariable>>) {
    for s in b {
        match s {
            S::Store { pointer, .. } => {
                let mut p = *pointer;
                loop {
                    match f.expressions[p] {
                        E::LocalVariable(l) => {
                            out.insert(l);
                            break;
                        }
                        E::AccessIndex { base, .. } | E::Access { base, .. } => p = base,
                        _ => break,
                    }
                }
            }
            S::Block(x) => stores(f, x, out),
            S::If { accept, reject, .. } => {
                stores(f, accept, out);
                stores(f, reject, out);
            }
            S::Switch { cases, .. } => cases.iter().for_each(|c| stores(f, &c.body, out)),
            S::Loop {
                body, continuing, ..
            } => {
                stores(f, body, out);
                stores(f, continuing, out);
            }
            _ => {}
        }
    }
}
