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
