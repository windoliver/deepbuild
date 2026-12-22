use deep_canvas_motion::shots::posed;
use serde_json::{json, Value};

const HALF: i64 = 352_800_000;

#[test]
fn a_follow_rides_its_path_by_length_aimed_at_the_framed_target() {
    let doc = json!({
        "transport": {"span": "3s", "frame_rate": "24/1"},
        "camera": "cam",
        "items": {"cam": {"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0, 0],
            "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "fov": 40}}},
        "shots": {"ride": {"start": "0s", "end": "3s", "camera": "cam", "ease": "linear", "target": [1, 2, 3],
            "move": {"follow": [[0, 0, 10], [10, 0, 10], [10, 5, 10], [10, 5, 10]]}}},
    });
    let at = |halves: i64| -> [Value; 2] {
        let posed = posed(&doc, halves * HALF).expect("a posed frame");
        ["position", "target"].map(|k| posed["items"]["cam"]["params"][k].clone())
    };
    let aim = json!([1.0, 2.0, 3.0]);
    assert_eq!(at(0), [json!([0.0, 0.0, 10.0]), aim.clone()]);
    assert_eq!(at(2), [json!([5.0, 0.0, 10.0]), aim.clone()]);
    assert_eq!(at(5), [json!([10.0, 2.5, 10.0]), aim.clone()]);
    assert_eq!(at(6), [json!([10.0, 5.0, 10.0]), aim]);
}
