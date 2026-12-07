use super::{cast, prologue, rename, writer, Options, RENAMES};
use crate::check::Checked;
use crate::graph::{reached, Sc, Ty, VERTEX_OFFSET};

pub const OUTPUT: &str = VERTEX_OFFSET;

pub fn offset(c: &Checked, options: Options) -> Option<String> {
    let out = c.op.outputs.get(OUTPUT)?;
    let mut pruned = c.clone();
    let needed = reached(&c.op, out);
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
