use deep_canvas_marks::look::{self, Status};
use serde_json::{json, Value};

use crate::finish;
use crate::look::Look3;

pub const STATUS_DISTANCE: &str = "status_distance";

pub fn used_roles(doc: &Value, look_json: &Value) -> Vec<String> {
    fn walk(value: &Value, out: &mut Vec<String>) {
        match value {
            Value::Object(map) => {
                for (k, v) in map {
                    match (k.as_str(), v) {
                        ("role", Value::String(r)) if !out.contains(r) => out.push(r.clone()),
                        _ => walk(v, out),
                    }
                }
            }
            Value::Array(list) => list.iter().for_each(|v| walk(v, out)),
            _ => {}
        }
    }
    let mut out = Vec::new();
    for item in doc["items"]
        .as_object()
        .into_iter()
        .flat_map(|m| m.values())
    {
        if let Some(params) = item.get("params") {
            walk(params, &mut out);
        }
    }
    if !out.iter().any(|r| r == "ink") {
        out.push("ink".to_string());
    }
    let ground = &look_json["ground_3d"];
    if ground["kind"] == "grid" {
        for (key, default) in [("minor", "muted"), ("major", "ink"), ("axis", "accent")] {
            let role = ground["roles"][key].as_str().unwrap_or(default).to_string();
            if !out.contains(&role) {
                out.push(role);
            }
        }
    }
    out.sort();
    out
}

pub fn clash(
    doc: &Value,
    look_json: &Value,
    look: &Look3,
    status: &Status,
    theme: &str,
) -> Option<Value> {
    for role in used_roles(doc, look_json) {
        if role == "ground" {
            continue;
        }
        let Some(color) = look.role(&role) else {
            continue;
        };
        if let Some(r) = role_clash(&role, color, status, theme) {
            return Some(r);
        }
        let drawn = drawn_role(look, color);
        if let Some((state, _)) = look::clash_in(drawn, status, theme) {
            let by = match look.color_transform {
                None => "the grade moves",
                Some(_) => "the grade and the color transform move",
            };
            return Some(json!({
                "ok": false, "code": STATUS_DISTANCE, "theme": theme, "role": role,
                "state": state, "graded": format!("#{:02x}{:02x}{:02x}", drawn[0], drawn[1], drawn[2]),
                "reason": format!("{by} the data role `{role}` within the status distance of {state}"),
            }));
        }
    }
    None
}

fn drawn_role(look: &Look3, color: [u8; 3]) -> [u8; 3] {
    if look.grade.is_identity() && look.color_transform.is_none() {
        return color;
    }
    let linear = color.map(|c| finish::srgb_decode(f64::from(c) / 255.0));
    let balanced = finish::mul(&look.grade.white_balance(), linear);
    let graded = look.grade.cdl(balanced.map(|v| v.clamp(0.0, 1.0)));
    look.transformed(graded.map(|v| v.clamp(0.0, 1.0)))
        .map(|v| (finish::srgb_encode(v) * 255.0).round() as u8)
}

pub fn role_clash(role: &str, color: [u8; 3], status: &Status, theme: &str) -> Option<Value> {
    let (state, _) = look::clash_in(color, status, theme)?;
    Some(json!({
        "ok": false, "code": STATUS_DISTANCE, "theme": theme, "role": role, "state": state,
        "reason": format!("the data role `{role}` comes within the status distance of {state}"),
    }))
}
