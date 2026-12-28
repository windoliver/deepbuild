use deep_canvas_motion::program::{Planted, Program};
use deep_canvas_motion::shots::{posed, posed_in, At, Pose};
use serde_json::{json, Value};

const S: i64 = 705_600_000;
const T: i64 = S;
const EARLY: i64 = T - S / 96;

fn film(join: Value) -> Value {
    json!({
        "transport": {"span": "2s", "frame_rate": "24/1"},
        "camera": "cam",
        "items": {"cam": {"kind": "camera@1", "params": {"projection": "perspective", "target": [0, 0, 0],
            "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "fov": 40}}},
        "shots": {
            "a": {"start": "0s", "end": "1s", "camera": "cam", "move": "hold", "target": [-10, 0, 0], "orbit": {"distance": 10}},
            "b": {"start": "1s", "end": "2s", "camera": "cam", "move": "push", "target": [10, 0, 0], "orbit": {"distance": 10}, "join": join},
        },
    })
}

fn target(doc: &Value) -> Vec<f64> {
    doc["items"]["cam"]["params"]["target"]
        .as_array()
        .expect("a posed target")
        .iter()
        .map(|v| v.as_f64().expect("a number"))
        .collect()
}

#[test]
fn a_sample_before_a_hard_cut_poses_the_incoming_shot() {
    let doc = film(json!("cut"));
    assert_eq!(target(&posed(&doc, EARLY).unwrap()), [-10.0, 0.0, 0.0]);
    let sampled = posed_in(&doc, T, EARLY).unwrap();
    assert_eq!(target(&sampled), [10.0, 0.0, 0.0]);
    assert_eq!(
        sampled["items"]["cam"]["params"]["position"],
        posed(&doc, T).unwrap()["items"]["cam"]["params"]["position"],
        "before its start the incoming shot holds its first pose"
    );
    let program = Program::compile(doc.as_object().unwrap()).unwrap();
    let plan = program.shots.as_deref().unwrap();
    let keyed = |_: usize| -> Option<Pose> { None };
    let at = At {
        reduced: false,
        planted: Planted::None,
        indexed: None,
        keyed: &keyed,
    };
    let subs = plan.blur(0, T, &at, 180.0, 8);
    assert_eq!(subs.len(), 8);
    for (ts, shot, pose) in subs {
        assert_eq!(shot.map(|s| plan.shots[s].id.as_str()), Some("b"), "{ts}");
        assert_eq!(pose.target, [10.0, 0.0, 0.0], "{ts}");
    }
}

#[test]
fn a_glide_keeps_the_pose_shown_at_each_sample() {
    let doc = film(json!({"glide": {}}));
    assert_eq!(posed_in(&doc, T, EARLY), posed(&doc, EARLY));
    assert_eq!(
        target(&posed_in(&doc, T, EARLY).unwrap()),
        [-10.0, 0.0, 0.0]
    );
}

#[test]
fn a_flat_camera_stays_flat_when_its_shot_poses_it() {
    let doc = json!({
        "transport": {"span": "2s", "frame_rate": "24/1"},
        "camera": "cam",
        "items": {"cam": {"kind": "camera@1", "params": {"projection": "orthographic", "target": [960, 540, 0], "view_width": 1920}}},
        "shots": {"all": {"start": "0s", "end": "2s", "camera": "cam", "move": "hold", "target": [100, 50, 0]}},
    });
    let posed = posed(&doc, T).unwrap();
    let params = &posed["items"]["cam"]["params"];
    assert_eq!(target(&posed), [100.0, 50.0, 0.0]);
    assert_eq!(params.get("position"), None, "{params}");
}
