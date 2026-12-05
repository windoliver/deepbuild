use std::collections::BTreeSet;

use super::{cast, prologue, rename, writer, Options, RENAMES};
use crate::check::Checked;
use crate::graph::{Arg, Sc, Step, Ty};

pub const OUTPUT: &str = "vertex_offset";

fn refs(s: &Step, out: &mut Vec<String>) {
    let mut args: Vec<&Arg> = s.args.values().collect();
    out.extend(s.when.clone());
    if let Some(b) = &s.body {
        args.extend(b.accumulate.iter().map(|(_, _, a)| a));
        args.extend(b.stop_if.iter());
        for inner in b.steps.values() {
            args.extend(inner.args.values());
            out.extend(inner.when.clone());
        }
    }
    for a in args {
        if let Arg::Ref(name, _) = a {
            out.push(name.clone());
        }
    }
}

fn reached(c: &Checked, from: &Arg) -> BTreeSet<String> {
    let mut todo = Vec::new();
    if let Arg::Ref(name, _) = from {
        todo.push(name.clone());
    }
    let mut seen = BTreeSet::new();
    while let Some(name) = todo.pop() {
        if let Some(s) = c.op.steps.get(&name) {
            if seen.insert(name) {
                refs(s, &mut todo);
            }
        }
    }
    seen
}

pub fn offset(c: &Checked, options: Options) -> Option<String> {
    let out = c.op.outputs.get(OUTPUT)?;
    let mut pruned = c.clone();
    let needed = reached(c, out);
    pruned.order.retain(|id| needed.contains(id));
    let mut w = writer(&pruned, options);
    w.line("let pos = g.pos;");
    prologue(&mut w);
    let (e, t) = w.arg(out);
    w.line(&format!("return {};", cast(&e, &t, &Ty::V(Sc::F32, 3))));
    let text = format!("fn {OUTPUT}(g: MatGeom) -> vec3<f32> {{\n{}}}\n", w.out);
    let names: Vec<(&str, &str)> = RENAMES
        .iter()
        .copied()
        .chain([(OUTPUT, "op_vertex_offset")])
        .collect();
    Some(rename(&text, &names))
}
