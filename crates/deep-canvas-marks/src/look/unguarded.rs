use serde_json::{Map, Value};

use super::{
    drawing_of, drawn_fields, fonts, light_roles, role_map, theme, type_of, Look, Refusal,
    DATA_DISTANCE, DIFF_MARKS,
};
use crate::code::CLASSES;
use crate::scene::{Palette, Type};

pub fn light_type(def: &Value, bundled: &[&str]) -> Result<Type, Refusal> {
    let Value::Object(def) = def else {
        return Err(Refusal::Bad(String::new()));
    };
    let fonts = fonts(def, bundled)?;
    let (light, .., font_roles) = theme(def, "light")?;
    let ty = type_of(def, &fonts, &font_roles)?;
    Ok(with_code_roles(def, ty, [&light; 2]))
}

fn with_code_roles(def: &Map<String, Value>, ty: Type, themes: [&Palette; 2]) -> Type {
    let roles = |field, names: &[&str]| role_map(def, field, names, themes).unwrap_or_default();
    Type {
        code: roles("code", &CLASSES),
        diff: roles("diff", &DIFF_MARKS),
        ..ty
    }
}

pub fn unguarded(def: &Value, bundled: &[&str]) -> Result<Look, Refusal> {
    light_roles(def, bundled)?;
    let def = def.as_object().ok_or_else(|| Refusal::Bad(String::new()))?;
    drawn_fields(def)?;
    let fonts = fonts(def, bundled)?;
    let (light, light_alpha, light_oklab, light_fonts) = theme(def, "light")?;
    let (dark, dark_alpha, dark_oklab, dark_fonts) = theme(def, "dark")?;
    let ty = |font_roles| {
        let ty = type_of(def, &fonts, font_roles);
        ty.map(|ty| with_code_roles(def, ty, [&light, &dark]))
    };
    Ok(Look {
        light_type: ty(&light_fonts)?,
        dark_type: ty(&dark_fonts)?,
        light,
        dark,
        light_alpha,
        dark_alpha,
        light_oklab,
        dark_oklab,
        light_fonts,
        dark_fonts,
        data_distance: DATA_DISTANCE,
        drawing: drawing_of(def),
        ..Look::default()
    })
}
