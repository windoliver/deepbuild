use deep_canvas::cost::Terms;
use deep_canvas::registry::PassOn;
use serde_json::{Map, Value};

use crate::clusters::CELLS;
use crate::mapped_lens::bends;
use crate::module::{
    AO_PASS, CASCADE_PASS, COLORED_PASS, CULL_PASS, DATA_VOLUME_PASS, DOF_PASS, FILL_PASS,
    FLARE_PASS, FROXEL_PASS, GEOMETRY_PASS, HELD_PASS, INSET_UNLIT_PASS, INSET_VIEW_PASS,
    LENS_RESAMPLE_PASS, LOCAL_SHADOW_PASS, LOCAL_TONE_PASS, MIRROR_PASS, OBJECT_ID_PASS,
    PYRAMID_PASS, SHADOW_PASS, SHAFTS_PASS, VOLUME_PASS, WATER_PASS,
};

const CULLED_ITEMS: usize = 256;
const CLUSTER_CELL_NS: f64 = 16.0;

pub const CULL: Terms = Terms::declared(0.0, 10_000.0, 0.0);
pub const PYRAMID: Terms = Terms::declared(0.186, 0.0, 4.0 * 4.0 / 3.0);
pub const LIGHT_CLUSTERS: Terms = Terms::declared(0.0, CLUSTER_CELL_NS * CELLS as f64, 0.0);
pub const AO: Terms = Terms::declared(0.6, 0.0, (4.0 + 8.0 + 4.0 + 4.0) / 4.0);
pub const SHADOW: Terms = Terms::declared(0.05, 0.0, 2.0);
pub const CASCADE: Terms = Terms::declared(0.05, 0.0, 2.0 * 4.0);
pub const LOCAL_SHADOW: Terms = Terms::declared(0.05, 0.0, 2.0);
pub const COLORED: Terms = Terms::declared(0.05, 0.0, 8.0 * 5.0);
pub const OBJECT_ID: Terms = Terms::declared(0.01, 0.0, 0.0);
pub const MIRROR: Terms = Terms::declared(0.5, 0.0, 80.0 / 4.0);
pub const WATER: Terms = Terms::declared(0.3, 0.0, 8.0 + 8.0);
pub const SHAFTS: Terms = Terms::declared(0.5, 0.0, 2.0 + 8.0);
pub const FROXELS: Terms = Terms::declared(0.2, 0.0, 16.0 * 2.0);
pub const VOLUMES: Terms = Terms::declared(0.6, 0.0, 4.0 + 8.0 + 8.0);
pub const DATA_VOLUME: Terms = Terms::declared(0.6, 0.0, 4.0);
pub const LENS_RESAMPLE: Terms = Terms::declared(0.1, 0.0, 8.0 + 4.0 + 4.0);
pub const DOF: Terms = Terms::declared(0.4, 0.0, 8.0 + 8.0 + 12.0);
pub const HELD: Terms = Terms::declared(0.35, 0.0, 0.0);
pub const INSET_VIEW: Terms = Terms::declared(0.5, 0.0, 80.0);
pub const INSET_UNLIT: Terms = Terms::declared(0.05, 0.0, 0.0);
pub const FLARE: Terms = Terms::declared(0.1, 0.0, 0.0);
pub const LOCAL_TONE: Terms = Terms::declared(0.15, 0.0, 8.0 + 2.0 / 3.0);

pub const ON_THE_FLAT_VIEW: [&str; 9] = [
    PYRAMID_PASS,
    AO_PASS,
    GEOMETRY_PASS,
    OBJECT_ID_PASS,
    MIRROR_PASS,
    WATER_PASS,
    SHAFTS_PASS,
    VOLUME_PASS,
    DATA_VOLUME_PASS,
];

pub fn declared(pass: &str) -> Option<Terms> {
    Some(match pass {
        CULL_PASS => CULL,
        PYRAMID_PASS => PYRAMID,
        FILL_PASS => LIGHT_CLUSTERS,
        AO_PASS => AO,
        SHADOW_PASS => SHADOW,
        CASCADE_PASS => CASCADE,
        LOCAL_SHADOW_PASS => LOCAL_SHADOW,
        COLORED_PASS => COLORED,
        OBJECT_ID_PASS => OBJECT_ID,
        MIRROR_PASS => MIRROR,
        WATER_PASS => WATER,
        SHAFTS_PASS => SHAFTS,
        FROXEL_PASS => FROXELS,
        VOLUME_PASS => VOLUMES,
        DATA_VOLUME_PASS => DATA_VOLUME,
        LENS_RESAMPLE_PASS => LENS_RESAMPLE,
        DOF_PASS => DOF,
        HELD_PASS => HELD,
        INSET_VIEW_PASS => INSET_VIEW,
        INSET_UNLIT_PASS => INSET_UNLIT,
        FLARE_PASS => FLARE,
        LOCAL_TONE_PASS => LOCAL_TONE,
        _ => return None,
    })
}

