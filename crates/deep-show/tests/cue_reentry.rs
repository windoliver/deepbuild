mod common;

use serde_json::{json, Value};

const DOC: &str = "01JB4867H0000000000000000E";
const F: i64 = 705_600_000;

fn opacity_at(cues: Value, seconds: &[f64]) -> Vec<Value> {
    let root = common::temp("cue-reentry");
    let item = |kind: &str, id: &str, params: Value| json!({"id": id, "name": id, "kind": kind, "order": id, "params": params});
    let document = json!({
        "format": 1, "profile": "figure", "title": "Card", "description": "A card that leaves and comes back.",
        "size": [200, 160], "transport": {"span": "8s", "frame_rate": [30, 1]},
        "requires": {"modules": {"marks2d": "^1", "motion": "^1"}}, "packs": ["deepbuild/verbs@1.0.0"],
        "items": {
            "card": item("rect@1", "card", json!({"box": [40, 40, 120, 80], "paint": {"fill": {"role": "accent"}}})),
            "story": item("cues@1", "story", json!({"cues": cues})),
        },
    });
    let mut calls = vec![
        json!({"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": document, "include": ["issues"]}),
    ];
    calls.extend(seconds.iter().map(|s| {
        json!({"call": "eval", "doc": DOC, "t": (*s * F as f64) as i64, "paths": ["items/card/adjust/opacity"]})
    }));
    let mut scenario = common::scenario(&root, &[DOC], json!(calls));
    scenario["packs"] = common::packs("verbs");
    let replies = common::replies(&scenario);
    let _ = std::fs::remove_dir_all(&root);
    assert_eq!(replies[0]["outcome"], "presented", "{}", replies[0]);
    replies[1..]
        .iter()
        .map(|r| r["values"]["items/card/adjust/opacity"].clone())
        .collect()
}

#[test]
fn a_fade_in_after_a_fade_out_brings_its_target_back_to_full_opacity() {
    let held = opacity_at(
        json!([
            {"id": "out", "targets": ["card"], "kind": "fade_out", "span": "0.5s"},
            {"id": "wait", "span": "2s"},
            {"id": "in", "targets": ["card"], "kind": "fade_in", "span": "1s"},
        ]),
        &[1.5, 4.0],
    );
    assert_eq!(
        held[0].as_f64(),
        Some(0.0),
        "hidden between the cues: {held:?}"
    );
    assert_eq!(
        held[1].as_f64(),
        Some(1.0),
        "opaque after the fade in: {held:?}"
    );
}
