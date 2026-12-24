use std::collections::{BTreeMap, BTreeSet};

use super::*;
use crate::graph::{Body, Operator};

pub fn folded(mut c: Checked, in_half: bool) -> Checked {
    let mut known: BTreeMap<String, V> = BTreeMap::new();
    for id in &c.order {
        let (Some(s), Some(ty)) = (c.op.steps.get_mut(id), c.types.get(id)) else {
            continue;
        };
        let Some(v) = fixed(s, ty, &known) else {
            continue;
        };
        if s.op == "const@1" {
            known.insert(id.clone(), v);
            continue;
        }
        let v = match v {
            V::N(Sc::F32, l) if in_half => V::N(Sc::F32, l.map(half)),
            v => v,
        };
        known.insert(id.clone(), v);
        *s = constant(v, ty);
    }
    let read = read_by_outputs(&c.op);
    c.op.steps.retain(|id, _| read.contains(id));
    c.order.retain(|id| read.contains(id));
    c
}

fn half(x: f64) -> f64 {
    let step = ops::powi(2.0, (ops::log2(x.abs()).floor() as i32).max(-14) - 10);
    (x / step).round_ties_even() * step
}

fn constant(v: V, ty: &Ty) -> Step {
    let lane = |x: &f64| match v.sc() {
        Sc::F32 => serde_json::json!(x),
        Sc::Bool => serde_json::json!(*x != 0.0),
        _ => serde_json::json!(*x as i64),
    };
    let lanes: Vec<Value> = v.l().lanes().iter().map(lane).collect();
    let value = match lanes.as_slice() {
        [one] => one.clone(),
        _ => Value::Array(lanes),
    };
    Step {
        op: "const@1".into(),
        args: BTreeMap::new(),
        when: None,
        fields: [
            ("value".to_string(), value),
            ("type".to_string(), ty.wgsl().into()),
        ]
        .into_iter()
        .collect(),
        body: None,
        iterate: None,
    }
}

fn same_on_every_gpu(v: V) -> Option<V> {
    let sure = |x: &f64| match v.sc() {
        Sc::F32 => {
            let f = *x as f32;
            f.is_normal() || (f == 0.0 && f.is_sign_positive())
        }
        Sc::I32 => *x != f64::from(i32::MIN),
        _ => true,
    };
    v.l().lanes().iter().all(sure).then_some(v)
}

fn fixed(s: &Step, ty: &Ty, known: &BTreeMap<String, V>) -> Option<V> {
    let Ty::V(sc, n) = *ty else { return None };
    let n = usize::from(n);
    let arg = |port: &str| match s.args.get(port)? {
        Arg::Ref(id, None) => known.get(id).copied(),
        Arg::Ref(..) => None,
        Arg::Lit(v) => match literal(v) {
            V::N(Sc::F32, l) => same_on_every_gpu(V::N(Sc::F32, l.map(f32r))),
            other => Some(other),
        },
    };
    let to = |v: V| -> Option<L> {
        let held = |x: &f64| match (v.sc(), sc) {
            (Sc::F32, Sc::I32) => x.abs() < 2_147_483_648.0,
            (Sc::F32, Sc::U32) => (0.0..4_294_967_296.0).contains(x),
            (Sc::I32 | Sc::U32, Sc::F32) => f32r(*x) == *x,
            _ => true,
        };
        v.l().lanes().iter().all(held).then(|| as_l(v, sc, n))
    };
    let one = |f: &dyn Fn(f64) -> f64| Some(to(arg("x")?)?.map(f));
    let two = |f: &dyn Fn(f64, f64) -> f64| Some(to(arg("a")?)?.zip(to(arg("b")?)?, f));
    let lanes = match s.op.trim_end_matches("@1") {
        "const" => match typed_literal(s.fields.get("value")?, ty) {
            Val::N(_, lanes) if lanes.len() == 1 => Some(L::of(&vec![lanes[0]; n])),
            Val::N(_, lanes) => Some(L::of(&lanes)),
            _ => None,
        },
        "convert" => one(&|x| x),
        "compose" => {
            let ports = ["x", "y", "z", "w"];
            let given = ports.iter().filter(|p| s.args.contains_key(**p));
            let mut lanes = Vec::new();
            for port in given {
                let v = arg(port)?;
                (v.sc() == sc).then(|| lanes.extend_from_slice(v.l().lanes()))?;
            }
            (lanes.len() == n).then(|| L::of(&lanes))
        }
        "split" => {
            let x = arg("x")?.l();
            let pick = s.fields.get("pick")?.as_str()?;
            let at = |c| "xyzw".find(c).or_else(|| "rgba".find(c));
            let lanes: Option<Vec<f64>> = pick
                .chars()
                .map(|c| x.lanes().get(at(c)?).copied())
                .collect();
            lanes.map(|l| L::of(&l))
        }
        "add" => two(&|a, b| a + b),
        "sub" => two(&|a, b| a - b),
        "mul" if sc != Sc::F32 => {
            two(&|a, b| f64::from((a as i64 as u32).wrapping_mul(b as i64 as u32)))
        }
        "mul" => two(&|a, b| a * b),
        "min" => two(&f64::min),
        "max" => two(&f64::max),
        "neg" => one(&|x| -x),
        "abs" => one(&f64::abs),
        "select" => {
            let (f, t, cond) = (to(arg("f")?)?, to(arg("t")?)?, arg("cond")?.l());
            let picked = |i: usize| cond.v[if cond.n == 1 { 0 } else { i }] != 0.0;
            let lanes = (0..n).map(|i| if picked(i) { t.v[i] } else { f.v[i] });
            Some(L::of(&lanes.collect::<Vec<_>>()))
        }
        _ => None,
    }?;
    same_on_every_gpu(V::N(sc, lanes.map(|x| to_sc(sc, x))))
}

fn read_by_outputs(op: &Operator) -> BTreeSet<String> {
    let mut read = BTreeSet::new();
    let mut todo: Vec<&str> = Vec::new();
    fn name(a: &Arg) -> Option<&str> {
        match a {
            Arg::Ref(id, _) => Some(id),
            Arg::Lit(_) => None,
        }
    }
    fn body<'a>(b: &'a Body, todo: &mut Vec<&'a str>) {
        todo.extend(b.accumulate.iter().filter_map(|(_, _, a)| name(a)));
        todo.extend(b.stop_if.iter().filter_map(name));
        b.steps.values().for_each(|s| step(s, todo));
    }
    fn step<'a>(s: &'a Step, todo: &mut Vec<&'a str>) {
        todo.extend(s.args.values().filter_map(name));
        todo.extend(s.when.as_deref());
        s.body.iter().for_each(|b| body(b, todo));
    }
    todo.extend(op.outputs.values().filter_map(name));
    let effects = op.steps.iter().filter(|(_, s)| s.op == "discard_if@1");
    todo.extend(effects.map(|(id, _)| id.as_str()));
    while let Some(id) = todo.pop() {
        let Some(s) = op.steps.get(id) else { continue };
        if read.insert(id.to_string()) {
            step(s, &mut todo);
        }
    }
    read
}
