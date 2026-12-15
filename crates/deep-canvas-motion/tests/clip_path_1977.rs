use deep_canvas_motion::eval::{items, Validity};
use deep_canvas_motion::program::Program;
use serde_json::json;

const S: i64 = 705_600_000;

fn drawn_at(doc: &serde_json::Value, t: i64) -> serde_json::Value {
    let map = doc.as_object().expect("an object");
    let program = Program::compile(map).expect("a clip may key a path");
    let mut state = program.state();
    program.evaluate_local(t, Validity::Full, &mut state);
    items(map, &program, &state)["stem"]["params"]["d"].clone()
}

#[test]
fn a_placed_clip_morphs_its_path_item() {
    let doc = json!({"format": 1, "id": "grow", "size": [400, 300], "layers": {"main": {"order": "a0"}},
        "transport": {"span": "2s"},
        "items": {"stem": {"id": "stem", "kind": "path@1", "layer": "main", "params": {"d": "M0 0 L10 0"}}},
        "clips": {"grow": {"slots": {"s": {"type": "path@1", "required": true}}, "span": "1s",
            "channels": {"d": {"target": "slot:s/path", "type": "path", "keys": {
                "k0": {"t": "0s", "value": "M0 0 L10 0", "interp": "linear"},
                "k1": {"t": "1s", "value": "M0 0 L10 20"}}}}}},
        "placements": {"p": {"clip": "grow", "slots": {"s": "stem"}, "start": "0s", "extend": {"after": "hold"}}}});
    assert_eq!(drawn_at(&doc, S / 2), json!("M 0 0 L 10 10"));
    assert_eq!(drawn_at(&doc, 3 * S / 2), json!("M 0 0 L 10 20"));
}

#[test]
fn a_placed_clip_morphs_every_point_of_a_longer_path() {
    let doc = json!({"format": 1, "id": "grow", "size": [400, 300], "layers": {"main": {"order": "a0"}},
        "transport": {"span": "2s"},
        "items": {"stem": {"id": "stem", "kind": "path@1", "layer": "main", "params": {"d": "M0 0 L10 0 L20 0 L30 0 L40 0"}}},
        "clips": {"grow": {"slots": {"s": {"type": "path@1", "required": true}}, "span": "1s",
            "channels": {"d": {"target": "slot:s/path", "type": "path", "keys": {
                "k0": {"t": "0s", "value": "M0 0 L10 0 L20 0 L30 0 L40 0", "interp": "linear"},
                "k1": {"t": "1s", "value": "M0 0 L10 20 L20 40 L30 60 L40 80"}}}}}},
        "placements": {"p": {"clip": "grow", "slots": {"s": "stem"}, "start": "0s", "extend": {"after": "hold"}}}});
    assert_eq!(
        drawn_at(&doc, S / 2),
        json!("M 0 0 L 10 10 L 20 20 L 30 30 L 40 40")
    );
}

#[test]
fn two_clips_whose_paths_differ_in_points_on_one_item_are_refused() {
    let key = |a: &str, b: &str| {
        json!({"target": "slot:s/path", "type": "path", "keys": {
        "k0": {"t": "0s", "value": a, "interp": "linear"}, "k1": {"t": "1s", "value": b}}})
    };
    let doc = json!({"format": 1, "id": "grow", "size": [400, 300], "layers": {"main": {"order": "a0"}},
        "transport": {"span": "4s"},
        "items": {"stem": {"id": "stem", "kind": "path@1", "layer": "main", "params": {"d": "M0 0 L10 0"}}},
        "clips": {
            "one": {"slots": {"s": {"type": "path@1", "required": true}}, "span": "1s",
                "channels": {"d": key("M0 0 L10 0", "M0 0 L10 20")}},
            "two": {"slots": {"s": {"type": "path@1", "required": true}}, "span": "1s",
                "channels": {"d": key("M0 0 L10 20 L20 20", "M0 0 L10 20 L20 0")}}},
        "placements": {
            "a": {"clip": "one", "slots": {"s": "stem"}, "start": "0s"},
            "b": {"clip": "two", "slots": {"s": "stem"}, "start": "2s"}}});
    let refused = Program::compile(doc.as_object().expect("an object"))
        .expect_err("one field holds one structure");
    assert_eq!(refused.code, "bad_type");
    assert_eq!(refused.path, "clips/two/channels/d/keys");
}
