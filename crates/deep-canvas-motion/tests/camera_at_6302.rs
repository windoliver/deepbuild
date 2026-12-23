use deep_canvas_motion::program::Program;
use deep_canvas_motion::shots::camera_at;
use serde_json::{json, Value};

const SECOND: i64 = 705_600_000;

fn line(target: &str, from: f64, to: f64) -> Value {
    json!({"target": target, "type": "f32", "keys": {
        "a": {"t": "0s", "value": from, "interp": "linear"},
        "b": {"t": "2s", "value": to, "interp": "linear"}}})
}

fn scene(motion: Value) -> Value {
    let mut doc = json!({
        "format": 1, "profile": "scene", "size": [320, 200], "camera": "cam",
        "transport": {"span": "2s"},
        "items": {"cam": {"id": "cam", "kind": "camera@1", "name": "Camera", "order": "a0",
            "params": {"projection": "perspective", "position": [0, 0, 10],
                       "target": [0, 0, 0], "fov": 40}}}
    });
    for (section, value) in motion.as_object().expect("an object") {
        doc[section] = value.clone();
    }
    doc
}

fn position(doc: &Value, t: i64) -> Option<Value> {
    let program = Program::compile(doc.as_object()?).expect("the motion compiles");
    Some(camera_at(doc, t, &program)?["position"].clone())
}

#[test]
fn the_camera_at_t_is_what_its_channels_drivers_and_clips_write_there() {
    let still = scene(json!({"channels": {"lit": line("items/cam/params/exposure", 0.0, 1.0)}}));
    assert_eq!(position(&still, SECOND), None);
    let channels = scene(json!({"channels": {"x": line("items/cam/params/position/0", 0.0, 4.0)}}));
    assert_eq!(position(&channels, SECOND), Some(json!([2.0, 0, 10])));
    let drivers = scene(
        json!({"drivers": {"y": {"target": "items/cam/params/position/1",
        "expr": "t * 3", "vars": {"t": "time"}}}}),
    );
    assert_eq!(position(&drivers, SECOND), Some(json!([0, 3.0, 10])));
    let clips = scene(json!({
        "clips": {"swing": {"span": "2s", "slots": {"view": {"type": "camera@1", "required": true}},
            "channels": {"z": line("slot:view/params/position/2", 10.0, 20.0)}}},
        "placements": {"p": {"clip": "swing", "slots": {"view": "cam"}, "start": "0s"}}}));
    assert_eq!(position(&clips, SECOND), Some(json!([0, 0, 15.0])));
}
