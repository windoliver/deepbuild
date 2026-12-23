mod common;

use serde_json::{json, Value};

const KEYED: &str = "01JB0687E0000000000000000A";
const PLAIN: &str = "01JB0687E0000000000000000B";

fn caption(text: Value) -> Value {
    json!({
        "format": 1, "profile": "board", "title": "Caption", "description": "A caption that changes its words.",
        "size": [200, 40], "requires": {"modules": {"marks2d": "^1", "motion": "^1"}},
        "transport": {"span": "4s", "frame_rate": [30, 1]},
        "data": {"caption": {"source": "story", "value": "first"}},
        "items": {"ta": {"id": "ta", "name": "ta", "kind": "text@1", "order": "a0",
            "params": text, "at": {"pos": [8, 8, 0]}}},
        "channels": {"caption": {"target": "data/caption", "type": "enum", "keys": {
            "k0": {"t": "0s", "value": "first"}, "k1": {"t": "1s", "value": "second"}}}},
    })
}

fn text(words: &str) -> Value {
    json!({"font": "body", "size": 16, "box": {"w": 180, "h": 24}, "text": words})
}

fn keyed() -> Value {
    let mut keyed = text("{data/caption}");
    keyed["template"] = json!("{data/caption}");
    keyed
}

fn assert_frames_alike(name: &str, calls: Value, frames: [usize; 2], what: &str) {
    let root = common::temp(name);
    let answer = common::run(&common::scenario(&root, &[KEYED, PLAIN], calls));
    let _ = std::fs::remove_dir_all(&root);
    let [of_keyed, of_words] = frames.map(|i| common::frame_hash(&answer, i));
    assert_eq!(of_keyed, of_words, "{what}");
}

#[test]
fn a_text_templating_an_enum_data_value_draws_its_words_not_its_index() {
    let show = |doc: &str, params: Value| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": caption(params),
               "t": "2s", "size": [200, 40], "include": ["issues", "pixels"]})
    };
    assert_frames_alike(
        "enum-caption",
        json!([show(KEYED, keyed()), show(PLAIN, text("second"))]),
        [0, 1],
        "the caption at 2s draws as the words `second`",
    );
}

#[test]
fn a_render_back_of_a_text_templating_an_enum_data_value_draws_its_words_at_t() {
    let show = |doc: &str, params: Value| {
        json!({"call": "deep_show", "session": "sess-alpha", "doc": doc, "document": caption(params),
               "include": ["issues"]})
    };
    let back = |doc: &str| {
        json!({"call": "render_back", "session": "sess-alpha", "doc": doc, "t": 2 * 705_600_000_i64,
               "rev": 1, "size": [200, 40]})
    };
    assert_frames_alike(
        "enum-caption-back",
        json!([
            show(KEYED, keyed()),
            show(PLAIN, text("second")),
            back(KEYED),
            back(PLAIN)
        ]),
        [2, 3],
        "the render-back at 2s draws the caption as the words `second`",
    );
}
