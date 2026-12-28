mod deep_gpu_run;

use std::time::Duration;

use deep_gpu::wait::{WAIT_FREE_LIMIT, WAIT_FREE_RETRIES};
use serde_json::{json, Value};

use deep_gpu_run::{reason_of, replies_within, Folder};

const ID: &str = "#1414.b42cbc62";
const MARGIN: Duration = Duration::from_secs(180);

fn scene() -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "One box", "description": "A box under a camera, for a frame loop.",
        "size": [160, 90], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                    "params": {"projection": "perspective", "position": [0, 2, 8], "target": [0, 0, 0], "fov": 40}},
            "block": {"id": "block", "name": "block", "order": "a1", "kind": "mark.box@1",
                      "params": {"size": [2, 1, 1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0.5, 0]}}
        }
    })
}

#[test]
fn ac7_a_frame_loop_whose_slot_never_frees_ends_with_an_error_naming_wait_free_after_its_retry_limit() {
    let out = Folder::new("slot-never-frees");
    let doc = out.0.join("scene.json");
    std::fs::write(&doc, scene().to_string()).expect("the scene is written");
    let look = deep_canvas_marks::look::shipped("clean").expect("the clean look");
    let call = json!({"call": "view3d", "doc": doc, "look": look, "size": [160, 90], "frames": 2});
    let within = WAIT_FREE_LIMIT * (WAIT_FREE_RETRIES + 1) + MARGIN;
    let replies = replies_within(
        ID,
        "slot_never_frees",
        &out.0,
        vec![call],
        within,
        "a view3d frame loop whose slot never frees must end after its wait_free retries",
    );
    let reason = reason_of(ID, &replies[0], "the view3d call whose slot never freed");
    assert!(
        reason.contains("wait_free"),
        "{ID}: the frame loop's error names wait_free; it says {reason:?}"
    );
}
