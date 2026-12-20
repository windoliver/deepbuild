use deep_canvas_marks::look::{self, Look};
use deep_canvas_marks::scene::Palette;
use serde_json::{json, Value};

use super::roles;

pub(crate) fn look_answer(look: &Look, def: Value) -> Value {
    let oklab = |m: &std::collections::BTreeMap<String, [f64; 3]>| {
        Value::Object(m.iter().map(|(r, l)| (r.clone(), json!(l))).collect())
    };
    let contrast: Vec<Value> = look::ink_pairs(look)
        .into_iter()
        .map(|(theme, role, on, ratio)| json!({"theme": theme, "role": role, "on": on, "ratio": ratio}))
        .collect();
    json!({"ok": true, "look": def, "roles": roles(look),
           "oklab": {"light": oklab(&look.light_oklab), "dark": oklab(&look.dark_oklab)},
           "contrast": contrast})
}

pub(crate) fn under_more_contrast(mut look: Look) -> Look {
    let Some(increased) = look.increased.clone() else {
        return look;
    };
    for (palette, alpha) in [
        (&mut look.light, &mut look.light_alpha),
        (&mut look.dark, &mut look.dark_alpha),
    ] {
        for (role, drawn) in &increased.roles {
            let opaque = palette.get(drawn).copied();
            let blended = alpha.get(drawn).copied();
            palette.remove(role);
            alpha.remove(role);
            if let Some(color) = opaque {
                palette.insert(role.clone(), color);
            } else if let Some(color) = blended {
                alpha.insert(role.clone(), color);
            }
        }
    }
    look
}

pub(crate) fn any_roles(value: &Value, palette: &mut Palette) {
    match value {
        Value::Object(map) => {
            for (k, v) in map {
                if let ("role", Value::String(r)) = (k.as_str(), v) {
                    palette.insert(r.clone(), [0, 0, 0]);
                }
                any_roles(v, palette);
            }
        }
        Value::Array(list) => list.iter().for_each(|v| any_roles(v, palette)),
        _ => {}
    }
}