pub fn on(pass: &str) -> Option<PassOn> {
    let on: PassOn = match pass {
        CULL_PASS | PYRAMID_PASS => |doc, _| culled(doc),
        FILL_PASS => |doc, _| drawn(doc).any(|i| kind(i).starts_with("light.") && flag(i, "fill")),
        AO_PASS => |doc, look| {
            look.get("ao").is_some_and(Value::is_object)
                || (policy(doc).is_some_and(|p| p.contact.is_some()) && sun_shadows(doc, look))
        },
        SHADOW_PASS => |doc, look| shadow_map(doc, look),
        CASCADE_PASS => |doc, look| cascaded(doc, look),
        LOCAL_SHADOW_PASS => |doc, _| local_shadows(doc),
        COLORED_PASS => |doc, look| {
            cascaded(doc, look)
                && drawn(doc).any(|i| {
                    kind(i) == "material@1"
                        && param(i, "shadow").and_then(Value::as_str) == Some("colored")
                })
        },
        MIRROR_PASS => |doc, _| surfaced(doc, "mirror") || surfaced(doc, "water"),
        WATER_PASS => |doc, _| surfaced(doc, "water"),
        SHAFTS_PASS => |doc, _| {
            sky(doc).is_some_and(|s| present(param(s, "shafts")) && !present(param(s, "froxels")))
                && drawn(doc).any(|i| kind(i).starts_with("light.") && flag(i, "shadow"))
        },
        FROXEL_PASS => |doc, _| drawn_in(doc) && froxels(doc),
        VOLUME_PASS => {
            |doc, _| drawn_in(doc) && (froxels(doc) || drawn(doc).any(|i| kind(i) == "volume@1"))
        }
        DATA_VOLUME_PASS => |doc, _| {
            drawn_in(doc)
                && drawn(doc).any(|i| {
                    kind(i) == "volume@1"
                        && param(i, "kind").and_then(Value::as_str) == Some("data")
                })
        },
        LENS_RESAMPLE_PASS => |doc, _| bends(doc),
        DOF_PASS => |doc, _| drawn(doc).any(|i| effect(i) == Some("dof")),
        HELD_PASS => |doc, _| crate::held::holds(doc),
        INSET_VIEW_PASS => {
            |doc, _| drawn(doc).any(|i| kind(i) == "inset@1" && present(param(i, "view")))
        }
        INSET_UNLIT_PASS => |doc, _| drawn(doc).any(unlit_inset),
        FLARE_PASS => |doc, _| {
            drawn(doc).any(|i| {
                kind(i) == "effect@1"
                    && matches!(effect(i), None | Some("flare"))
                    && param(i, "flare").is_some_and(Value::is_object)
            })
        },
        LOCAL_TONE_PASS => |_, look| {
            crate::look::Local::read(look.get("local"))
                .ok()
                .flatten()
                .is_some_and(|l| !l.is_identity())
        },
        _ => return None,
    };
    Some(on)
}

pub fn drawn(doc: &Value) -> impl Iterator<Item = &Value> {
    doc.get("items")
        .and_then(Value::as_object)
        .into_iter()
        .flat_map(Map::values)
        .filter(|i| i.get("visible") != Some(&Value::Bool(false)))
}

pub fn shadow_map(doc: &Value, look: &Value) -> bool {
    sun_shadows(doc, look) && !surfaced_at_all(doc)
}

pub fn cascaded(doc: &Value, look: &Value) -> bool {
    sun_shadows(doc, look) && surfaced_at_all(doc)
}

fn sun_shadows(doc: &Value, look: &Value) -> bool {
    let suns = || drawn(doc).filter(|i| kind(i) == "light.sun@1");
    match suns().next() {
        Some(_) => suns().any(|sun| flag(sun, "shadow")),
        None => {
            !drawn(doc).any(|i| kind(i).starts_with("light."))
                && look.get("basis").and_then(Value::as_str) == Some("drawing")
                && present(look.pointer("/light/cast"))
        }
    }
}

