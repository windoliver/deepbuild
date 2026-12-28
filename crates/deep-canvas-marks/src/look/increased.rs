use std::collections::BTreeMap;

use serde_json::{Map, Value};

use super::{
    contrast, object, over, role_color, surfaces, Increased, Look, Refusal, Rgba, INCREASED_FLOOR,
    INK_TIERS,
};
use crate::scene::Palette;

pub(super) fn increased(
    def: &Map<String, Value>,
    themes: [(&Palette, &BTreeMap<String, Rgba>); 2],
) -> Result<Option<Increased>, Refusal> {
    let Some(given) = object(def.get("increase_contrast"), "increase_contrast")? else {
        return Ok(None);
    };
    let bad = |path: &str| Refusal::Bad(format!("increase_contrast/{path}"));
    if let Some(key) = given
        .keys()
        .find(|k| !["roles", "edge", "ring"].contains(&k.as_str()))
    {
        return Err(bad(key));
    }
    let given_role = |role: &str| {
        themes
            .iter()
            .all(|(palette, alpha)| role_color(palette, alpha, role).is_some())
    };
    let mut roles = BTreeMap::new();
    for (role, drawn) in object(given.get("roles"), "increase_contrast/roles")?
        .into_iter()
        .flatten()
    {
        match drawn.as_str() {
            Some(drawn) if given_role(role) && given_role(drawn) => {
                roles.insert(role.clone(), drawn.to_owned());
            }
            _ => return Err(bad(&format!("roles/{role}"))),
        }
    }
    let edge = given
        .get("edge")
        .and_then(Value::as_str)
        .filter(|edge| given_role(edge))
        .ok_or_else(|| bad("edge"))?
        .to_owned();
    let ring = given
        .get("ring")
        .and_then(Value::as_f64)
        .filter(|r| r.is_finite() && *r > 0.0)
        .ok_or_else(|| bad("ring"))?;
    Ok(Some(Increased { roles, edge, ring }))
}

pub fn ink_pairs(look: &Look) -> Vec<(&'static str, &'static str, &'static str, f64)> {
    let mut out = Vec::new();
    for (theme, palette, alpha) in [
        ("light", &look.light, &look.light_alpha),
        ("dark", &look.dark, &look.dark_alpha),
    ] {
        let surfaces = surfaces(palette, alpha);
        for (role, ..) in INK_TIERS {
            let Some(ink) = role_color(palette, alpha, role) else {
                continue;
            };
            for (on, surface) in &surfaces {
                out.push((theme, role, *on, contrast(over(ink, *surface), *surface)));
            }
        }
    }
    out
}

pub fn increased_contrast(look: &Look) -> Result<(), Refusal> {
    let text = INK_TIERS
        .iter()
        .filter(|(_, floor, _)| *floor > 0.0)
        .map(|(role, ..)| *role);
    for (theme, palette, alpha) in [
        ("light", &look.light, &look.light_alpha),
        ("dark", &look.dark, &look.dark_alpha),
    ] {
        let surfaces = surfaces(palette, alpha);
        for role in std::iter::once("ink").chain(text.clone()) {
            let drawn = look
                .increased
                .as_ref()
                .and_then(|i| i.roles.get(role))
                .map_or(role, String::as_str);
            let Some(tier) = role_color(palette, alpha, drawn) else {
                continue;
            };
            for (on, surface) in &surfaces {
                let ratio = contrast(over(tier, *surface), *surface);
                if ratio < INCREASED_FLOOR {
                    return Err(Refusal::IncreasedContrast {
                        theme,
                        role,
                        on,
                        ratio,
                    });
                }
            }
        }
    }
    Ok(())
}
