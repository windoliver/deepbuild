use deep_canvas::cost::Terms;
use deep_canvas::registry::PassOn;
use deep_canvas_scene3d::passes::{drawn, shadow_map};
use serde_json::Value;

use super::{ARC, CHECKS, EDGES, GLOW, GRID, HAZE, OUTLINE, SHADOW, SPARKS, STROKES, WAVE_FIELD};

const CHAIN_TARGET_BYTES_PER_PX: f64 = 8.0;
const HALF_TARGET_BYTES_PER_PX: f64 = CHAIN_TARGET_BYTES_PER_PX / 4.0;

pub const STROKES_NS_PER_PX: f64 = 0.05;
pub const EDGES_NS_PER_PX: f64 = 0.14;
pub const CHECKS_NS_PER_PX: f64 = 0.01;

pub fn declared(pass: &str) -> Option<Terms> {
    let measured = |op: &str| {
        crate::shipped::EFFECT_MEASURED_NS_PER_PX
            .iter()
            .find(|(name, _)| *name == op)
            .map(|(_, ns)| *ns)
    };
    Some(match pass {
        STROKES => Terms::declared(STROKES_NS_PER_PX, 0.0, 0.0),
        EDGES => Terms::declared(EDGES_NS_PER_PX, 0.0, CHAIN_TARGET_BYTES_PER_PX),
        WAVE_FIELD => Terms::declared(measured("wave_field@1")?, 0.0, HALF_TARGET_BYTES_PER_PX),
        ARC => Terms::declared(measured("arc@1")?, 0.0, HALF_TARGET_BYTES_PER_PX),
        CHECKS => Terms::declared(CHECKS_NS_PER_PX, 0.0, CHAIN_TARGET_BYTES_PER_PX),
        HAZE => Terms::declared(measured("plume.haze@1")?, 0.0, CHAIN_TARGET_BYTES_PER_PX),
        _ => return None,
    })
}

pub fn on(pass: &str) -> Option<PassOn> {
    let on: PassOn = match pass {
        GRID => |_, look| look.pointer("/ground_3d/kind").and_then(Value::as_str) == Some("grid"),
        SHADOW => shadow_map,
        STROKES => |_, look| look.get("strokes").is_some_and(Value::is_object),
        EDGES => |_, look| look.get("edges").is_some_and(Value::is_object),
        SPARKS => |doc, _| {
            drawn(doc).any(|i| {
                matches!(kind(i), "particles@1" | "particles.stepped@1")
                    || effect(i, "plume")
                    || effect(i, "airflow")
            })
        },
        WAVE_FIELD => |doc, _| drawn(doc).any(|i| effect(i, "wave_field")),
        ARC => |doc, _| drawn(doc).any(|i| effect(i, "arc")),
        GLOW => |_, look| look.get("bloom").is_some_and(Value::is_object),
        HAZE => |doc, _| {
            drawn(doc).any(|i| {
                effect(i, "plume")
                    && i.pointer("/params/plume/haze/strength")
                        .and_then(Value::as_f64)
                        .is_some_and(|s| s > 0.0)
            })
        },
        OUTLINE | CHECKS => |_, _| false,
        _ => return None,
    };
    Some(on)
}

fn kind(item: &Value) -> &str {
    item.get("kind").and_then(Value::as_str).unwrap_or("")
}

fn effect(item: &Value, of: &str) -> bool {
    kind(item) == "effect@1" && item.pointer("/params/kind").and_then(Value::as_str) == Some(of)
}

#[cfg(test)]
mod tests {
    use deep_canvas::cost::{estimate, Coefficients};
    use deep_canvas::registry::{BuildSet, Registry};
    use serde_json::{json, Value};

    use crate::module::SPARKS;

    fn puffs(count: u64, size: Value, resolution: &str) -> Value {
        json!({
            "format": 1, "profile": "scene", "size": [1920, 1080], "camera": "cam",
            "requires": {"modules": {"scene3d": "^1", "effects": "^1"}},
            "items": {
                "cam": {"kind": "camera@1", "params": {"projection": "orthographic",
                    "target": [0, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 20},
                    "view_width": 8}},
                "anchor": {"kind": "mark.box@1", "params": {"size": [0.01, 0.01, 0.01]}},
                "puffs": {"kind": "particles@1", "params": {"count": count,
                    "emit": {"anchor": "anchor", "shape": "point", "rate": 80, "span": 0.1},
                    "life": [100, 100], "size": size, "opacity": 0.1, "draw": "puff",
                    "resolution": resolution, "seed": 5876}}
            }
        })
    }

    fn particles_pass_ns(doc: &Value) -> f64 {
        let sealed = Registry::new(BuildSet::Full)
            .with(deep_canvas_motion::module::module())
            .with(deep_canvas_scene3d::module::module())
            .with(crate::module::module())
            .seal()
            .expect("scene3d and effects seal");
        let mut terms: serde_json::Map<String, Value> = sealed
            .modules
            .iter()
            .flat_map(|m| &m.shapes.passes)
            .map(|pass| (pass.name.clone(), json!({})))
            .collect();
        terms.insert(SPARKS.into(), json!({"ns_per_covered_px": 1.0}));
        let file = json!({"build": {"profile": "release"}, "terms": terms});
        let coefficients = Coefficients::read(&file.to_string()).expect("a release file reads");
        let e = estimate(doc, &sealed, &coefficients);
        let pass = e.passes.iter().find(|p| p.id == SPARKS);
        pass.expect("the particles pass is charged").gpu_ns
    }

    #[test]
    fn the_particles_pass_is_charged_each_sprite_s_covered_pixels_clipped_to_the_frame() {
        assert_eq!(
            particles_pass_ns(&puffs(1, json!(100), "full")),
            100.0 * 100.0
        );
        assert_eq!(
            particles_pass_ns(&puffs(8, json!(100), "full")),
            8.0 * 100.0 * 100.0
        );
        assert_eq!(
            particles_pass_ns(&puffs(8, json!(2400), "full")),
            8.0 * 1920.0 * 1080.0
        );
    }

    #[test]
    fn a_half_resolution_puff_covers_a_quarter_of_its_full_resolution_pixels() {
        assert_eq!(
            particles_pass_ns(&puffs(4, json!(100), "half")),
            4.0 * 50.0 * 50.0
        );
    }

    #[test]
    fn a_sprite_that_grows_over_its_life_is_charged_its_largest_size() {
        let keys = json!([{"at": 0, "value": 10}, {"at": 1, "value": 30}]);
        assert_eq!(
            particles_pass_ns(&puffs(2, keys, "full")),
            2.0 * 30.0 * 30.0
        );
    }
}
