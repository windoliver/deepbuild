use deep_canvas_motion::program::Program;
use serde_json::{json, Value};

fn doc(keys: Value) -> Value {
    json!({"format": 1, "id": "keys", "size": [100, 100], "layers": {"main": {"order": "a0"}},
        "items": {"spring": {"id": "spring", "kind": "rect@1", "layer": "main",
            "params": {"box": [0, 0, 10, 10], "paint": {"fill": {"role": "ink"}}}}},
        "channels": {"jump": {"target": "items/spring/params/box/1", "keys": keys}}})
}

#[test]
fn keys_written_as_a_list_are_refused_naming_the_shape_keys_take() {
    let listed = doc(json!([{"t": "0s", "v": 0.03}, {"t": "2s", "v": 0.1}]));
    let Err(refused) = Program::compile(listed.as_object().unwrap()) else {
        panic!("a list of keys is refused");
    };
    assert_eq!(
        (refused.code, refused.path.as_str()),
        ("bad_doc", "channels/jump/keys")
    );
    let detail = refused.detail.expect("the refusal says what keys take");
    assert_eq!(
        detail["expected"],
        json!({"<key id>": {"t": "<time>", "value": "<value>"}})
    );
    assert_eq!(detail["given"], json!("array"));
    let keyed = doc(json!({"k0": {"t": "0s", "value": 0}, "k1": {"t": "2s", "value": 1}}));
    assert!(Program::compile(keyed.as_object().unwrap()).is_ok());
}
