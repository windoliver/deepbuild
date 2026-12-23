mod common;

use serde_json::{json, Value};

const SUB_P: &str = "01JB0687P0000000000000000A";
const NO_GLYPH: &str = "01JB0687P0000000000000000B";

fn card(look: &str, text: &str) -> Value {
    let item = |id: &str, kind: &str, order: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": order, "params": params});
    json!({
        "format": 1, "profile": "scene", "title": "Card", "description": "A card with a printed face.",
        "size": [160, 120], "camera": "cam", "requires": {"modules": {"scene3d": "^1", "marks2d": "^1"}},
        "look": {"asset": "clean@1"}, "assets": {"clean": {"sha256": look, "license": "Apache-2.0"}},
        "items": {
            "cam": item("cam", "camera@1", "a0", json!({"projection": "perspective", "position": [0, 3, 0.01], "target": [0, 0, 0], "fov": 30})),
            "card": item("card", "mark.box@1", "a1", json!({"size": [1.2, 0.1, 0.9], "paint": {"fill": {"role": "ground"}}})),
            "art": item("art", "inset@1", "a2", json!({"face": "card#top", "size": [1.2, 0.9], "px_per_unit": 100,
                "content": {"t": {"kind": "text@1", "order": "a0", "at": {"pos": [20, 5, 0]},
                    "params": {"font": "serif", "size": 60, "box": {"w": 110, "h": 80}, "text": text, "paint": {"fill": {"role": "ink"}}}}}})),
        },
    })
}

#[test]
fn an_inset_sets_a_glyph_its_face_lacks_in_the_look_s_fallback_font() {
    let store = common::Store::new("inset-fallback");
    let mut look: Value =
        serde_json::from_str(include_str!("../../deep-canvas-marks/looks/clean.json"))
            .expect("the shipped look reads");
    look["fonts"]["serif"] = json!({"family": "Source Serif 4", "file": "SourceSerif4-Regular.ttf",
                                    "license": "OFL-1.1", "embed": true, "single_line": false});
    look["fallback"] = json!(["body", "cjk", "arabic", "emoji"]);
    let sha = store.keep(&look);
    let show = |doc: &str, text: &str| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": card(&sha, text),
               "include": ["issues", "pixels"]})
    };
    let calls = json!([show(SUB_P, "\u{209a}"), show(NO_GLYPH, "\u{e000}")]);
    let answer = common::run(&common::scenario(&store.0, &[SUB_P, NO_GLYPH], calls));
    assert_ne!(
        common::frame_hash(&answer, 0),
        common::frame_hash(&answer, 1),
        "the subscript p draws, not a missing glyph's box"
    );
}
