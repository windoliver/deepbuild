#[allow(dead_code)]
#[path = "../../../crates/deep-gpu-layer/src/warm.rs"]
mod warm;

use deep_canvas_scene3d::scene::placed_at;
use serde_json::{json, Value};
use warm::{applied, reachable, Choices};

const AC3: &str = "AC3 #4868.2e525ddc";

fn payload() -> Value {
    json!({
        "transport": {"span": "2s"},
        "items": {"ball": {"id": "ball", "kind": "mark.box@1", "params": {"size": 1}, "at": {"pos": [0, 3, 0]}}},
        "controls": {
            "steps": {"kind": "stages", "class": "document", "role": "tablist", "default": "a", "stages": {
                "a": {"label": "A", "set": {"items/ball/at/pos/1": 10}},
                "b": {"label": "B", "set": {"items/ball/at/pos/1": 50}},
                "c": {"label": "C", "set": {"items/ball/at/pos/1": 70}}}},
            "go": {"kind": "press", "class": "document", "role": "button", "binds": ["items/ball/at/pos/0"]},
            "far": {"kind": "choice", "role": "radiogroup", "variant": "depth"},
        },
        "variants": {"depth": {"default": "near", "options": [
            {"name": "near", "patch": [{"op": "set", "path": "items/ball/at/pos/2", "value": 0}]},
            {"name": "deep", "patch": [{"op": "set", "path": "items/ball/at/pos/2", "value": -6}]}]}},
    })
}

fn warmed(payload: &Value) -> Vec<Value> {
    reachable(payload).iter().map(|s| applied(payload, s)).collect()
}

fn ball_at(doc: &Value) -> [f64; 3] {
    let placed = placed_at(doc, 0).unwrap_or_else(|r| panic!("{AC3}: the drawn document evaluates: {} at {}", r.code, r.path));
    let m = placed.into_iter().find(|(id, _, _)| id == "ball").unwrap_or_else(|| panic!("{AC3}: the ball is placed")).2;
    [m[0][3], m[1][3], m[2][3]]
}

fn change(control: &str, value: Value) -> Choices {
    Choices::from([(control.to_string(), value)])
}

fn first_change_is_warmed_and_shows(payload: &Value, choices: &Choices, ball: [f64; 3]) {
    let drawn = applied(payload, choices);
    assert!(
        warmed(payload).contains(&drawn),
        "{AC3}: the document a first change to {choices:?} draws is none the warm pass reached over {} states",
        reachable(payload).len()
    );
    assert_eq!(ball_at(&drawn), ball, "{AC3}: the change to {choices:?} draws the ball where it sets it");
}

#[test]
fn ac3_2e525ddc_every_stage_a_stages_control_changes_to_is_a_warmed_document_that_shows_the_stage() {
    let payload = payload();
    for (stage, y) in [("a", 10.0), ("b", 50.0), ("c", 70.0)] {
        first_change_is_warmed_and_shows(&payload, &change("steps", json!(stage)), [0.0, y, 0.0]);
    }
}

#[test]
fn ac3_2e525ddc_a_press_control_held_down_and_let_up_is_a_warmed_document_that_shows_its_value() {
    let payload = payload();
    first_change_is_warmed_and_shows(&payload, &change("go", json!(1)), [1.0, 10.0, 0.0]);
    first_change_is_warmed_and_shows(&payload, &change("go", json!(0)), [0.0, 10.0, 0.0]);
}

#[test]
fn ac3_2e525ddc_a_stage_and_a_press_changed_together_are_a_warmed_document() {
    let payload = payload();
    let both = Choices::from([("steps".to_string(), json!("c")), ("go".to_string(), json!(1)), ("far".to_string(), json!("deep"))]);
    first_change_is_warmed_and_shows(&payload, &both, [1.0, 70.0, -6.0]);
}

#[test]
fn ac3_2e525ddc_every_option_a_choice_control_changes_to_is_a_warmed_document_that_shows_the_option() {
    let payload = payload();
    for (option, z) in [("near", 0.0), ("deep", -6.0)] {
        first_change_is_warmed_and_shows(&payload, &change("far", json!(option)), [0.0, 10.0, z]);
    }
}
