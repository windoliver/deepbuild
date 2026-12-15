use std::sync::Mutex;

use deep_canvas_motion::program::compiled;
use deep_canvas_scene3d::look::Look3;
use deep_canvas_scene3d::scene::{evaluate_any, placed_at, Labels, Outlines};
use serde_json::{json, Value};

const AC1: &str = "AC1 #4868.5458fa94";
const ONE_SECOND: i64 = 705_600_000;

static COUNTED: Mutex<()> = Mutex::new(());

fn look() -> Look3 {
    Look3::read(&json!({"roles": {"block": "#808080", "ground": "#ffffff"}})).expect("the look reads")
}

fn scene_with_a_box_rising_from(x: f64) -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "T", "description": "D", "size": [64, 64],
        "camera": "cam", "layers": {"main": {"writer": "agent-a", "title": "Main", "order": "a0"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "layer": "main", "name": "C", "order": "a0",
                "params": {"projection": "perspective", "target": [0, 0, 0], "position": [0, 0, 20], "fov": 40}},
            "crate": {"id": "crate", "kind": "mark.box@1", "layer": "main", "name": "Crate", "order": "a1",
                "params": {"size": [1, 1, 1], "paint": {"fill": {"role": "block"}}}, "at": {"pos": [x, 0, 0]}},
        },
        "channels": {"lift": {"target": "items/crate/at/pos/1", "type": "f32",
            "keys": {"k0": {"t": "0s", "value": 0, "interp": "linear"}, "k1": {"t": "1s", "value": 2, "interp": "linear"}}}},
    })
}

fn one_frame(doc_for_scene: &Value, doc_for_places: &Value, t: i64) -> (u64, Vec<(String, [f64; 3])>) {
    let before = compiled();
    evaluate_any(doc_for_scene, t, &look(), &mut Labels::new(), None, Outlines::default()).expect("the scene evaluates");
    let placed = placed_at(doc_for_places, t).expect("the items are placed");
    let compiles = compiled() - before;
    let origins = placed.into_iter().map(|(id, _, m)| (id, [m[0][3], m[1][3], m[2][3]])).collect();
    (compiles, origins)
}

fn origin_of(origins: &[(String, [f64; 3])], id: &str) -> [f64; 3] {
    origins.iter().find(|(i, _)| i == id).unwrap_or_else(|| panic!("{AC1}: {id} is placed: {origins:?}")).1
}

#[test]
fn ac1_5458fa94_evaluate_any_and_placed_at_on_one_frame_compile_the_document_once() {
    let _counted = COUNTED.lock().unwrap_or_else(|e| e.into_inner());
    let doc = scene_with_a_box_rising_from(3.0);
    let (compiles, origins) = one_frame(&doc, &doc, ONE_SECOND / 2);
    assert_eq!(compiles, 1, "{AC1}: one frame's evaluate_any and placed_at compiled the document {compiles} times");
    assert_eq!(origin_of(&origins, "crate"), [3.0, 1.0, 0.0], "{AC1}: the crate is placed where its channel lifts it half way");
}

#[test]
fn ac1_5458fa94_a_document_edited_between_the_two_calls_is_compiled_again_and_placed_as_edited() {
    let _counted = COUNTED.lock().unwrap_or_else(|e| e.into_inner());
    let (compiles, origins) = one_frame(&scene_with_a_box_rising_from(-4.0), &scene_with_a_box_rising_from(7.0), ONE_SECOND);
    assert_eq!(compiles, 2, "{AC1}: two different documents compiled {compiles} times");
    assert_eq!(origin_of(&origins, "crate"), [7.0, 2.0, 0.0], "{AC1}: placed_at places the edited document's crate");
}
