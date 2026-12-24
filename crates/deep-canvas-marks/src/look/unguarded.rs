use serde_json::Value;

use super::{
    drawing_of, drawn_fields, fonts, light_roles, theme, type_of, Look, Refusal, DATA_DISTANCE,
};

pub fn unguarded(def: &Value, bundled: &[&str]) -> Result<Look, Refusal> {
    light_roles(def, bundled)?;
    let def = def.as_object().ok_or_else(|| Refusal::Bad(String::new()))?;
    drawn_fields(def)?;
    let fonts = fonts(def, bundled)?;
    let (light, light_alpha, light_oklab, light_fonts) = theme(def, "light")?;
    let (dark, dark_alpha, dark_oklab, dark_fonts) = theme(def, "dark")?;
    Ok(Look {
        light_type: type_of(def, &fonts, &light_fonts)?,
        dark_type: type_of(def, &fonts, &dark_fonts)?,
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
