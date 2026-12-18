use serde_json::{json, Value};

include!("common.rs");
include!("run.rs");

const AC1: &str = "AC1 #2658.65a0f7dc";
const DOC: &str = "01JB2658P0000000000000000A";
const BACK: [u16; 2] = [160, 90];

fn plate(text: String) -> Value {
    json!({
        "format": 1, "profile": "scene", "title": "A plate", "description": "A plate under a camera, drawn back.",
        "size": [320, 180], "camera": "cam", "requires": {"modules": {"scene3d": "^1"}},
        "items": {
            "cam": {"id": "cam", "kind": "camera@1", "name": "cam", "order": "a0", "params": {"projection": "perspective", "target": [0, 0.8, 0], "orbit": {"azimuth": 30, "elevation": 20, "distance": 14}, "fov": 45, "near": 0.1, "far": 500}},
            "mat": {"id": "mat", "kind": "material@1", "name": "mat", "order": "a1", "params": {"base_color": [0.7, 0.45, 0.3, 1], "roughness": 0.6}},
            "floor": {"id": "floor", "kind": "plate@1", "name": "floor", "order": "a2", "params": {"grid": [1, 1], "size": [40, 40]}, "at": {"pos": [0, 0, 0]}, "material": "mat"}
        },
        "markers": {"notes": {"t": "0s", "label": text}}
    })
}

fn heap_asked() -> Value {
    json!({"call": "heap_asked"})
}

fn render_back(t: i64) -> Value {
    json!({"call": "render_back", "session": SESSION, "doc": DOC, "t": t, "rev": 1, "size": BACK})
}

fn bytes_of_one_render_back(text: String) -> u64 {
    let home = Home::new(&format!("heap-{}", text.len()));
    let calls = vec![
        json!({"call": "deep_show", "session": SESSION, "doc": DOC, "document": plate(text), "include": ["issues"]}),
        render_back(0),
        heap_asked(),
        render_back(ONE_SECOND / 2),
        heap_asked(),
    ];
    let scenario = json!({
        "evidence": home.evidence(), "sessions": sessions(),
        "panels": {"main": {"rect": [0, 0, 800, 600]}}, "docs": {DOC: {"panel": "main"}},
        "calls": calls,
    });
    let replies = replies_of_run(AC1, &home, &scenario);
    presented(AC1, &replies[0], "the plate");
    drawn_back(AC1, &replies[1], "the first render-back");
    drawn_back(AC1, &replies[3], "the render-back read");
    count_in(AC1, &replies[4], "heap_asked") - count_in(AC1, &replies[2], "heap_asked")
}

#[test]
fn ac1_65a0f7dc_one_3d_render_back_of_a_plate_with_4_mib_of_description_allocates_under_1_mib_more_than_with_none() {
    let short = bytes_of_one_render_back(String::new());
    let long = bytes_of_one_render_back("x".repeat(4 << 20));
    assert!(
        long < short + (1 << 20),
        "{AC1}: 4 MiB of description cost one 3D render-back {} bytes more ({long} against {short}), under 1 MiB is the bound",
        long.saturating_sub(short)
    );
}
