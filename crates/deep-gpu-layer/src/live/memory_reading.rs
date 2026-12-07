use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::surface::Path;
use serde_json::{json, Value};

use super::admit;

fn every_pass_at(size: [u32; 2], time_gate: bool) -> Result<(), Vec<Value>> {
    let evidence: Value =
        serde_json::from_str(include_str!("../../../../docs/evidence/1903/envelope.json"))
            .expect("the #1903 evidence");
    let look: Value = serde_json::from_str(include_str!(
        "../../../../tests/acceptance/1903/fixtures/look.json"
    ))
    .expect("the #1903 look");
    let look = crate::flat::CallLook::of(Look3::read(&look).expect("a look"), &Value::Null);
    let mut scene = evidence["scene"].clone();
    scene["size"] = json!(size);
    admit(
        scene,
        "agent:alpha",
        "01jb3790000000000000000000",
        Some(size),
        &look,
        0,
        Path::Copy,
        &mut Labels::new(),
        None,
        None,
        None,
        time_gate,
    )
    .map(|_| ())
}

fn over_at(issues: &[Value], path: &str) -> bool {
    issues
        .iter()
        .any(|i| i["code"] == "over_budget" && i["path"] == path)
}

#[test]
fn the_every_pass_scene_past_its_time_estimate_is_refused_with_the_gate_and_admitted_for_a_memory_reading(
) {
    let gated = every_pass_at([2560, 1600], true).expect_err("the gate refuses the scene");
    assert!(over_at(&gated, "budget"), "{gated:?}");
    let read = every_pass_at([2560, 1600], false);
    assert!(read.is_ok(), "a memory reading is refused: {read:?}");
}

#[test]
fn a_memory_reading_still_refuses_a_size_past_its_class_memory() {
    let issues = every_pass_at([3456, 2234], false).expect_err("the full screen is refused");
    assert!(over_at(&issues, "size"), "{issues:?}");
    assert!(!over_at(&issues, "budget"), "{issues:?}");
}
