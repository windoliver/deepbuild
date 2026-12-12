use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::Labels;
use deep_gpu::surface::Path;
use serde_json::{json, Value};

use super::admit;

#[test]
fn the_check_refuses_the_full_screen_every_pass_scene_naming_what_the_device_held() {
    let evidence: Value =
        serde_json::from_str(include_str!("../../../../docs/evidence/1903/envelope.json"))
            .expect("the #1903 evidence");
    let readings: Value =
        serde_json::from_str(include_str!("../../../../docs/evidence/4797/readings.json"))
            .expect("the #4797 readings");
    let reading = |i: usize| {
        let r = &readings[i];
        let px = r["pixels"][0].as_f64().zip(r["pixels"][1].as_f64());
        let px = px.map(|(w, h)| w * h).expect("its size");
        let peak = r["gpu_memory"]["peak_bytes"].as_f64();
        (px, peak.expect("the device's peak"))
    };
    let ((big_px, big), (small_px, small)) = (reading(0), reading(1));
    let full_px = 3456.0 * 2234.0;
    let held = (small + (big - small) * (full_px - small_px) / (big_px - small_px)) as u64;
    let look: Value = serde_json::from_str(include_str!(
        "../../../../tests/acceptance/1903/fixtures/look.json"
    ))
    .expect("the #1903 look");
    let look = crate::flat::CallLook::of(Look3::read(&look).expect("a look"), &Value::Null);
    let mut scene = evidence["scene"].clone();
    scene["size"] = readings[0]["pixels"].clone();
    let issues = admit(
        scene,
        "agent:alpha",
        "01jb3790000000000000000000",
        Some([3456, 2234]),
        &look,
        0,
        Path::Copy,
        &mut Labels::new(),
        None,
        None,
        None,
    )
    .map(|a| a.fit)
    .expect_err("the scene is refused at check");
    let over = issues
        .iter()
        .find(|i| i["code"] == "over_budget")
        .expect("an over_budget issue");
    assert_eq!(over["actual"]["size"], json!([3456, 2234]));
    let named = over["actual"]["gpu_bytes"].as_u64().expect("its bytes");
    assert!(
        named.abs_diff(held) * 10 <= held,
        "the check names {named} bytes, the device held {held}"
    );
}
