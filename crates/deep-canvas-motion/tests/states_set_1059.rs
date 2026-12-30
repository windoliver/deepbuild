use deep_canvas_motion::eval::{frame, Validity};
use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

const S: i64 = 705_600_000;
const STEP: i64 = S / 60;

fn clip(x: i64) -> Value {
    json!({"span": "10s", "slots": {"s": {"type": "rect@1", "required": true}},
        "channels": {"x": {"target": "slot:s/at/pos/0", "type": "f32",
            "keys": {"a": {"t": "0s", "value": x}}}}})
}

fn states_doc() -> Value {
    let steps: Vec<Value> = [(0, 0), (300, 2), (400, 0)]
        .iter()
        .map(|(step, v)| json!({"step": step, "changed": [[0, 1]], "values": [[0, [v]]]}))
        .collect();
    json!({
        "format": 1, "id": "set1059", "profile": "film", "size": [100, 100],
        "layers": {"main": {"order": "a0"}}, "transport": {"span": "10s"},
        "items": {"dot": {"id": "dot", "kind": "rect@1", "layer": "main", "at": {"pos": [500, 0, 0]},
            "adjust": {"invert": false}, "params": {"box": [0, 0, 1, 1]}}},
        "clips": {"idle": clip(100), "jump": clip(300)},
        "arrays": {"brain.state": {"type": "i32", "count": 1, "every": STEP, "linear": false, "steps": steps}},
        "placements": {"moves": {"recipe": {"anim.states": {"item": "dot", "state": "brain.state", "fade": 0.2,
            "states": {"idle": {"value": 0, "clip": "idle"},
                "jump": {"value": 2, "clip": "jump", "set": {"adjust/invert": true}}}}}}},
    })
}

#[test]
fn a_state_that_sets_nothing_gives_the_item_its_own_value_back() {
    let doc = states_doc();
    let doc = doc.as_object().expect("an object");
    let program = Program::compile(doc).expect("the document reads");
    let invert: Vec<Value> = [299, 300, 399, 400]
        .iter()
        .map(|k| {
            frame(doc, &program, k * STEP, Validity::Full).items["dot"]["adjust"]["invert"].clone()
        })
        .collect();
    assert_eq!(
        invert,
        vec![json!(false), json!(true), json!(true), json!(false)],
        "invert by step"
    );
}

fn refused_at(doc: &Value) -> (&'static str, String) {
    let refused = Program::compile(doc.as_object().expect("an object")).err();
    let refused = refused.expect("the document is refused");
    (refused.code, refused.path)
}

#[test]
fn a_set_the_item_writes_no_value_for_is_refused_on_the_state_that_leaves_it_out() {
    let mut doc = states_doc();
    doc["items"]["dot"]
        .as_object_mut()
        .expect("an item")
        .remove("adjust");
    let at = "placements/moves/recipe/anim.states/states/idle/set/adjust/invert";
    assert_eq!(refused_at(&doc), ("bad_doc", at.to_string()));
}

#[test]
fn a_one_shot_named_as_a_state_is_refused_rather_than_taking_its_placement() {
    let mut doc = states_doc();
    doc["placements"]["moves"]["recipe"]["anim.states"]["one_shots"] = json!({"jump": {
        "clip": "jump", "on": {"list": "brain.occurrences"}}});
    let at = "placements/moves/recipe/anim.states/one_shots/jump";
    assert_eq!(refused_at(&doc), ("bad_doc", at.to_string()));
}

#[test]
fn two_states_of_one_value_are_refused_on_the_second() {
    let mut doc = states_doc();
    doc["placements"]["moves"]["recipe"]["anim.states"]["states"]["jump"]["value"] = json!(0);
    let at = "placements/moves/recipe/anim.states/states/jump/value";
    assert_eq!(refused_at(&doc), ("bad_doc", at.to_string()));
}

#[test]
fn a_table_of_no_state_is_refused() {
    let mut doc = states_doc();
    doc["placements"]["moves"]["recipe"]["anim.states"]["states"] = json!({});
    let at = "placements/moves/recipe/anim.states/states";
    assert_eq!(refused_at(&doc), ("bad_doc", at.to_string()));
}

#[test]
fn a_table_on_an_item_the_document_does_not_hold_is_refused_at_its_item() {
    let mut doc = states_doc();
    doc["placements"]["moves"]["recipe"]["anim.states"]["item"] = json!("nobody");
    let at = "placements/moves/recipe/anim.states/item";
    assert_eq!(refused_at(&doc), ("bad_doc", at.to_string()));
}
