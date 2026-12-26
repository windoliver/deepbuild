use std::collections::{BTreeMap, BTreeSet};

use serde_json::Value;

use super::{implicit_derivative, Ctx, Why, NS_PER_FETCH};
use crate::graph::{Arg, Body, Count, From, Operator, Sc, Step, Tex, Ty};
use crate::table::{self, Def};

pub const VIEW: [&str; 9] = [
    "camera",
    "screen_uv",
    "pixel",
    "screen_size",
    "depth",
    "view_z",
    "object_id",
    "normal_target",
    "backdrop",
];

const SURFACE: [&str; 6] = [
    "uv0",
    "position",
    "normal",
    "tangent",
    "surface.curvature",
    "surface.pointiness",
];

#[derive(Clone, Debug, Default)]
pub struct AtHit {
    pub beside: BTreeSet<String>,
    pub estimate: f64,
    pub fetches: u32,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Reads {
    pub time: bool,
    pub camera: bool,
    pub arrays: Vec<String>,
}

#[derive(Default)]
pub(super) struct Beside {
    pub steps: BTreeSet<String>,
    weight: f64,
    fetches: u32,
}

impl Beside {
    pub fn of(op: &Operator) -> Beside {
        Beside {
            steps: beside(&op.steps),
            ..Beside::default()
        }
    }

    pub fn at_hit(self, weight: f64, fetches: u32, ns_per_unit: f64) -> AtHit {
        let fetches = fetches + 2 * self.fetches;
        AtHit {
            beside: self.steps,
            estimate: (weight + 2.0 * self.weight) * ns_per_unit
                + f64::from(fetches) * NS_PER_FETCH,
            fetches,
        }
    }
}

struct Within<'a> {
    id: &'a str,
    step: &'a Step,
    repeat: Option<&'a Body>,
}

fn every<'a>(
    steps: &'a BTreeMap<String, Step>,
    repeat: Option<&'a Body>,
    out: &mut Vec<Within<'a>>,
) {
    for (id, step) in steps {
        out.push(Within { id, step, repeat });
        if let Some(b) = step.body.as_deref() {
            every(&b.steps, Some(b), out);
        }
    }
}

fn names<'a>(args: impl Iterator<Item = &'a Arg>) -> Vec<String> {
    args.filter_map(|a| match a {
        Arg::Ref(name, _) => Some(name.clone()),
        Arg::Lit(_) => None,
    })
    .collect()
}

fn asked_by(step: &Step) -> Vec<String> {
    let mut asked = names(step.args.values());
    asked.extend(step.when.clone());
    if let Some(b) = step.body.as_deref() {
        asked.extend(b.steps.keys().cloned());
        asked.extend(names(b.accumulate.iter().map(|(_, _, first)| first)));
        asked.extend(names(b.stop_if.iter()));
        if let Count::Input(name) = &b.count {
            asked.push(name.clone());
        }
    }
    asked
}

fn feeding(steps: &BTreeMap<String, Step>, mut todo: Vec<String>) -> BTreeSet<String> {
    let mut all = Vec::new();
    every(steps, None, &mut all);
    let mut seen = BTreeSet::new();
    while let Some(name) = todo.pop() {
        if seen.contains(&name) {
            continue;
        }
        for w in all.iter().filter(|w| w.id == name) {
            seen.insert(name.clone());
            todo.extend(asked_by(w.step));
            let started = w.repeat.iter().flat_map(|b| &b.accumulate);
            todo.extend(names(
                started.filter(|(n, ..)| n == w.id).map(|(.., first)| first),
            ));
        }
    }
    seen
}

fn beside(steps: &BTreeMap<String, Step>) -> BTreeSet<String> {
    let mut all = Vec::new();
    every(steps, None, &mut all);
    let differenced = all
        .iter()
        .filter(|w| implicit_derivative(w.step))
        .filter_map(|w| w.step.args.get("x").or(w.step.args.get("uv")));
    feeding(steps, names(differenced))
}

fn any(op: &Operator, asked: impl Fn(&Step) -> bool) -> bool {
    let mut all = Vec::new();
    every(&op.steps, None, &mut all);
    all.iter().any(|w| asked(w.step))
}

pub fn derives(op: &Operator) -> bool {
    any(op, implicit_derivative)
}

pub(crate) fn reads_input(op: &Operator, input: &str) -> bool {
    any(op, |s| {
        let body = s.body.iter().flat_map(|b| {
            let firsts = b.accumulate.iter().map(|(_, _, first)| first);
            names(firsts.chain(&b.stop_if))
        });
        let mut read = names(s.args.values()).into_iter().chain(body);
        s.when.as_deref() == Some(input) || read.any(|name| name == input)
    })
}

pub(crate) fn defines(op: &Operator, name: &str) -> bool {
    let within = |b: &Body| {
        let accumulated = b.accumulate.iter().any(|(own, ..)| own == name);
        accumulated || b.index == name || b.steps.contains_key(name)
    };
    op.steps.contains_key(name) || any(op, |s| s.body.as_deref().is_some_and(within))
}

