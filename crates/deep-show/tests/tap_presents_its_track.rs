mod common;

use serde_json::{json, Value};

const DOC: &str = "01JC0687T00000000000000004";

fn shown_and_tapped(store: &common::Store, document: Value, tap: Value) -> [Value; 2] {
    let show =
        json!({"call": {"call": "deep_show", "session": "s", "doc": DOC, "document": document}});
    let input = |kind: &str| {
        let mut event = tap.clone();
        event["type"] = json!(kind);
        json!({"call": {"call": "input", "panel": "main", "event": event, "hid": true}})
    };
    let lines = [
        common::world(&store.0, DOC),
        show,
        input("down"),
        input("up"),
    ];
    let mut answers = common::canvas(&lines);
    let up = answers.remove(3);
    let shown = answers.remove(1);
    assert_eq!(shown["reply"]["outcome"], "presented", "{shown}");
    [shown, up]
}

#[test]
fn a_tap_presents_the_revision_again_with_its_entry_on_the_scene_s_track() {
    let store = common::Store::new("0687-scene");
    let lamp = common::lamp([800, 600]);
    let [_, up] = shown_and_tapped(&store, lamp, json!({"pos": [400, 300]}));
    assert_eq!(
        up["reply"]["appended"][0]["control"], "lit",
        "the tap enters the toggle: {up}"
    );
    let presented = &up["reply"]["presented"];
    assert_eq!(presented["doc"], DOC, "the tap presents nothing: {up}");
    let doc = common::scene(&store.0, presented);
    let track: Vec<(Value, Value)> = doc["track"]
        .as_array()
        .into_iter()
        .flatten()
        .map(|e| (e["control"].clone(), e["value"].clone()))
        .collect();
    assert_eq!(
        track,
        vec![(json!("lit"), json!(true))],
        "the scene the app draws holds the tap"
    );
}

fn board() -> Value {
    json!({"format": 1, "profile": "board", "title": "Jar", "description": "A jar you tap.",
        "size": [800, 600],
        "requires": {"modules": {"motion": "^1", "input": "^1", "text": "^1"}},
        "transport": {"span": "10s", "frame_rate": [60, 1]},
        "data": {"j": 0},
        "controls": {"jar": {"kind": "toggle", "class": "document", "label": "Tap the jar",
            "role": "switch", "default": false, "targets": {"jar": "jar"}}},
        "drivers": {"jj": {"target": "data/j", "expr": "v*120", "vars": {"v": "controls/jar/value"}, "range": [0, 120]}},
        "items": {
            "jar": {"id": "jar", "kind": "rect@1", "name": "jar", "order": "a1",
                "params": {"box": [0, 0, 800, 600], "paint": {"fill": {"role": "accent"}}}, "at": {"pos": [0, 0, 0]}},
            "tag": {"id": "tag", "kind": "text@1", "name": "tag", "order": "a2",
                "params": {"font": "body", "size": 64, "box": {"w": 600, "h": 90}, "template": "{data/j} J"},
                "at": {"pos": [40, 130, 0]}}}})
}

#[test]
fn a_tap_on_a_board_presents_a_picture_drawn_with_its_entry() {
    let store = common::Store::new("0687-board");
    let [shown, up] = shown_and_tapped(&store, board(), json!({"pos": [400, 300]}));
    let picture = |p: &Value| p["layers"][0]["picture"].as_str().map(str::to_string);
    let before = picture(&shown["presented"]).expect("the board's picture");
    assert_eq!(up["reply"]["appended"][0]["control"], "jar", "{up}");
    let after = picture(&up["reply"]["presented"]).expect("the tap presents a picture");
    assert_ne!(before, after, "the picture the app draws holds the tap");
}

fn shot_lamp() -> Value {
    let mut doc = common::lamp([800, 600]);
    doc["items"]["lamp"]["at"]["pos"] = json!([6, 0, 0]);
    doc["shots"] = json!({"s1": {"start": "0s", "end": "10s", "camera": "cam", "move": "hold",
        "target": [6, 0, 0], "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}}});
    doc
}

#[test]
fn a_tap_hits_what_the_shot_on_screen_at_its_frame_shows() {
    let store = common::Store::new("0687-shot");
    let tap = json!({"pos": [400, 300], "t": 2 * 705_600_000_i64});
    let [_, up] = shown_and_tapped(&store, shot_lamp(), tap);
    assert_eq!(
        up["reply"]["appended"][0]["control"], "lit",
        "the shot frames the lamp at the panel's centre: {up}"
    );
}

fn wide_lamp() -> Value {
    let mut doc = common::lamp([960, 632]);
    doc["items"]["lamp"]["params"]["size"] = json!([0.4, 0.4, 0.4]);
    doc
}

#[test]
fn a_tap_hits_where_the_frame_fitted_to_the_panel_draws_the_lamp() {
    let centre = [400.0, 632.0 * (800.0 / 960.0) / 2.0];
    let store = common::Store::new("0687-fitted");
    let [_, up] = shown_and_tapped(&store, wide_lamp(), json!({"pos": centre}));
    assert_eq!(
        up["reply"]["appended"][0]["control"], "lit",
        "the lamp draws at the centre of the frame fitted from the panel's top left: {up}"
    );
}