fn surfaced_at_all(doc: &Value) -> bool {
    drawn(doc).any(|i| {
        (kind(i) != "material@1" && present(i.get("material")))
            || (kind(i) == "inset@1" && !present(param(i, "project")))
    })
}

fn surfaced(doc: &Value, key: &str) -> bool {
    drawn(doc)
        .filter_map(|i| material_of(doc, i))
        .any(|m| param(m, key).is_some_and(Value::is_object))
}

fn material_of<'a>(doc: &'a Value, item: &Value) -> Option<&'a Value> {
    let name = item.get("material")?.as_str()?;
    doc.get("items")?
        .get(name)
        .filter(|m| kind(m) == "material@1")
}

fn culled(doc: &Value) -> bool {
    let elements = |i: &Value| {
        i.get("params")
            .and_then(Value::as_object)
            .into_iter()
            .flat_map(Map::values)
            .filter_map(|v| match v.get("array").and_then(Value::as_str) {
                Some(name) => doc.pointer(&format!("/arrays/{name}"))?.as_array(),
                None => v.as_array(),
            })
            .map(Vec::len)
            .max()
            .unwrap_or(0)
    };
    drawn(doc).any(|i| {
        (kind(i) == "instance@1" && elements(i) > CULLED_ITEMS) || kind(i) == "gpu.compute@1"
    }) || drawn(doc).filter(|i| kind(i).starts_with("mark.")).count() > CULLED_ITEMS
}

fn local_shadows(doc: &Value) -> bool {
    let Some(p) = policy(doc) else {
        return false;
    };
    let shadowed =
        |kinds: &[&str]| drawn(doc).any(|i| kinds.contains(&kind(i)) && flag(i, "shadow"));
    p.tiles
        || (p.spots > 0 && shadowed(&["light.spot@1"]))
        || (p.points > 0 && shadowed(&["light.point@1", "light.area@1"]))
}

fn policy(doc: &Value) -> Option<crate::light::Shadowing> {
    crate::sets::policy(doc.as_object()?).ok()
}

fn unlit_inset(item: &Value) -> bool {
    let Some(project) = param(item, "project").filter(|p| p.is_object()) else {
        return false;
    };
    kind(item) == "inset@1"
        && match project.get("shading").and_then(Value::as_str) {
            Some("unlit") => true,
            None | Some("auto") => param(item, "content")
                .and_then(Value::as_object)
                .is_some_and(|c| {
                    c.values()
                        .any(|e| e.pointer("/role") == Some(&Value::from("data")))
                }),
            _ => false,
        }
}

fn sky(doc: &Value) -> Option<&Value> {
    drawn(doc).find(|i| kind(i) == "sky@1")
}

fn froxels(doc: &Value) -> bool {
    let named = |s: &Value| param(s, "froxels").is_some_and(Value::is_object);
    sky(doc).is_some_and(named)
        || drawn(doc).any(|i| {
            kind(i) == "volume@1"
                && matches!(param(i, "kind").and_then(Value::as_str), None | Some("fog"))
        })
}

fn drawn_in(doc: &Value) -> bool {
    deep_canvas::budget::of(doc).map(|(c, _)| c.name()) != Some("core_view")
}

fn effect(item: &Value) -> Option<&str> {
    (kind(item) == "effect@1")
        .then(|| param(item, "kind").and_then(Value::as_str))
        .flatten()
}

fn kind(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

fn param<'a>(item: &'a Value, key: &str) -> Option<&'a Value> {
    item.get("params")?.get(key)
}

fn flag(item: &Value, key: &str) -> bool {
    param(item, key).and_then(Value::as_bool) == Some(true)
}

fn present(v: Option<&Value>) -> bool {
    v.is_some_and(|v| !v.is_null())
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    #[test]
    fn the_cascade_pass_is_charged_when_a_later_sun_alone_asks_for_a_shadow() {
        let sun = |shadow: bool| json!({"kind": "light.sun@1", "params": {"shadow": shadow}});
        let doc = json!({"items": {
            "a": sun(false),
            "b": sun(true),
            "post": {"kind": "mark.box@1", "material": "grey"},
        }});
        let on = super::on(crate::module::CASCADE_PASS).expect("the cascade pass is declared");
        assert!(on(&doc, &json!({})));
    }
}
