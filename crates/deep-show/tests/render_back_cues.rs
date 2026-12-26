mod common;

use serde_json::{json, Value};

const DOC: &str = "01JB4867H0000000000000000F";

#[test]
fn render_back_draws_a_card_hidden_before_its_fade_in_cue_as_deep_show_does() {
    let root = common::temp("render-back-cues");
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Card", "description": "A card that fades in late.",
        "size": [200, 160], "transport": {"span": "8s", "frame_rate": [30, 1]},
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}}, "packs": ["deepbuild/verbs@1.0.0"],
        "items": {
            "card": item("rect@1", "card", json!({"box": [40, 40, 120, 80], "paint": {"fill": {"role": "accent"}}})),
            "story": item("cues@1", "story", json!({"cues": [
                {"id": "wait", "span": "2s"},
                {"id": "in", "targets": ["card"], "kind": "fade_in", "span": "1s"},
            ]})),
        },
    });
    let calls = json!([
        {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "t": "0.5s", "include": ["issues", "pixels"]},
        {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": "0.5s", "rev": 1},
    ]);
    let mut scenario = common::scenario(&root, &[DOC], calls);
    scenario["packs"] = common::packs("verbs");
    let answer = common::run(&scenario);
    let pixel = |i: usize| {
        let rgb = common::picture(&root, common::frame_hash(&answer, i)).to_rgb8();
        let [w, h] = [rgb.width(), rgb.height()];
        rgb.get_pixel(w / 2, h / 2).0
    };
    let (shown, back) = (pixel(0), pixel(1));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(
        back, shown,
        "render-back at 0.5 s draws the card as deep_show does, hidden before its cue"
    );
}

#[test]
fn a_3d_frame_plays_a_channel_that_starts_at_a_cue() {
    let root = common::temp("render-back-cue-marker");
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let turning_from = |start: &str| {
        let keys =
            json!({"a": {"t": start, "value": 0, "ease": "linear"}, "b": {"t": "3s", "value": 60}});
        json!({
            "format": 1, "profile": "figure", "title": "Lamp", "description": "A lamp that turns once a cue starts.",
            "size": [200, 160], "camera": "cam", "transport": {"span": "8s", "frame_rate": [30, 1]},
            "requires": {"modules": {"scene3d": "^1", "motion": "^1"}},
            "channels": {"turn": {"target": "items/lamp/at/rot/1", "type": "f32", "keys": keys}},
            "items": {
                "cam": item("camera@1", "cam", json!({"projection": "orthographic", "target": [0, 0, 0],
                    "orbit": {"azimuth": 0, "elevation": 0, "distance": 10}, "view_width": 8})),
                "lamp": item("mark.box@1", "lamp", json!({"size": [2, 2, 2]})),
                "story": item("cues@1", "story", json!({"cues": [
                    {"id": "wait", "span": "1s"},
                    {"id": "go", "targets": ["lamp"], "set": {"at/pos": [2, 0, 0]}, "span": "1s"},
                ]})),
            },
        })
    };
    let frame = |start: &str| {
        let calls = json!([
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": turning_from(start), "include": ["issues"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": "2.5s", "rev": 1},
        ]);
        let answer = common::run(&common::scenario(&root, &[DOC], calls));
        common::frame_hash(&answer, 1).to_string()
    };
    let (at_the_cue, at_its_time) = (frame("@cues.go"), frame("1s"));
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(at_the_cue, at_its_time);
}
