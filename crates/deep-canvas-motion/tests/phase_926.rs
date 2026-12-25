use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

const S: i64 = 705_600_000;

fn strolling(clip: Value) -> Map<String, Value> {
    let doc = json!({"format": 1, "id": "stroll", "profile": "scene", "size": [640, 360],
        "transport": {"span": "3s"},
        "assets": {"rig": {"sha256": "0".repeat(64), "kind": "mesh"}},
        "items": {
            "pacer": {"id": "pacer", "kind": "logic@1", "params": {}},
            "walker": {"id": "walker", "kind": "mesh.asset@1",
                       "params": {"sha256": "0".repeat(64), "node": {"scene": 0}}}},
        "clips": {"walk": clip},
        "placements": {"stroll": {"clip": "walk", "slots": {"item": "walker"}, "phase": "pacer.phase"}}});
    doc.as_object().expect("an object").clone()
}

fn next_change(clip: &Value, t: i64) -> Option<i64> {
    let program = Program::compile(&strolling(clip.clone())).expect("the document reads");
    let mut state = program.state();
    program.evaluate(t, Validity::Full, &mut state);
    state.valid_until
}

#[test]
fn a_clip_on_a_logic_phase_is_due_every_flick_until_the_transport_ends_whatever_its_span() {
    let from = json!({"asset": "rig", "animation": "walk"});
    let unread = json!({"from_asset": from});
    let spanned = json!({"from_asset": from, "span": "1s"});
    for clip in [&unread, &spanned] {
        assert_eq!(
            next_change(clip, S / 2),
            Some(S / 2 + 1),
            "in its first cycle: {clip}"
        );
        assert_eq!(
            next_change(clip, 2 * S),
            Some(2 * S + 1),
            "past its span: {clip}"
        );
        assert_eq!(
            next_change(clip, 3 * S),
            None,
            "at the transport's end: {clip}"
        );
    }
}
