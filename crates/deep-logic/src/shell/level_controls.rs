use deep_canvas::document::{elements_in, entries_in};
use serde_json::Value;

use super::focus::Box4;

#[derive(Clone, Debug)]
pub struct Action {
    pub control: String,
    pub index: usize,
    pub name: String,
    pub keys: Vec<String>,
    pub pad: Vec<String>,
}

pub(super) fn actions_of(doc: &Value, as_written: bool) -> Vec<Action> {
    let mut out = Vec::new();
    for (id, c) in entries_in(doc.get("controls")) {
        if c.get("kind").and_then(Value::as_str) != Some("actions") {
            continue;
        }
        let strs = |v: Option<&Value>| {
            elements_in(v)
                .filter_map(Value::as_str)
                .map(str::to_string)
                .collect::<Vec<_>>()
        };
        let numbered = match as_written {
            true => entries_in(c.get("actions")).collect(),
            false => deep_canvas_input::actions::numbered(c),
        };
        for (index, (name, a)) in numbered.into_iter().enumerate() {
            out.push(Action {
                control: id.clone(),
                index,
                name: name.clone(),
                keys: strs(a.get("keys")),
                pad: strs(a.get("pad")),
            });
        }
    }
    out
}

pub(super) fn zones_of(doc: &Value, [w, h]: [f64; 2]) -> Vec<(String, Box4)> {
    let number = |v: Option<&Value>, or: f64| v.and_then(Value::as_f64).unwrap_or(or);
    let mut out = Vec::new();
    for c in entries_in(doc.get("controls")).map(|(_, c)| c) {
        if c.get("kind").and_then(Value::as_str) != Some("touch_zones") {
            continue;
        }
        for (_, z) in entries_in(c.get("zones")) {
            let Some(action) = z.pointer("/role/action").and_then(Value::as_str) else {
                continue;
            };
            let off = [0, 1].map(|i| number(z.get("offset").and_then(|o| o.get(i)), 0.0));
            let side = |k: &str| number(z.pointer("/shape/rect").and_then(|r| r.get(k)), 48.0);
            let radius = z.pointer("/shape/circle/radius").and_then(Value::as_f64);
            let [zw, zh] = radius.map_or_else(|| ["w", "h"].map(side), |r| [2.0 * r; 2]);
            let at = match z
                .get("anchor")
                .and_then(Value::as_str)
                .unwrap_or("bottom_left")
            {
                "top_left" => [0.0, 0.0],
                "top_right" => [w, 0.0],
                "bottom_right" => [w, h],
                "top" => [w / 2.0, 0.0],
                "bottom" => [w / 2.0, h],
                "left" => [0.0, h / 2.0],
                "right" => [w, h / 2.0],
                _ => [0.0, h],
            };
            let center = [at[0] + off[0], at[1] + off[1]];
            out.push((
                action.to_string(),
                [center[0] - zw / 2.0, center[1] - zh / 2.0, zw, zh],
            ));
        }
    }
    out
}
