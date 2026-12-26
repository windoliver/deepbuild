use super::{cast, input_ident, prologue, rename, writer, Options, RENAMES};
use crate::check::Checked;
use crate::graph::{reached, Sc, Ty, VERTEX_NORMAL, VERTEX_OFFSET};

pub const OUTPUT: &str = VERTEX_OFFSET;

fn steps_to(c: &Checked, options: Options, output: &str) -> Option<String> {
    let out = c.op.outputs.get(output)?;
    let mut pruned = c.clone();
    let needed = reached(&c.op, out);
    pruned.order.retain(|id| needed.contains(id));
    pruned.textures.clear();
    let mut w = writer(&pruned, options);
    w.line("let pos = g.pos;");
    prologue(&mut w);
    let (e, t) = w.arg(out);
    w.line(&format!("return {};", cast(&e, &t, &Ty::V(Sc::F32, 3))));
    Some(w.out)
}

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

pub fn bind(c: &Checked, options: Options) -> Result<String, String> {
    let mut text = String::new();
    for (output, name) in [
        (VERTEX_OFFSET, "steps_offset"),
        (VERTEX_NORMAL, "steps_normal"),
    ] {
        let body = steps_to(c, options, output).unwrap_or("    return vec3<f32>(0.0);\n".into());
        text.push_str(&format!(
            "fn {name}(g: MatGeom) -> vec3<f32> {{\n{body}}}\n"
        ));
    }
    let word = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let reads = |id: &str| {
        (text.match_indices(id))
            .any(|(i, _)| !text[..i].ends_with(word) && !text[i + id.len()..].starts_with(word))
    };
    let unbound = (c.textures.iter())
        .chain(&c.storage_inputs)
        .find(|n| reads(&input_ident(n)));
    if let Some(n) = unbound {
        return Err(format!(
            "input {n}: vertex steps in bind space read no texture or storage"
        ));
    }
    let names: Vec<(&str, &str)> = RENAMES
        .iter()
        .copied()
        .chain([
            ("steps_offset", "op_bind_offset"),
            ("steps_normal", "op_bind_normal"),
        ])
        .collect();
    Ok(rename(&text, &names))
}
