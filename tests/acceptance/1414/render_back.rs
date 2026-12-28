mod show_run;

use std::time::Duration;

use deep_gpu::wait::POLL_LIMIT;
use serde_json::{json, Value};

use show_run::{answered_within, World, LEASE};

const ID: &str = "#1414.b2ff2e75";
const DOC: &str = "01JB1414R0000000000000000A";
const MARGIN: Duration = Duration::from_secs(300);

fn scene() -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "One box", "description": "A box under a camera, drawn back.",
        "size": [320, 180], "camera": "cam", "transport": {"span": "1s", "frame_rate": [60, 1]},
        "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "name": "cam", "order": "a0", "kind": "camera@1",
                    "params": {"projection": "perspective", "position": [0, 2, 8], "target": [0, 0, 0], "fov": 40}},
            "block": {"id": "block", "name": "block", "order": "a1", "kind": "mark.box@1",
                      "params": {"size": [2, 1, 1], "paint": {"fill": {"role": "ink"}}}, "at": {"pos": [0, 0.5, 0]}}
        }
    })
}

#[test]
fn ac6_a_3d_render_back_whose_device_poll_never_finishes_answers_not_presented_naming_the_expired_wait_within_its_limit() {
    let world = World::new("render-back");
    let scenario = json!({
        "evidence": world.evidence(),
        "planted": "device_poll_never_finishes",
        "sessions": {"sess-alpha": {"thread": "thread-alpha", "name": "Alpha", "process": {"pid": 4100, "start": 1000}}},
        "panels": {"main": {"rect": [0, 0, 800, 600]}},
        "docs": {DOC: {"panel": "main"}},
        "calls": [
            {"call": "deep_show", "session": "sess-alpha", "doc": DOC, "document": scene(), "include": ["issues"]},
            {"call": "render_back", "session": "sess-alpha", "doc": DOC, "t": 0, "rev": 1, "size": [320, 180]}
        ]
    });
    let answered = answered_within(
        ID,
        &world,
        &scenario,
        POLL_LIMIT + MARGIN,
        "a 3D render-back whose device poll never finishes must answer within its limit",
    );
    let shown = &answered.replies[0];
    assert_eq!(
        shown["outcome"], "presented",
        "{ID}: the scene is presented before it is drawn back: {shown}"
    );
    let back = answered
        .replies
        .get(1)
        .unwrap_or_else(|| panic!("{ID}: the render-back has no reply: {:?}", answered.replies));
    let not_presented = back["outcome"] == "not_presented" || back["code"] == "not_presented";
    let wait = back["wait"].as_str().filter(|w| !w.trim().is_empty());
    assert!(
        not_presented && wait.is_some(),
        "{ID}: a render-back whose device poll never finished answers not_presented with the expired wait in `wait`; it answered {back}"
    );
    assert!(
        answered.lease_after.is_none(),
        "{ID}: the render-back that answered not_presented still holds the GPU lease {LEASE}, holder {:?}",
        answered.lease_after
    );
}
