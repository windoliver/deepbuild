use deep_canvas_motion::clock::{run, Mode};
use deep_canvas_motion::eval::Validity;
use deep_canvas_motion::program::Program;
use serde_json::{json, Map, Value};

const S: i64 = 705_600_000;
const VSYNC: i64 = S / 60;

fn walking() -> Map<String, Value> {
    let doc = json!({"format": 1, "id": "asset-walk", "profile": "scene", "size": [640, 360],
        "transport": {"span": "1.2s"},
        "assets": {"rig": {"sha256": "0".repeat(64), "kind": "mesh"}},
        "items": {"walker": {"id": "walker", "kind": "mesh.asset@1",
                             "params": {"sha256": "0".repeat(64), "node": {"scene": 0}}}},
        "clips": {"walk": {"from_asset": {"asset": "rig", "animation": "walk"}}},
        "placements": {"walker-walk": {"clip": "walk", "slots": {"item": "walker"}, "start": "0s"}}});
    doc.as_object().expect("an object").clone()
}

fn presented() -> Vec<i64> {
    let doc = walking();
    let program = Program::compile(&doc).expect("the document reads");
    let mut out = Vec::new();
    run(
        &doc,
        &program,
        2 * S,
        VSYNC,
        Mode::Armed,
        Validity::Full,
        None,
        |v| {
            if v.presented {
                out.push(v.t);
            }
        },
    );
    out
}

#[test]
fn a_frame_while_an_asset_clip_plays_is_valid_one_flick() {
    let program = Program::compile(&walking()).expect("the document reads");
    let mut state = program.state();
    program.evaluate(S / 2, Validity::Full, &mut state);
    assert_eq!(state.valid_until, Some(S / 2 + 1));
}

#[test]
fn an_asset_clip_keeps_the_armed_clock_presenting_every_vsync_until_the_transport_ends() {
    let shown = presented();
    assert_eq!(shown.len(), 73, "{shown:?}");
    assert_eq!(shown.last(), Some(&(6 * S / 5)));
}

#[test]
fn a_blended_asset_clip_rests_where_the_transport_ends() {
    let mut doc = walking();
    doc["placements"]["walker-walk"]["influence"] = json!(0.5);
    let program = Program::compile(&doc).expect("the document reads");
    let mut state = program.state();
    program.evaluate(S / 2, Validity::Full, &mut state);
    assert_eq!(state.valid_until, Some(S / 2 + 1));
    assert!(!program.rests(&state));
    program.evaluate(6 * S / 5, Validity::Full, &mut state);
    assert_eq!(state.valid_until, None);
    assert!(program.rests(&state));
}
