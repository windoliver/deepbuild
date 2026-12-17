use serde_json::{json, Value};

use super::engine::{ALPHA, BRAVO};

pub const READERS: [&str; 5] = ["uv_scale", "uv0", "uv", "weight", "curve"];

fn builders(doc: &Value) -> Vec<(&String, &Value)> {
    let mut out: Vec<(&String, &Value)> = doc["items"]
        .as_object()
        .into_iter()
        .flatten()
        .filter(|(_, v)| {
            v["kind"]
                .as_str()
                .is_some_and(|k| deep_canvas_scene3d::builders::KINDS.contains(&k))
        })
        .collect();
    let twin = |v: &Value| {
        out_of(doc).filter(|(_, o)| *o != v).any(|(_, o)| {
            o["kind"] == v["kind"] && o["params"] == v["params"] && o["modifiers"] == v["modifiers"]
        })
    };
    out.sort_by_key(|(id, v)| (!twin(v), (*id).clone()));
    out
}

fn out_of(doc: &Value) -> impl Iterator<Item = (&String, &Value)> {
    doc["items"].as_object().into_iter().flatten()
}

fn modifier(doc: &Value, kind: &str) -> Option<(String, String)> {
    for (id, item) in builders(doc) {
        let list = item["modifiers"].as_array();
        if let Some(k) = list.and_then(|l| l.iter().position(|m| m["kind"] == kind)) {
            return Some((id.clone(), format!("items/{id}/modifiers/{k}/params")));
        }
    }
    None
}

fn next<'a>(current: Option<&str>, words: &[&'a str]) -> &'a str {
    let k = words
        .iter()
        .position(|w| Some(*w) == current)
        .map_or(0, |k| k + 1);
    words[k % words.len()]
}

fn target(doc: &Value, which: &str) -> Option<(String, String, Value)> {
    let at = |path: &str| doc.pointer(&format!("/{path}"));
    match which {
        "uv_scale" => {
            let (id, item) = builders(doc).into_iter().next()?;
            let now = item["params"]["uv_scale"].as_f64().unwrap_or(1.0);
            let to = if now == 1.0 { 0.5 } else { 1.0 };
            Some((id.clone(), format!("items/{id}/params/uv_scale"), json!(to)))
        }
        "uv0" => {
            let (id, item) = builders(doc).into_iter().next()?;
            let now = item["params"]["uv0"].as_str();
            let to = next(now, &["natural", "box"]);
            Some((id.clone(), format!("items/{id}/params/uv0"), json!(to)))
        }
        "uv" => {
            let (id, path) = modifier(doc, "mod.subdivide@1")?;
            let now = at(&format!("{path}/uv")).and_then(Value::as_str);
            let to = next(
                now.or(Some("keep_corners")),
                &["keep_corners", "linear", "smooth"],
            );
            Some((id, format!("{path}/uv"), json!(to)))
        }
        "weight" => {
            let (id, path) = modifier(doc, "mod.normals@1")?;
            let now = at(&format!("{path}/weight")).and_then(Value::as_str);
            let to = next(now.or(Some("area")), &["area", "angle", "both"]);
            Some((id, format!("{path}/weight"), json!(to)))
        }
        _ => {
            let curve =
                out_of(doc).find_map(|(_, v)| v.pointer("/params/along/curve")?.as_str())?;
            let points = doc["items"][curve]["params"]["points"].as_array()?;
            let mut moved = points.clone();
            let k = points.len() / 2;
            let y = moved.get(k)?.get(1)?.as_f64()?;
            moved[k][1] = json!(if y > 0.0 { 0.0 } else { 0.25 });
            Some((
                curve.to_string(),
                format!("items/{curve}/params/points"),
                json!(moved),
            ))
        }
    }
}

pub fn patches(doc: &Value) -> Vec<(String, Value, Vec<&'static str>)> {
    let mut by_writer: Vec<(&str, Vec<Value>, Vec<&'static str>)> = Vec::new();
    for which in READERS {
        let Some((id, path, value)) = target(doc, which) else {
            continue;
        };
        let writer = match doc["items"][&id]["layer"].as_str() {
            Some("bravo-main") => BRAVO,
            _ => ALPHA,
        };
        let op = json!({"op": "set", "id": id, "path": path, "value": value});
        match by_writer.iter_mut().find(|(w, _, _)| *w == writer) {
            Some((_, ops, names)) => {
                ops.push(op);
                names.push(which);
            }
            None => by_writer.push((writer, vec![op], vec![which])),
        }
    }
    by_writer
        .into_iter()
        .enumerate()
        .map(|(k, (writer, ops, names))| {
            let patch = json!({"patch": format!("01JB1547R{k:017}"), "doc": doc["id"], "base": 0,
                               "reason": format!("mesh readers: {}", names.join(", ")),
                               "ops": ops});
            (writer.to_string(), patch, names)
        })
        .collect()
}