pub fn reads_time(op: &Operator) -> bool {
    any(op, |s| s.op == "t@1") || op.inputs.values().any(|i| matches!(i.from, From::Time))
}

pub(crate) fn reads_seed(op: &Operator) -> bool {
    any(op, |s| s.op == "seed@1") || op.inputs.values().any(|i| matches!(i.from, From::Seed))
}

fn discarding(s: &Step) -> bool {
    s.op == "discard_if@1" || s.body.iter().any(|b| b.steps.values().any(discarding))
}

pub fn discards(op: &Operator) -> bool {
    op.steps.values().any(discarding)
}

fn roots(op: &Operator, outputs: &[&str]) -> Vec<String> {
    let holes = op.steps.iter().filter(|(_, s)| discarding(s));
    let named = outputs.iter().filter_map(|o| op.outputs.get(*o));
    (holes.map(|(id, _)| id.clone()))
        .chain(names(named))
        .collect()
}

pub fn covering(op: &Operator) -> BTreeSet<String> {
    feeding(&op.steps, roots(op, &["alpha", "shadow_filter"]))
}

pub fn reads_behind(op: &Operator, outputs: &[&str]) -> Reads {
    let first = roots(op, outputs);
    let fed = feeding(&op.steps, first.clone());
    let mut all = Vec::new();
    every(&op.steps, None, &mut all);
    let steps: Vec<&Step> = (all.iter().filter(|w| fed.contains(w.id)))
        .map(|w| w.step)
        .collect();
    let named: BTreeSet<String> = (steps.iter().flat_map(|s| asked_by(s)))
        .chain(first)
        .collect();
    let inputs = || op.inputs.iter().filter(|(name, _)| named.contains(*name));
    Reads {
        time: steps.iter().any(|s| s.op == "t@1")
            || inputs().any(|(_, i)| matches!(i.from, From::Time)),
        camera: steps.iter().any(|s| sees(s)),
        arrays: inputs()
            .filter(|(_, i)| matches!(i.from, From::Array { .. }))
            .map(|(name, _)| name.clone())
            .collect(),
    }
}

pub fn drawing(op: &Operator) -> BTreeSet<String> {
    feeding(&op.steps, names(op.outputs.values()))
}

fn named(s: &Step, ops: &[&str]) -> bool {
    ops.contains(&s.op.split('@').next().unwrap_or(""))
}

fn views(s: &Step) -> bool {
    named(s, &VIEW)
}

pub(crate) fn reads_surface(op: &Operator) -> bool {
    any(op, |s| named(s, &SURFACE))
}

pub fn discard_reads_view(op: &Operator) -> Option<String> {
    let mut all = Vec::new();
    every(&op.steps, None, &mut all);
    let holes = op.steps.iter().filter(|(_, s)| discarding(s));
    let fed = feeding(&op.steps, holes.map(|(id, _)| id.clone()).collect());
    all.iter()
        .find(|w| fed.contains(w.id) && views(w.step))
        .map(|w| w.step.op.clone())
}

fn sees(s: &Step) -> bool {
    views(s) || s.fields.get("space").and_then(Value::as_str) == Some("view")
}

pub fn reads_view(op: &Operator) -> bool {
    any(op, sees)
}

impl Ctx<'_> {
    pub(super) fn cost(
        &mut self,
        id: &str,
        def: &Def,
        args: &BTreeMap<&str, Ty>,
        out: &Ty,
        trips: u32,
    ) {
        if self.options.flattening.counts_top_steps_only && id.contains("__") {
            return;
        }
        let lanes_of = |t: &Ty| match t {
            Ty::V(_, n) => f64::from(*n),
            Ty::Mat(n) => f64::from(*n) * f64::from(*n),
            _ => 1.0,
        };
        let weight = table::costed(def, &self.options, lanes_of(out)) * f64::from(trips);
        self.weight += weight;
        self.fetches += def.fetches * trips;
        if self.beside.steps.contains(id) {
            self.beside.weight += weight;
            self.beside.fetches += def.fetches * trips;
        }
        let floats = |t: &Ty| {
            matches!(
                t,
                Ty::V(Sc::F32, _)
                    | Ty::Mat(_)
                    | Ty::Tex(Tex::Float | Tex::Depth)
                    | Ty::Storage(Sc::F32, _)
            )
        };
        let planted = (self.options.exact_f32_compares
            && matches!(
                def.name,
                "eq@1" | "ne@1" | "lt@1" | "le@1" | "gt@1" | "ge@1"
            ))
            || (self.options.exact_f32_floor && def.name == "floor@1");
        let carries_bits = matches!(def.name, "bitcast@1" | "const@1");
        let inexact =
            !def.exact || (!planted && !carries_bits && (floats(out) || args.values().any(floats)));
        if inexact && self.inexact.is_none() && !self.op.blended.contains(id) {
            let why = if def.exact {
                format!("{} on f32 values", def.name)
            } else {
                format!("{} is never exact", def.name)
            };
            self.inexact = Some(Why::Step(id.to_string(), why));
        }
    }
}
