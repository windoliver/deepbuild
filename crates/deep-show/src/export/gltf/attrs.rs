use deep_canvas_scene3d::scene::Solid;
use serde_json::Value;

use super::plan::pointer_escape;
use super::trs::Rows;

pub(super) fn element_attrs(
    doc: &Value,
    inst: &str,
    members: &[(&Solid, Rows)],
) -> Vec<(String, usize, Vec<f64>)> {
    let Some(params) = doc.pointer(&format!("/items/{}/params", pointer_escape(inst))) else {
        return Vec::new();
    };
    let ids = params.get("ids").and_then(Value::as_array);
    let at = |e: u64| match ids {
        Some(ids) => ids.iter().position(|i| i.as_u64() == Some(e)),
        None => Some(e as usize),
    };
    let row = |v: &Value| -> Option<Vec<f64>> {
        match v {
            Value::Number(n) => Some(vec![n.as_f64()?]),
            Value::Array(a) if (1..=4).contains(&a.len()) => a.iter().map(Value::as_f64).collect(),
            _ => None,
        }
    };
    let attrs = params
        .get("attrs")
        .and_then(Value::as_object)
        .into_iter()
        .flatten();
    attrs
        .filter_map(|(name, values)| {
            let values = values.as_array()?;
            let mut flat = Vec::new();
            let mut width = None;
            for (s, _) in members {
                let e = s.id.split('#').nth(1)?.parse::<u64>().ok()?;
                let r = row(values.get(at(e)?)?)?;
                if *width.get_or_insert(r.len()) != r.len() {
                    return None;
                }
                flat.extend(r);
            }
            Some((name.clone(), width?, flat))
        })
        .collect()
}

pub(super) fn instance_attribute(name: &str) -> String {
    let upper: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() {
                c.to_ascii_uppercase()
            } else {
                '_'
            }
        })
        .collect();
    format!("_{upper}")
}
