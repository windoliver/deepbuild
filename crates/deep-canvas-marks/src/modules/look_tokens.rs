use std::collections::BTreeMap;

use serde_json::{json, Map, Value};

use crate::scene::{self, Palette};

pub fn tokens(palette: &Palette) -> BTreeMap<String, Value> {
    palette
        .iter()
        .map(|(role, rgb)| (role.clone(), json!(rgb)))
        .collect()
}

pub const TYPE_TOKEN: &str = "type";

pub const THEME_TOKEN: &str = "theme";

pub fn look_tokens(look: &crate::look::Look, theme: &str) -> BTreeMap<String, Value> {
    let (palette, role_fonts, ty) = match theme {
        "dark" => (&look.dark, &look.dark_fonts, &look.dark_type),
        _ => (&look.light, &look.light_fonts, &look.light_type),
    };
    let mut out = tokens(palette);
    let bundled = scene::Type::default();
    let fonts: Map<String, Value> = role_fonts
        .keys()
        .filter_map(|role| {
            let family = ty.family(role)?;
            (bundled.family(role) != Some(family)).then(|| (role.clone(), json!(family)))
        })
        .collect();
    let fallback = &ty.fallback;
    if !fonts.is_empty() || !fallback.is_empty() {
        out.insert(
            TYPE_TOKEN.into(),
            json!({ "fonts": fonts, "fallback": fallback }),
        );
    }
    if theme == "dark" {
        out.insert(THEME_TOKEN.into(), json!(theme));
    }
    out
}

pub fn theme_of(tokens: &BTreeMap<String, Value>) -> &str {
    tokens
        .get(THEME_TOKEN)
        .and_then(Value::as_str)
        .unwrap_or("light")
}

pub(super) fn type_of(tokens: &BTreeMap<String, Value>) -> scene::Type {
    let mut ty = scene::Type::default();
    let fonts = tokens
        .get(TYPE_TOKEN)
        .and_then(|t| t.get("fonts"))
        .and_then(Value::as_object);
    let face = |f: &Value| {
        let f = f.as_str()?;
        deep_text::FACES.iter().find(|face| face.family == f)
    };
    for (role, family) in fonts.into_iter().flatten() {
        if let Some(face) = face(family) {
            ty.fonts.insert(role.clone(), face.family);
        }
    }
    let fallback = tokens.get(TYPE_TOKEN).and_then(|t| t.get("fallback"));
    let fallback = fallback.and_then(Value::as_array).into_iter().flatten();
    ty.fallback = fallback
        .filter_map(|f| face(f).map(|face| face.family))
        .collect();
    ty
}
