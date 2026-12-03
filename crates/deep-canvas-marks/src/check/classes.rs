use super::*;

use crate::data::classes::{assigned, classed};
use crate::data::{column_of, Scale};

const MATRIX_DISTANCE: f64 = 0.03;

fn inside(breaks: &[f64], right: bool, k: usize, v: f64) -> bool {
    let above = k == 0
        || if right {
            v > breaks[k - 1]
        } else {
            v >= breaks[k - 1]
        };
    let below = k == breaks.len() || if right { v <= breaks[k] } else { v < breaks[k] };
    above && below
}

fn members(breaks: &[f64], right: bool, v: f64) -> Vec<usize> {
    (0..=breaks.len())
        .filter(|k| !v.is_nan() && inside(breaks, right, *k, v))
        .collect()
}

fn table(set: &Value, name: &str) -> Option<Vec<f64>> {
    let p = object_or_empty(set.get("params"));
    let n = p.get("n")?.as_u64()? as usize;
    let c = p.get("columns")?.get(name)?;
    let column = column_of(c, n, "").ok()?;
    Some(
        (0..n)
            .map(|i| column.number(i).unwrap_or(f64::NAN))
            .collect(),
    )
}

fn recount(
    scale_id: &str,
    scale: &Scale,
    set_id: &str,
    set: &Value,
    items: &Map<String, Value>,
    out: &mut Vec<Issue>,
) -> Option<Value> {
    let c = scale.classing.as_deref()?;
    let role = set.pointer("/params/encode/role")?;
    let axes: Vec<Vec<f64>> = if c.matrix {
        vec![
            table(set, role.get("x")?.as_str()?)?,
            table(set, role.get("y")?.as_str()?)?,
        ]
    } else {
        vec![table(set, role.get("column")?.as_str()?)?]
    };
    let drawn = assigned(set_id, set, items).ok()?;
    let width = c.breaks.len() + 1;
    let mut counts = vec![0u64; width * (c.y.len() + 1)];
    let mut missing = 0u64;
    for (i, (key, by_scale)) in drawn.iter().enumerate() {
        let x = members(&c.breaks, c.right[0], axes[0][i]);
        let y = match axes.get(1) {
            Some(ys) => members(&c.y, c.right[1], ys[i]),
            None => vec![0],
        };
        let (class, cells) = match (x.as_slice(), y.as_slice()) {
            ([], _) | (_, []) => (json!("missing"), 1),
            ([a], [b]) if c.matrix => (json!([b, a]), 1),
            ([a], [_]) => (json!(a + 1), 1),
            _ => (Value::Null, x.len() * y.len()),
        };
        match (&class, cells) {
            (Value::String(_), _) => missing += 1,
            (Value::Null, _) => {}
            _ => counts[y[0] * width + x[0]] += 1,
        }
        if cells != 1 || by_scale.as_ref() != Some(&class) {
            let cell = match &class {
                Value::Array(at) => format!("/roles/{}/{}", at[0], at[1]),
                Value::Number(k) => format!("/roles/{}", k.as_u64().unwrap_or(1) - 1),
                Value::String(_) => "/missing".to_string(),
                _ => String::new(),
            };
            out.push(Issue::error(
                "data.classes",
                &format!("{set_id}#{key}"),
                format!("items/{scale_id}/params{cell}"),
                json!({"recounted": class, "drawn": by_scale}),
                "the table's value falls in a class other than the one the scale draws it in, or in no class or more than one; give the scale breaks that cut every value once",
            ));
        }
    }
    Some(json!({"set": set_id, "rows": drawn.len(), "counts": counts, "missing": missing}))
}

fn matrix_apart(id: &str, scale: &Scale, look: &Look, out: &mut Vec<Issue>) {
    let Some(c) = scale.classing.as_deref().filter(|c| c.matrix) else {
        return;
    };
    let grid = &c.roles;
    for (y, row) in grid.iter().enumerate() {
        for (x, a) in row.iter().enumerate() {
            let next = [(y, x + 1), (y + 1, x)];
            for b in next.iter().filter_map(|(j, i)| grid.get(*j)?.get(*i)) {
                for (theme, palette) in [("light", &look.light), ("dark", &look.dark)] {
                    let (Some(ca), Some(cb)) = (palette.get(a), palette.get(b)) else {
                        continue;
                    };
                    let distance = look::deuteranopia_distance(*ca, *cb);
                    if distance < MATRIX_DISTANCE {
                        out.push(Issue::error(
                            "roles_too_close",
                            id,
                            format!("items/{id}/params/roles"),
                            json!({"roles": [a, b], "vision": "deuteranopia", "theme": theme, "distance": distance}),
                            "two neighbouring cells of a color matrix come closer than 0.03 in OKLab under simulated deuteranopia; give one of them other roles",
                        ));
                    }
                }
            }
        }
    }
}

pub(super) fn matrices(items: &Map<String, Value>, look: &Look) -> Vec<Issue> {
    let mut out = Vec::new();
    for (id, item) in items.iter().filter(|(_, i)| classed(i)) {
        if let Ok(scale) = Scale::read(id, item, items) {
            matrix_apart(id, &scale, look, &mut out);
        }
    }
    out
}

pub fn recounts(items: &Map<String, Value>) -> (Vec<Issue>, Map<String, Value>) {
    let (mut out, mut recounts) = (Vec::new(), Map::new());
    for (id, item) in items.iter().filter(|(_, i)| classed(i)) {
        if item.pointer("/params/labels").is_some() {
            out.push(Issue::error(
                "number_unsourced",
                id,
                format!("items/{id}/params/labels"),
                item.pointer("/params/labels").cloned().unwrap_or_default(),
                "a classed scale's legend rows are written from its intervals and the column's unit, never typed; remove `labels`",
            ));
        }
        let Ok(scale) = Scale::read(id, item, items) else {
            continue;
        };
        let through = items.iter().find(|(_, s)| {
            s.pointer("/params/encode/role/scale")
                .and_then(Value::as_str)
                == Some(id)
                && s.pointer("/params/transforms").is_none()
                && s.pointer("/params/rows_of").is_none()
        });
        if let Some((set_id, set)) = through {
            if let Some(r) = recount(id, &scale, set_id, set, items, &mut out) {
                recounts.insert(id.clone(), r);
            }
        }
    }
    (out, recounts)
}

#[cfg(test)]
mod tests;
